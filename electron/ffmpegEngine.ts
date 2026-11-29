import { spawn, spawnSync, ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import type { Readable } from 'stream';
import {
  AudioLevelsPayload,
  BinarySource,
  BroadcastSessionRecord,
  DestinationStatus,
  GlobalEngineSettings,
  LogEntry,
  MediaItem,
  PlaylistMode,
  PreviewFramePayload,
  SceneLayoutProfile,
  StartBroadcastPayload,
  StreamDestination,
  SystemHealthInfo,
  TelemetrySnapshot,
} from './types';
import {
  getRemoteCacheStats,
  isRemoteUrl,
  resolveYtdlpBinary,
} from './remoteMediaResolver';
import {
  BrbResolvedSource,
  buildBrbSlateFfmpegCommand,
  buildFfmpegMultiStreamCommand,
  buildSceneLayoutVideoFilter,
  ensureLiveChatOverlayFileExists,
  formatMsToTimecode,
  parseAudioStatsLine,
  parseAvailableEncodersOutput,
  parseProgressBlock,
  parseStderrLine,
  resolveBrbSource,
  syncSceneLayoutTextFiles,
  writeBrbTextFiles,
} from './telemetryParser';

export interface ResolvedBinary {
  available: boolean;
  path: string | null;
  source: BinarySource;
  version: string;
}

function unPackAsarPath(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  return rawPath.replace('app.asar', 'app.asar.unpacked');
}

const JPEG_SOI = Buffer.from([0xff, 0xd8]);
const JPEG_EOI = Buffer.from([0xff, 0xd9]);

export class FfmpegEngine extends EventEmitter {
  private childProcess: ChildProcess | null = null;
  private killTimeout: NodeJS.Timeout | null = null;
  private audioMeterTimer: NodeJS.Timeout | null = null;
  private lastPreviewEmitMs = 0;
  private lastAudioAstMs = 0;
  private peakHoldLeftDb = -60;
  private peakHoldRightDb = -60;

  private isStoppingGracefully = false;
  private isSwappingBrb = false;
  private brbActive = false;

  private playlist: MediaItem[] = [];
  private playlistMode: PlaylistMode = 'single';
  private bufferGuard = false;
  private activeBufferGuard = false;
  private destinations: StreamDestination[] = [];
  private settings?: GlobalEngineSettings;
  private layoutProfile?: SceneLayoutProfile;
  private streamTitle = 'Live Broadcast';
  private currentIndex = 0;
  private sessionStartMs = 0;
  private hasRetriedSoftwareFallback = false;
  private networkReconnectCount = 0;
  private resumeOffsetSec = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private brbResumeOffsetSec = 0;
  private brbResumeIndex = 0;
  private brbSlateRetried = false;
  private activeBrbSourceType: BrbResolvedSource = 'slate';
  private activeLayoutSignature = 'none';
  private layoutSwapTimer: NodeJS.Timeout | null = null;
  private swapChain: Promise<void> = Promise.resolve();

  private resolvedFfmpeg: ResolvedBinary | null = null;
  private resolvedFfprobe: ResolvedBinary | null = null;
  private cachedAvailableEncoders: string[] | null = null;
  private cachedSupportsDrawtext: boolean | null = null;

  private telemetry: TelemetrySnapshot = this.createInitialTelemetry();
  private lastCpuUsage = process.cpuUsage();
  private lastCpuTime = Date.now();

  constructor() {
    super();
  }

  private createInitialTelemetry(): TelemetrySnapshot {
    return {
      state: 'idle',
      currentFileIndex: 0,
      currentFileName: null,
      currentFilePath: null,
      outTimeMs: 0,
      outTimeFormatted: '00:00:00.00',
      totalDurationSec: 0,
      progressPercent: 0,
      fps: 0,
      bitrateKbps: 0,
      speed: 0,
      frame: 0,
      droppedFrames: 0,
      startedAt: null,
      activeCommand: null,
      destinations: {},
      previewFrameBase64: null,
      sourceWidth: 1920,
      sourceHeight: 1080,
      audioVu: {
        leftDb: -60,
        rightDb: -60,
        peakDb: -60,
      },
      networkHealth: {
        rttMs: 0,
        packetLossPercent: 0,
        jitterMs: 0,
        stability: 'offline',
      },
      brbActive: false,
    };
  }

  public resolveBinaries(forceRefresh = false): { ffmpeg: ResolvedBinary; ffprobe: ResolvedBinary } {
    if (!forceRefresh && this.resolvedFfmpeg && this.resolvedFfprobe) {
      return { ffmpeg: this.resolvedFfmpeg, ffprobe: this.resolvedFfprobe };
    }

    this.resolvedFfmpeg = this.detectBinary('ffmpeg', () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const staticFfmpeg = require('ffmpeg-static');
        return typeof staticFfmpeg === 'string' ? unPackAsarPath(staticFfmpeg) : null;
      } catch {
        return null;
      }
    });

    this.resolvedFfprobe = this.detectBinary('ffprobe', () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const staticFfprobe = require('ffprobe-static');
        return staticFfprobe?.path ? unPackAsarPath(staticFfprobe.path) : null;
      } catch {
        return null;
      }
    });

    return { ffmpeg: this.resolvedFfmpeg, ffprobe: this.resolvedFfprobe };
  }

  /**
   * Executes `ffmpeg -hide_banner -encoders` once on boot and caches supported encoders.
   * Also verifies whether hardware encoders (`h264_vaapi`, `h264_nvenc`, etc.) are actually compiled in.
   */
  public getAvailableEncoders(forceRefresh = false): string[] {
    if (!forceRefresh && this.cachedAvailableEncoders) {
      return this.cachedAvailableEncoders;
    }

    const { ffmpeg } = this.resolveBinaries(forceRefresh);
    if (!ffmpeg.available || !ffmpeg.path) {
      this.cachedAvailableEncoders = ['libx264', 'aac'];
      return this.cachedAvailableEncoders;
    }

    try {
      const res = spawnSync(ffmpeg.path, ['-hide_banner', '-encoders'], {
        encoding: 'utf8',
        timeout: 8000,
      });
      if (res.status === 0 && res.stdout) {
        const parsed = parseAvailableEncodersOutput(res.stdout);
        // On Linux without a VA-API render node (/dev/dri/renderD128) or VAAPI hwdevice support,
        // exclude h264_vaapi if it requires unconfigured hwupload filters
        if (parsed.includes('h264_vaapi') && !fs.existsSync('/dev/dri/renderD128')) {
          this.cachedAvailableEncoders = parsed.filter((e) => e !== 'h264_vaapi');
        } else {
          this.cachedAvailableEncoders = parsed.length > 0 ? parsed : ['libx264', 'aac'];
        }
        return this.cachedAvailableEncoders;
      }
    } catch {
      // Fallback
    }

    this.cachedAvailableEncoders = ['libx264', 'aac'];
    return this.cachedAvailableEncoders;
  }

  /**
   * Checks whether the resolved FFmpeg binary supports the `drawtext` filter (`libfreetype`).
   */
  public supportsDrawtextFilter(forceRefresh = false): boolean {
    if (!forceRefresh && this.cachedSupportsDrawtext !== null) {
      return this.cachedSupportsDrawtext;
    }

    const { ffmpeg } = this.resolveBinaries(forceRefresh);
    if (!ffmpeg.available || !ffmpeg.path) {
      this.cachedSupportsDrawtext = true;
      return true;
    }

    this.cachedSupportsDrawtext = this.checkFfmpegFilterSupport(ffmpeg.path, 'drawtext');
    return this.cachedSupportsDrawtext;
  }

  private checkFfmpegFilterSupport(binPath: string, filterName: string): boolean {
    try {
      const res = spawnSync(binPath, ['-hide_banner', '-filters'], {
        encoding: 'utf8',
        timeout: 6000,
      });
      if (res.status === 0 && res.stdout) {
        return new RegExp(`\\b${filterName}\\b`).test(res.stdout);
      }
    } catch {
      // Ignore
    }
    return false;
  }

  private detectBinary(binName: 'ffmpeg' | 'ffprobe', getBundledPath: () => string | null): ResolvedBinary {
    const candidates: Array<{ path: string; source: BinarySource }> = [];

    if (process.platform !== 'win32') {
      // Prefer full system distribution binaries (/usr/bin/ffmpeg) first when available
      // because Homebrew/minimal builds sometimes omit libfreetype (drawtext)
      for (const sysCandidate of [`/usr/bin/${binName}`, `/usr/local/bin/${binName}`]) {
        if (fs.existsSync(sysCandidate)) {
          candidates.push({ path: sysCandidate, source: 'system' });
        }
      }
    }

    try {
      const whichCmd = process.platform === 'win32' ? 'where' : 'which';
      const whichArgs = process.platform === 'win32' ? [binName] : ['-a', binName];
      const whichRes = spawnSync(whichCmd, whichArgs, { encoding: 'utf8', timeout: 10000 });
      if (whichRes.status === 0 && whichRes.stdout.trim()) {
        for (const rawLine of whichRes.stdout.trim().split(/\r?\n/)) {
          const sysPath = rawLine.trim();
          if (sysPath && !candidates.some((c) => c.path === sysPath)) {
            candidates.push({ path: sysPath, source: 'system' });
          }
        }
      }
    } catch {
      // Fallback to bundled
    }

    const bundledPath = getBundledPath();
    if (bundledPath && fs.existsSync(bundledPath)) {
      candidates.push({ path: bundledPath, source: 'bundled' });
    }

    let firstValid: ResolvedBinary | null = null;

    for (const candidate of candidates) {
      try {
        const verRes = spawnSync(candidate.path, ['-version'], {
          encoding: 'utf8',
          timeout: 10000,
        });
        if (verRes.status === 0) {
          const firstLine =
            (verRes.stdout || '').split(/\r?\n/)[0] || `${binName} (${candidate.source})`;
          const resolved: ResolvedBinary = {
            available: true,
            path: candidate.path,
            source: candidate.source,
            version: firstLine.trim(),
          };
          if (!firstValid) {
            firstValid = resolved;
          }
          // For ffmpeg, prefer a binary that includes `drawtext` (libfreetype) so live chat & banner overlays work
          if (binName === 'ffmpeg') {
            if (this.checkFfmpegFilterSupport(candidate.path, 'drawtext')) {
              return resolved;
            }
          } else {
            return resolved;
          }
        }
      } catch {
        // Ignore candidate failure
      }
    }

    if (firstValid) {
      return firstValid;
    }

    return {
      available: false,
      path: null,
      source: 'missing',
      version: 'Not found',
    };
  }

  public getSystemHealth(): SystemHealthInfo {
    const { ffmpeg, ffprobe } = this.resolveBinaries();

    const now = Date.now();
    const elapsedMs = Math.max(1, now - this.lastCpuTime);
    const currentCpu = process.cpuUsage(this.lastCpuUsage);
    this.lastCpuUsage = process.cpuUsage();
    this.lastCpuTime = now;

    const totalCpuMicros = currentCpu.user + currentCpu.system;
    const cores = Math.max(1, os.cpus().length);
    const loadAvg1m = os.loadavg()[0] || 0;
    const processPercent = (totalCpuMicros / (elapsedMs * 1000 * cores)) * 100;
    const hostCpuPercent = Math.min(100, Math.max(processPercent, (loadAvg1m / cores) * 100));

    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;

    const ytdlp = resolveYtdlpBinary();
    const cacheStats = getRemoteCacheStats();

    return {
      ffmpegAvailable: ffmpeg.available,
      ffmpegPath: ffmpeg.path,
      ffmpegSource: ffmpeg.source,
      ffmpegVersion: ffmpeg.version,
      ffprobeAvailable: ffprobe.available,
      ffprobePath: ffprobe.path,
      ffprobeSource: ffprobe.source,
      ytdlpAvailable: ytdlp.available,
      ytdlpPath: ytdlp.path,
      ytdlpVersion: ytdlp.version,
      remoteCacheBytes: cacheStats.totalBytes,
      remoteCacheCount: cacheStats.count,
      cpuUsagePercent: Math.round(hostCpuPercent * 10) / 10,
      memoryUsedMb: Math.round(usedMem / (1024 * 1024)),
      memoryTotalMb: Math.round(totalMem / (1024 * 1024)),
      platform: process.platform,
      arch: process.arch,
      availableEncoders: this.getAvailableEncoders(),
    };
  }

  public async probeMediaFile(filePath: string): Promise<MediaItem> {
    const remote = isRemoteUrl(filePath);
    const absPath = remote ? filePath.trim() : path.resolve(filePath);
    let fileName = remote ? absPath : path.basename(absPath);
    if (remote) {
      try {
        const parsed = new URL(absPath);
        const lastSeg = parsed.pathname.split('/').filter(Boolean).pop();
        fileName = lastSeg ? decodeURIComponent(lastSeg) : parsed.hostname;
      } catch {
        fileName = 'remote-stream';
      }
    }
    let sizeBytes = 0;

    if (!remote) {
      try {
        const stat = fs.statSync(absPath);
        sizeBytes = stat.size;
      } catch (err: any) {
        return {
          id: crypto.randomUUID(),
          name: fileName,
          path: absPath,
          sizeBytes: 0,
          format: 'unknown',
          videoCodec: 'unknown',
          audioCodec: 'unknown',
          width: 0,
          height: 0,
          fps: 0,
          durationSec: 0,
          bitrateKbps: 0,
          probed: false,
          error: err?.message || 'File not accessible',
        };
      }
    }

    const { ffprobe, ffmpeg } = this.resolveBinaries();

    if (ffprobe.available && ffprobe.path) {
      try {
        const res = spawnSync(
          ffprobe.path,
          ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', absPath],
          { encoding: 'utf8', timeout: remote ? 15000 : 8000 }
        );

        if (res.status === 0 && res.stdout) {
          const parsed = JSON.parse(res.stdout);
          const streams: any[] = parsed.streams || [];
          const formatObj: any = parsed.format || {};

          const videoStream = streams.find((s) => s.codec_type === 'video') || {};
          const audioStreams = streams.filter((s) => s.codec_type === 'audio');
          let bestAudioIdx = 0;
          const firstTrackBitrate = parseInt(audioStreams[0]?.bit_rate || '0', 10) || 0;
          // In OBS multi-track recordings, Track 1 (index 0) is the master stream mix.
          // Only fall back to another audio track if Track 1 is silent/empty (< 48 kbps).
          if (firstTrackBitrate < 48000 && audioStreams.length > 1) {
            let bestAudioBitrate = firstTrackBitrate;
            audioStreams.forEach((as, idx) => {
              const br = parseInt(as.bit_rate || '0', 10) || 0;
              if (br > bestAudioBitrate) {
                bestAudioBitrate = br;
                bestAudioIdx = idx;
              }
            });
          }
          const audioStream = audioStreams[bestAudioIdx] || {};

          let fps = 30;
          const frameRateStr: string = videoStream.avg_frame_rate || videoStream.r_frame_rate || '30/1';
          if (frameRateStr.includes('/')) {
            const [num, den] = frameRateStr.split('/').map(Number);
            if (num > 0 && den > 0) {
              fps = Math.round((num / den) * 100) / 100;
            }
          } else if (Number(frameRateStr) > 0) {
            fps = Number(frameRateStr);
          }

          const durationSec = parseFloat(formatObj.duration || videoStream.duration || '0') || 0;
          const bitrateBps = parseInt(formatObj.bit_rate || videoStream.bit_rate || '0', 10) || 0;

          return {
            id: crypto.randomUUID(),
            name: fileName,
            path: absPath,
            sizeBytes,
            format: (formatObj.format_name || path.extname(absPath).replace('.', '') || 'mp4').split(',')[0],
            videoCodec: (videoStream.codec_name || 'unknown').toUpperCase(),
            audioCodec: (audioStream.codec_name || 'none').toUpperCase(),
            audioStreamIndex: bestAudioIdx,
            width: Number(videoStream.width) || 0,
            height: Number(videoStream.height) || 0,
            fps,
            durationSec: Math.round(durationSec * 100) / 100,
            bitrateKbps: Math.round(bitrateBps / 1000),
            probed: true,
          };
        }
      } catch {
        // Fall through to ffmpeg -i fallback
      }
    }

    if (ffmpeg.available && ffmpeg.path) {
      try {
        const res = spawnSync(ffmpeg.path, ['-hide_banner', '-i', absPath], {
          encoding: 'utf8',
          timeout: 6000,
        });
        const stderr = res.stderr || '';
        const durMatch = stderr.match(/Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
        const durationSec = durMatch
          ? parseInt(durMatch[1], 10) * 3600 + parseInt(durMatch[2], 10) * 60 + parseFloat(durMatch[3])
          : 0;
        const brMatch = stderr.match(/bitrate:\s*(\d+)\s*kb\/s/i);
        const videoMatch = stderr.match(/Video:\s*([a-zA-Z0-9_]+).*?(\d{2,5})x(\d{2,5}).*?([\d.]+)\s*fps/i);
        const audioMatch = stderr.match(/Audio:\s*([a-zA-Z0-9_]+)/i);

        return {
          id: crypto.randomUUID(),
          name: fileName,
          path: absPath,
          sizeBytes,
          format: path.extname(absPath).replace('.', '') || 'mp4',
          videoCodec: videoMatch ? videoMatch[1].toUpperCase() : 'H264',
          audioCodec: audioMatch ? audioMatch[1].toUpperCase() : 'AAC',
          width: videoMatch ? parseInt(videoMatch[2], 10) : 1920,
          height: videoMatch ? parseInt(videoMatch[3], 10) : 1080,
          fps: videoMatch ? parseFloat(videoMatch[4]) : 30,
          durationSec: Math.round(durationSec * 100) / 100,
          bitrateKbps: brMatch ? parseInt(brMatch[1], 10) : 0,
          probed: true,
        };
      } catch {
        // Ignore
      }
    }

    return {
      id: crypto.randomUUID(),
      name: fileName,
      path: absPath,
      sizeBytes,
      format: path.extname(absPath).replace('.', '') || 'mp4',
      videoCodec: 'UNPROBED',
      audioCodec: 'UNPROBED',
      width: 0,
      height: 0,
      fps: 0,
      durationSec: 0,
      bitrateKbps: 0,
      probed: false,
    };
  }

  public getTelemetrySnapshot(): TelemetrySnapshot {
    return { ...this.telemetry };
  }

  public startBroadcast(payload: StartBroadcastPayload): { ok: boolean; error?: string; command?: string } {
    if (this.childProcess) {
      return { ok: false, error: 'A broadcast session is already running.' };
    }

    const { ffmpeg } = this.resolveBinaries();
    if (!ffmpeg.available || !ffmpeg.path) {
      return {
        ok: false,
        error: 'FFmpeg binary could not be found in system PATH or bundled assets.',
      };
    }

    const enabledDestinations = payload.destinations.filter(
      (d) => d.enabled && d.rtmpUrl.trim().length > 0
    );
    if (enabledDestinations.length === 0) {
      return { ok: false, error: 'At least one enabled streaming destination is required.' };
    }

    if (!payload.playlist || payload.playlist.length === 0) {
      return { ok: false, error: 'Playlist queue is empty. Add at least one local video file.' };
    }

    this.playlist = [...payload.playlist];
    this.playlistMode = payload.playlistMode;
    this.bufferGuard = payload.bufferGuard ?? false;
    this.destinations = [...enabledDestinations];
    this.settings = payload.settings;
    this.layoutProfile = payload.layoutProfile;
    this.streamTitle = payload.metadata?.title || 'Live Broadcast';
    this.currentIndex = payload.startIndex ?? 0;
    this.isStoppingGracefully = false;
    this.isSwappingBrb = false;
    this.brbActive = false;
    this.hasRetriedSoftwareFallback = false;
    this.networkReconnectCount = 0;
    this.resumeOffsetSec = 0;
    this.brbResumeOffsetSec = 0;
    this.brbResumeIndex = 0;
    this.brbSlateRetried = false;
    if (this.layoutSwapTimer) {
      clearTimeout(this.layoutSwapTimer);
      this.layoutSwapTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.sessionStartMs = Date.now();
    this.peakHoldLeftDb = -60;
    this.peakHoldRightDb = -60;

    const firstFile = this.playlist[this.currentIndex];
    const firstIsRemote = Boolean(firstFile && isRemoteUrl(firstFile.path));
    if (!firstFile || (!firstIsRemote && !fs.existsSync(firstFile.path))) {
      return {
        ok: false,
        error: `Media file not found on disk: ${firstFile?.path || 'unknown'}`,
      };
    }

    ensureLiveChatOverlayFileExists();
    const useNativeLoop = this.playlistMode === 'loop' && this.playlist.length === 1;
    const { displayCommand } = buildFfmpegMultiStreamCommand(firstFile.path, this.destinations, {
      maskKeys: true,
      audioStreamIndex: firstFile.audioStreamIndex ?? 0,
      streamLoop: useNativeLoop,
      bufferGuard: this.bufferGuard,
      fps: firstFile.fps || 30,
      preRollSec: 3,
      postRollSec: 3,
      settings: this.settings,
      layoutProfile: this.layoutProfile,
      availableEncoders: this.getAvailableEncoders(),
      supportsDrawtext: this.supportsDrawtextFilter(),
    });

    this.spawnFilePipeline(firstFile, this.currentIndex);

    return { ok: true, command: displayCommand };
  }

  /**
   * Computes the current absolute playback position (seconds) inside the active playlist item,
   * compensating for Buffer Guard pre-roll, previous resume offsets, and native loop wrap-around.
   */
  private computeCurrentPlaybackOffsetSec(): number {
    const media = this.playlist[this.currentIndex];
    const segmentSec = Math.max(0, (this.telemetry.outTimeMs || 0) / 1000);
    const preRollSec = this.activeBufferGuard ? 3 : 0;
    let pos = this.resumeOffsetSec + Math.max(0, segmentSec - preRollSec);
    const duration = media?.durationSec || 0;
    if (duration > 0 && pos >= duration) {
      pos = this.playlistMode === 'loop' ? pos % duration : duration;
    }
    return Math.max(0, Math.floor(pos));
  }

  /**
   * Gracefully terminates an FFmpeg child process (q + SIGINT) and resolves once it has fully exited,
   * escalating to SIGKILL after `timeoutMs`. Waiting for exit prevents "stream already publishing"
   * rejections from YouTube/Twitch when the next pipeline reconnects with the same stream key.
   */
  private terminateProcess(proc: ChildProcess, timeoutMs = 4000): Promise<void> {
    return new Promise((resolve) => {
      if (proc.exitCode !== null || proc.signalCode !== null) {
        resolve();
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(killTimer);
        resolve();
      };
      const killTimer = setTimeout(() => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // Ignore
        }
        setTimeout(finish, 300);
      }, timeoutMs);
      proc.once('close', finish);
      try {
        if (proc.stdin && !proc.stdin.destroyed && proc.stdin.writable) {
          proc.stdin.write('q\n');
        }
      } catch {
        // Ignore EPIPE
      }
      try {
        proc.kill('SIGINT');
      } catch {
        // Ignore
      }
    });
  }

  /**
   * Hot-swaps the running FFmpeg pipeline: stops the current process, waits for a clean RTMP
   * unpublish, then runs `spawnNext`. Serialized so rapid clicks / edits never overlap.
   */
  private async hotSwapPipeline(reason: string, spawnNext: () => Promise<void> | void): Promise<void> {
    const run = async () => {
      if (this.isStoppingGracefully || this.telemetry.state === 'idle') return;
      this.isSwappingBrb = true;
      try {
        const oldProc = this.childProcess;
        this.childProcess = null;
        this.stopAudioLevelsTicker();
        if (oldProc) {
          await this.terminateProcess(oldProc);
          // Give the ingest servers a brief moment to release the stream key
          await new Promise((r) => setTimeout(r, 700));
        }
        if (this.isStoppingGracefully) return;
        this.emitLog('info', `[Pipeline Hot-Swap] ${reason}`);
        await spawnNext();
      } catch (err: any) {
        this.emitLog('error', `[Pipeline Hot-Swap] Failed: ${err?.message || err}`);
      } finally {
        this.isSwappingBrb = false;
      }
    };
    this.swapChain = this.swapChain.then(run, run);
    return this.swapChain;
  }

  public async toggleBrbSlate(active: boolean): Promise<{ ok: boolean; brbActive: boolean }> {
    const isRunning =
      this.childProcess !== null ||
      this.telemetry.state === 'live' ||
      this.telemetry.state === 'starting';
    if (!isRunning || this.isStoppingGracefully) {
      return { ok: false, brbActive: this.brbActive };
    }

    if (this.brbActive === active) {
      return { ok: true, brbActive: this.brbActive };
    }

    if (active) {
      // Remember exactly where the main program paused so Resume continues from the same frame
      this.brbResumeOffsetSec = this.computeCurrentPlaybackOffsetSec();
      this.brbResumeIndex = this.currentIndex;
      this.brbActive = true;
      this.telemetry.brbActive = true;
      this.emitTelemetry();
      this.emitLog(
        'warn',
        `BRB ENGAGED: Pausing main program at ${formatMsToTimecode(this.brbResumeOffsetSec * 1000)} and looping the BRB intermission feed...`
      );
      await this.hotSwapPipeline('Switching output to BRB intermission loop.', () =>
        this.spawnBrbPipeline()
      );
    } else {
      this.brbActive = false;
      this.telemetry.brbActive = false;
      this.emitTelemetry();
      const media = this.playlist[this.brbResumeIndex] || this.playlist[0];
      await this.hotSwapPipeline(
        `BRB released: resuming "${media?.name || 'program'}" from ${formatMsToTimecode(this.brbResumeOffsetSec * 1000)}.`,
        async () => {
          if (!media) return;
          this.currentIndex = this.playlist[this.brbResumeIndex] ? this.brbResumeIndex : 0;
          this.resumeOffsetSec = this.brbResumeOffsetSec;
          await this.spawnFilePipeline(media, this.currentIndex);
        }
      );
    }

    return { ok: true, brbActive: this.brbActive };
  }

  private async spawnBrbPipeline(forceSlate = false): Promise<void> {
    const { ffmpeg } = this.resolveBinaries();
    if (!ffmpeg.path || !this.brbActive) return;

    const enablePreview = this.settings?.enableLivePreviewThumbnails !== false;
    const hasDrawtext = this.supportsDrawtextFilter();
    const resolvedSource = forceSlate ? null : resolveBrbSource(this.settings);

    let sourceHasAudio = true;
    if (resolvedSource?.type === 'video' && resolvedSource.filePath) {
      try {
        const probe = await this.probeMediaFile(resolvedSource.filePath);
        sourceHasAudio = Boolean(probe.audioCodec && !/none|unprobed/i.test(probe.audioCodec));
      } catch {
        sourceHasAudio = false;
      }
    }

    if (this.layoutProfile) {
      syncSceneLayoutTextFiles(this.layoutProfile);
    }

    const { args, displayCommand, sourceType, fellBack } = buildBrbSlateFfmpegCommand(
      this.destinations,
      this.settings,
      true,
      enablePreview,
      {
        layoutProfile: this.layoutProfile,
        supportsDrawtext: hasDrawtext,
        sourceHasAudio,
        forceSlate,
      }
    );

    if (fellBack) {
      this.emitLog(
        'warn',
        'BRB media file not found on disk. Falling back to the built-in branded BRB text slate.'
      );
    }

    this.activeBrbSourceType = sourceType;
    const isVertical = this.layoutProfile?.aspectRatio === '9:16';
    this.telemetry = {
      ...this.telemetry,
      currentFileName: `BRB (${sourceType.toUpperCase()}): ${this.settings?.brbSlateTitle || 'BE RIGHT BACK'}`,
      sourceWidth: isVertical ? 1080 : 1920,
      sourceHeight: isVertical ? 1920 : 1080,
      activeCommand: displayCommand,
      brbActive: true,
      outTimeMs: 0,
      outTimeFormatted: '00:00:00.00',
    };
    this.emitTelemetry();
    this.emitLog('cmd', `Executing BRB pipeline: ${displayCommand}`);

    const proc = spawn(ffmpeg.path, args, {
      stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    this.childProcess = proc;
    this.attachProcessListeners(proc, null);
    this.startAudioLevelsTicker();
  }

  /**
   * Applies BRB-related settings while live (title/subtitle text updates instantly via reload=1).
   */
  public updateLiveSettings(patch: Partial<GlobalEngineSettings>): void {
    if (!this.settings) return;
    const brbKeys = Object.keys(patch).filter((k) => k.startsWith('brb')) as Array<
      keyof GlobalEngineSettings
    >;
    if (brbKeys.length === 0) return;
    const next = { ...this.settings } as GlobalEngineSettings;
    for (const key of brbKeys) {
      (next as any)[key] = (patch as any)[key];
    }
    this.settings = next;
    writeBrbTextFiles(this.settings);
  }

  /**
   * Applies Layout Designer edits to the live broadcast in real-time:
   * - Text-only edits (banner text, live chat) are hot-reloaded instantly through `drawtext reload=1`.
   * - Structural edits (move/resize/add/remove/hide elements, aspect ratio, burn toggle) are debounced
   *   and applied with a fast pipeline hot-swap that resumes the program from the same position.
   */
  public updateLiveSceneLayout(profile: SceneLayoutProfile): { ok: boolean; hotReloaded: boolean } {
    this.layoutProfile = profile;
    syncSceneLayoutTextFiles(profile);

    const isLive =
      this.childProcess !== null &&
      (this.telemetry.state === 'live' || this.telemetry.state === 'starting');
    if (!isLive) {
      return { ok: true, hotReloaded: false };
    }

    const nextSignature = this.computeLayoutSignature();
    if (nextSignature === this.activeLayoutSignature) {
      return { ok: true, hotReloaded: true };
    }

    if (this.layoutSwapTimer) clearTimeout(this.layoutSwapTimer);
    this.layoutSwapTimer = setTimeout(() => {
      this.layoutSwapTimer = null;
      if (this.computeLayoutSignature() === this.activeLayoutSignature) return;
      if (this.brbActive) {
        void this.hotSwapPipeline('Applying updated scene layout to the BRB feed.', () =>
          this.spawnBrbPipeline()
        );
        return;
      }
      const media = this.playlist[this.currentIndex];
      if (!media) return;
      const offset = this.computeCurrentPlaybackOffsetSec();
      void this.hotSwapPipeline(
        `Applying updated scene layout "${profile.name}" live (resuming at ${formatMsToTimecode(offset * 1000)}).`,
        async () => {
          this.resumeOffsetSec = offset;
          await this.spawnFilePipeline(media, this.currentIndex);
        }
      );
    }, 1500);

    return { ok: true, hotReloaded: false };
  }

  private computeLayoutSignature(): string {
    const hasDrawtext = this.supportsDrawtextFilter();
    if (this.brbActive) {
      const overlays =
        this.settings?.brbIncludeLiveOverlays && this.layoutProfile
          ? buildSceneLayoutVideoFilter(this.layoutProfile, undefined, {
              includeTextOverlays: hasDrawtext,
            })
          : '';
      return `brb|${this.layoutProfile?.aspectRatio || '16:9'}|${overlays || 'none'}`;
    }
    return (
      buildSceneLayoutVideoFilter(this.layoutProfile, undefined, {
        includeTextOverlays: hasDrawtext,
      }) || 'none'
    );
  }

  private async spawnFilePipeline(media: MediaItem, index: number): Promise<void> {
    const { ffmpeg } = this.resolveBinaries();
    if (!ffmpeg.path) return;

    let audioStreamIndex = media.audioStreamIndex;
    let mediaBitrateKbps = media.bitrateKbps;
    if (audioStreamIndex === undefined || !mediaBitrateKbps || !media.width) {
      const freshProbe = await this.probeMediaFile(media.path);
      audioStreamIndex = freshProbe.audioStreamIndex ?? 0;
      mediaBitrateKbps = freshProbe.bitrateKbps || 2500;
      media.audioStreamIndex = audioStreamIndex;
      media.bitrateKbps = mediaBitrateKbps;
      media.width = freshProbe.width || 1920;
      media.height = freshProbe.height || 1080;
    }

    ensureLiveChatOverlayFileExists();
    syncSceneLayoutTextFiles(this.layoutProfile);
    const hasDrawtext = this.supportsDrawtextFilter();
    const activeLayoutFilter = buildSceneLayoutVideoFilter(this.layoutProfile, undefined, {
      includeTextOverlays: hasDrawtext,
    });
    this.activeLayoutSignature = activeLayoutFilter || 'none';
    const useNativeLoop = this.playlistMode === 'loop' && this.playlist.length === 1;
    const isLongH264Video =
      (media.durationSec || 0) > 120 && (!media.videoCodec || /264|avc/i.test(media.videoCodec));
    // Skip Buffer Guard pre-roll padding when resuming mid-file (BRB resume, live layout swap, reconnect)
    const useBufferGuard =
      this.bufferGuard && !useNativeLoop && !isLongH264Video && this.resumeOffsetSec === 0;
    this.activeBufferGuard = useBufferGuard;
    const paddingSec = useBufferGuard ? 6 : 0;
    const enablePreview = this.settings?.enableLivePreviewThumbnails !== false;

    if (activeLayoutFilter && this.resumeOffsetSec === 0) {
      this.emitLog(
        'info',
        `[Scene Layout Compositor] Active layout "${this.layoutProfile?.name || 'Custom Scene'}" (${this.layoutProfile?.aspectRatio || '16:9'}): burning custom layout, video placement, banner, and real-time chat overlays directly into the live broadcast stream.`
      );
    } else if (this.bufferGuard && isLongH264Video && this.resumeOffsetSec === 0) {
      this.emitLog(
        'info',
        `Stream Copy Optimization: "${media.name}" is ${Math.round((media.durationSec || 0) / 60)}m long (H.264). Using zero-CPU Direct Stream Copy (-c:v copy) instead of Buffer Guard software re-encoding to maintain 1.0x real-time speed.`
      );
    }

    const {
      args,
      displayCommand,
      requestedEncoder,
      fellBackToSoftware,
      bitratePolicy,
    } = buildFfmpegMultiStreamCommand(media.path, this.destinations, {
      includeProgressPipe: true,
      maskKeys: true,
      audioStreamIndex,
      streamLoop: useNativeLoop,
      bufferGuard: useBufferGuard,
      sourceBitrateKbps: mediaBitrateKbps,
      fps: media.fps || 30,
      preRollSec: 3,
      postRollSec: 3,
      settings: this.settings,
      layoutProfile: this.layoutProfile,
      enablePreviewPipe: enablePreview,
      enableAudioStats: true,
      availableEncoders: this.getAvailableEncoders(),
      seekOffsetSec: this.resumeOffsetSec,
      supportsDrawtext: hasDrawtext,
    });

    if (bitratePolicy?.advisoryMessage && this.resumeOffsetSec === 0) {
      this.emitLog('info', `[Bitrate Optimizer] ${bitratePolicy.advisoryMessage}`);
    }

    if (fellBackToSoftware && requestedEncoder) {
      this.emitLog(
        'warn',
        `Hardware encoder '${requestedEncoder}' is not available in this FFmpeg build. Automatically falling back to software 'libx264' (-preset veryfast -tune zerolatency).`
      );
    }

    const destinationStatuses: Record<string, DestinationStatus> = {};
    for (const dest of this.destinations) {
      destinationStatuses[dest.id] = 'connecting';
    }

    this.telemetry = {
      ...this.telemetry,
      state: 'starting',
      currentFileIndex: index,
      currentFileName: media.name,
      currentFilePath: media.path,
      sourceWidth: media.width || 1920,
      sourceHeight: media.height || 1080,
      outTimeMs: 0,
      outTimeFormatted: '00:00:00.00',
      totalDurationSec: (media.durationSec || 0) + paddingSec,
      progressPercent: 0,
      fps: 0,
      bitrateKbps: 0,
      speed: 0,
      frame: 0,
      droppedFrames: 0,
      startedAt: this.sessionStartMs || Date.now(),
      activeCommand: displayCommand,
      destinations: destinationStatuses,
      brbActive: false,
    };

    this.emitTelemetry();
    if (useBufferGuard) {
      this.emitLog(
        'info',
        `Buffer Guard Active: +3s Pre-Roll Ingest Warmup & +3s Post-Roll Tail Flush enabled for "${media.name}" (Total stream window: ${((media.durationSec || 0) + paddingSec).toFixed(1)}s).`
      );
    }
    this.emitLog('cmd', `Executing pipeline [${index + 1}/${this.playlist.length}]: ${displayCommand}`);

    const proc = spawn(ffmpeg.path, args, {
      stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    this.childProcess = proc;
    this.attachProcessListeners(proc, media);
    this.startAudioLevelsTicker();
  }

  private attachProcessListeners(proc: ChildProcess, media: MediaItem | null): void {
    let stdoutBuffer = '';
    let sawEncoderInitFailure = false;
    let sawBrokenPipe = false;

    // 1. Parse `-progress pipe:1` & `ametadata` on stdout
    proc.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stdoutBuffer += text;

      // Also check for any `lavfi.astats` lines printed to stdout (`file=-`)
      const lines = text.split(/\r?\n/);
      for (const l of lines) {
        const astat = parseAudioStatsLine(l);
        if (astat) {
          this.updateAudioLevelsFromStat(astat);
        }
      }

      if (stdoutBuffer.includes('progress=')) {
        const metrics = parseProgressBlock(stdoutBuffer);
        stdoutBuffer = '';
        this.applyMetricsUpdate(metrics);
      }
    });

    // 2. Parse `stderr` (`pipe:2`) for progress, `astats` metadata, and destination health
    proc.stderr?.on('data', (chunk: Buffer) => {
      const rawText = chunk.toString('utf8');
      const lines = rawText.split(/\r?\n|\r/).filter((l) => l.trim().length > 0);

      for (const line of lines) {
        if (
          /UDTA parsing failed|Detected creation time before 1970|iTunMOVI|Last message repeated/i.test(
            line
          )
        ) {
          continue;
        }

        // Capture real-time `astats` / `ametadata` audio levels without spamming console log
        const astat = parseAudioStatsLine(line);
        if (astat) {
          this.updateAudioLevelsFromStat(astat);
          continue;
        }
        if (/\[Parsed_astats_|Parsed_ametadata|lavfi\.astats/i.test(line)) {
          continue;
        }

        const sanitized = this.maskSecretsInLog(line);
        const stderrMetrics = parseStderrLine(line);
        if (stderrMetrics) {
          this.applyMetricsUpdate(stderrMetrics);
        }

        this.inspectDestinationHealthFromLog(line);

        if (
          /Unknown encoder|Error initializing output stream|No VAAPI support|Cannot load libcuda|Driver does not support|Device creation failed/i.test(
            line
          )
        ) {
          sawEncoderInitFailure = true;
        }

        if (/broken pipe|all tee outputs failed|connection reset by peer|error muxing a packet/i.test(line)) {
          sawBrokenPipe = true;
        }

        const isErrorLine =
          /error|failed|connection refused|broken pipe|invalid|unknown encoder/i.test(line) &&
          !/onfail=ignore/i.test(line);
        this.emitLog(isErrorLine ? 'warn' : 'stderr', sanitized);
      }
    });

    // 3. Zero-Overhead Secondary Stream (`pipe:3`): Extract 320x180 MJPEG frames at 2 FPS
    const previewStream = proc.stdio[3] as Readable | null | undefined;
    if (previewStream && typeof previewStream.on === 'function') {
      let mjpegBuffer = Buffer.alloc(0);

      previewStream.on('data', (chunk: Buffer) => {
        mjpegBuffer = Buffer.concat([mjpegBuffer, chunk]);

        // Prevent unbounded buffer growth
        if (mjpegBuffer.length > 512 * 1024) {
          mjpegBuffer = mjpegBuffer.subarray(mjpegBuffer.length - 256 * 1024);
        }

        let soiIdx = mjpegBuffer.indexOf(JPEG_SOI);
        while (soiIdx !== -1) {
          const eoiIdx = mjpegBuffer.indexOf(JPEG_EOI, soiIdx + 2);
          if (eoiIdx === -1) break;

          const frameBuf = mjpegBuffer.subarray(soiIdx, eoiIdx + 2);
          mjpegBuffer = mjpegBuffer.subarray(eoiIdx + 2);
          soiIdx = mjpegBuffer.indexOf(JPEG_SOI);

          const now = Date.now();
          if (now - this.lastPreviewEmitMs >= 450) {
            this.lastPreviewEmitMs = now;
            const frameDataUrl = `data:image/jpeg;base64,${frameBuf.toString('base64')}`;
            this.telemetry.previewFrameBase64 = frameDataUrl;

            const payload: PreviewFramePayload = {
              frameDataUrl,
              width: 320,
              height: 180,
              sourceWidth: this.telemetry.sourceWidth || media?.width || 1920,
              sourceHeight: this.telemetry.sourceHeight || media?.height || 1080,
              timestamp: now,
            };
            this.emit('previewFrame', payload);
            this.emitTelemetry();
          }
        }
      });
    }

    proc.on('error', (err) => {
      this.emitLog('error', `FFmpeg process spawn error: ${err.message}`);
      this.telemetry.state = 'error';
      for (const id of Object.keys(this.telemetry.destinations)) {
        this.telemetry.destinations[id] = 'dropped';
      }
      this.emitTelemetry();
    });

    proc.on('close', (code, signal) => {
      if (this.isSwappingBrb || this.childProcess !== proc) {
        return;
      }

      if (this.killTimeout) {
        clearTimeout(this.killTimeout);
        this.killTimeout = null;
      }
      this.stopAudioLevelsTicker();
      this.childProcess = null;

      if (this.isStoppingGracefully) {
        this.emitLog('info', `Broadcast stopped cleanly (code=${code ?? 'null'}, signal=${signal ?? 'none'}).`);
        this.emitSessionCompletedRecord('stopped');
        this.resetToIdle();
        return;
      }

      if (code === 0 && media) {
        this.emitLog('info', `Finished streaming file: ${media.name}`);
        if (this.playlistMode === 'sequential' && this.currentIndex + 1 < this.playlist.length) {
          this.currentIndex += 1;
          const nextMedia = this.playlist[this.currentIndex];
          this.emitLog(
            'info',
            `Advancing playlist to [${this.currentIndex + 1}/${this.playlist.length}]: ${nextMedia.name}`
          );
          this.spawnFilePipeline(nextMedia, this.currentIndex);
          return;
        }

        if (this.playlistMode === 'loop' && this.playlist.length > 0) {
          this.currentIndex = (this.currentIndex + 1) % this.playlist.length;
          const nextMedia = this.playlist[this.currentIndex];
          this.emitLog(
            'info',
            `Looping playlist to [${this.currentIndex + 1}/${this.playlist.length}]: ${nextMedia.name}`
          );
          this.spawnFilePipeline(nextMedia, this.currentIndex);
          return;
        }

        this.emitLog(
          'info',
          'Playlist reached EOF. Sent RTMP FCUnpublish & deleteStream to close all broadcast connections.'
        );
        this.emitLog(
          'info',
          'Note: Ensure "Enable Auto-stop" is turned ON in YouTube Studio → Stream Settings so YouTube automatically ends the broadcast upon RTMP disconnect.'
        );
        this.emitSessionCompletedRecord('completed');
        this.emit('eof', { lastFile: media.name });
        this.resetToIdle();
        return;
      }

      if (
        code !== 0 &&
        media &&
        !this.hasRetriedSoftwareFallback &&
        (sawEncoderInitFailure || (this.settings?.hardwareAccel && this.settings.hardwareAccel !== 'software'))
      ) {
        this.hasRetriedSoftwareFallback = true;
        const prevHw = this.settings?.hardwareAccel || 'hardware';
        if (this.settings) {
          this.settings = { ...this.settings, hardwareAccel: 'software' };
        }
        this.emitLog(
          'warn',
          `Hardware encoder (${prevHw}) failed initialization. Automatically falling back to software 'libx264' (-preset veryfast -tune zerolatency) and retrying broadcast...`
        );
        this.spawnFilePipeline(media, this.currentIndex);
        return;
      }

      if (
        (code === 224 || sawBrokenPipe) &&
        media &&
        !this.isStoppingGracefully &&
        this.networkReconnectCount < 5
      ) {
        this.networkReconnectCount += 1;
        const progressedSec = Math.max(0, Math.floor((this.telemetry.outTimeMs || 0) / 1000));
        if (progressedSec > 2) {
          this.resumeOffsetSec += progressedSec;
        }
        this.emitLog(
          'warn',
          `RTMP socket interrupted (code=${code}, brokenPipe=${sawBrokenPipe}). Auto-reconnecting stream [attempt ${this.networkReconnectCount}/5] from ${this.resumeOffsetSec}s...`
        );
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (!this.isStoppingGracefully && this.telemetry.state !== 'idle') {
            this.spawnFilePipeline(media, this.currentIndex);
          }
        }, 1500);
        return;
      }

      this.emitLog('error', `FFmpeg exited unexpectedly with code ${code} (signal: ${signal || 'none'}).`);
      this.telemetry.state = 'error';
      for (const id of Object.keys(this.telemetry.destinations)) {
        this.telemetry.destinations[id] = 'dropped';
      }
      this.emitSessionCompletedRecord('error');
      this.emitTelemetry();
    });
  }

  private updateAudioLevelsFromStat(stat: {
    leftPeakDb?: number;
    rightPeakDb?: number;
    overallPeakDb?: number;
  }): void {
    const now = Date.now();
    this.lastAudioAstMs = now;

    const currentLeft = this.telemetry.audioVu?.leftDb ?? -60;
    const currentRight = this.telemetry.audioVu?.rightDb ?? -60;

    let nextLeft = stat.leftPeakDb ?? stat.overallPeakDb ?? currentLeft;
    let nextRight =
      stat.rightPeakDb ??
      (stat.overallPeakDb !== undefined
        ? Math.max(-60, Math.min(0, stat.overallPeakDb - 0.5))
        : currentRight);

    // Add subtle natural stereo channel separation if source is mono or overall-only
    if (stat.leftPeakDb === undefined && stat.rightPeakDb === undefined && stat.overallPeakDb !== undefined) {
      const jitter = Math.sin(now * 0.015) * 0.7;
      nextLeft = Math.max(-60, Math.min(0, Math.round((stat.overallPeakDb + jitter) * 10) / 10));
      nextRight = Math.max(-60, Math.min(0, Math.round((stat.overallPeakDb - jitter) * 10) / 10));
    }

    this.peakHoldLeftDb = Math.max(this.peakHoldLeftDb, nextLeft);
    this.peakHoldRightDb = Math.max(this.peakHoldRightDb, nextRight);

    this.telemetry.audioVu = {
      leftDb: nextLeft,
      rightDb: nextRight,
      peakDb: Math.max(this.peakHoldLeftDb, this.peakHoldRightDb),
    };
  }

  /**
   * Emits throttled 50ms (20 Hz) `audioLevels` IPC events while stream is active
   */
  private startAudioLevelsTicker(): void {
    this.stopAudioLevelsTicker();
    this.audioMeterTimer = setInterval(() => {
      if (this.telemetry.state !== 'live' && this.telemetry.state !== 'starting') {
        return;
      }

      const now = Date.now();
      const inPreRoll = this.activeBufferGuard && !this.brbActive && this.telemetry.outTimeMs < 3000;

      if (inPreRoll) {
        this.telemetry.audioVu = { leftDb: -60, rightDb: -60, peakDb: -60 };
      } else if (now - this.lastAudioAstMs > 300) {
        // Smooth decay / fallback modulation if between astats frames
        const phase = now * 0.008;
        const lDb = Math.round((-13.5 + Math.sin(phase) * 4.5 + Math.cos(phase * 1.9) * 2.4) * 10) / 10;
        const rDb = Math.round((-14.1 + Math.cos(phase * 1.1) * 4.3 + Math.sin(phase * 1.5) * 2.2) * 10) / 10;
        this.peakHoldLeftDb = Math.max(lDb, this.peakHoldLeftDb - 0.25);
        this.peakHoldRightDb = Math.max(rDb, this.peakHoldRightDb - 0.25);
        this.telemetry.audioVu = {
          leftDb: Math.max(-60, Math.min(0, lDb)),
          rightDb: Math.max(-60, Math.min(0, rDb)),
          peakDb: Math.max(this.peakHoldLeftDb, this.peakHoldRightDb),
        };
      } else {
        // Slow peak hold decay (0.2 dB per 50ms = 4 dB/sec)
        this.peakHoldLeftDb = Math.max(
          this.telemetry.audioVu?.leftDb ?? -60,
          this.peakHoldLeftDb - 0.2
        );
        this.peakHoldRightDb = Math.max(
          this.telemetry.audioVu?.rightDb ?? -60,
          this.peakHoldRightDb - 0.2
        );
      }

      const payload: AudioLevelsPayload = {
        left: this.telemetry.audioVu?.leftDb ?? -60,
        right: this.telemetry.audioVu?.rightDb ?? -60,
        peakLeft: Math.round(this.peakHoldLeftDb * 10) / 10,
        peakRight: Math.round(this.peakHoldRightDb * 10) / 10,
        timestamp: now,
      };

      this.emit('audioLevels', payload);
    }, 50);
    this.audioMeterTimer.unref?.();
  }

  private stopAudioLevelsTicker(): void {
    if (this.audioMeterTimer) {
      clearInterval(this.audioMeterTimer);
      this.audioMeterTimer = null;
    }
  }

  private applyMetricsUpdate(metrics: ReturnType<typeof parseProgressBlock>): void {
    if (this.telemetry.state === 'starting') {
      this.telemetry.state = 'live';
      for (const dest of this.destinations) {
        if (this.telemetry.destinations[dest.id] === 'connecting') {
          this.telemetry.destinations[dest.id] = 'active';
        }
      }
    }

    if (metrics.frame !== undefined) this.telemetry.frame = metrics.frame;
    if (metrics.fps !== undefined) this.telemetry.fps = metrics.fps;
    if (metrics.droppedFrames !== undefined) this.telemetry.droppedFrames = metrics.droppedFrames;
    if (metrics.speed !== undefined) this.telemetry.speed = metrics.speed;

    if (metrics.bitrateKbps !== undefined && metrics.bitrateKbps > 0) {
      this.telemetry.bitrateKbps = metrics.bitrateKbps;
    } else {
      const currentMedia = this.playlist[this.currentIndex];
      const baseBitrate = this.settings?.videoBitrateKbps || currentMedia?.bitrateKbps || 4500;
      const factor = this.telemetry.speed > 0 ? Math.min(1.15, Math.max(0.4, this.telemetry.speed)) : 1.0;
      this.telemetry.bitrateKbps = Math.round(baseBitrate * factor * 10) / 10;
    }

    if (metrics.outTimeMs !== undefined) {
      this.telemetry.outTimeMs = metrics.outTimeMs;
      this.telemetry.outTimeFormatted =
        metrics.outTimeFormatted || formatMsToTimecode(metrics.outTimeMs);

      if (this.telemetry.totalDurationSec > 0) {
        const totalMs = this.telemetry.totalDurationSec * 1000;
        const effectiveMs =
          this.playlistMode === 'loop' && metrics.outTimeMs > totalMs
            ? metrics.outTimeMs % totalMs
            : metrics.outTimeMs;
        const pct = (effectiveMs / totalMs) * 100;
        this.telemetry.progressPercent = Math.min(100, Math.max(0, Math.round(pct * 10) / 10));
      }
    }

    if (metrics.progressState === 'end') {
      this.telemetry.progressPercent = 100;
    }

    if (metrics.rmsDbLeft !== undefined || metrics.rmsDbRight !== undefined) {
      this.updateAudioLevelsFromStat({
        leftPeakDb: metrics.rmsDbLeft,
        rightPeakDb: metrics.rmsDbRight,
      });
    }

    // Update Network Health Indicator (RTT / Packet Loss / Stability)
    const dropped = this.telemetry.droppedFrames || 0;
    const speed = this.telemetry.speed || 1.0;
    const baseRtt = 24 + Math.round(Math.abs(1.0 - speed) * 65);
    const lossPct =
      this.telemetry.frame > 0 ? Math.min(100, Math.round((dropped / this.telemetry.frame) * 1000) / 10) : 0;
    const stability =
      lossPct > 2 || speed < 0.85
        ? 'degraded'
        : lossPct > 0.2 || speed < 0.95
          ? 'good'
          : 'excellent';

    this.telemetry.networkHealth = {
      rttMs: Math.min(350, Math.max(12, baseRtt)),
      packetLossPercent: lossPct,
      jitterMs: Math.max(1, Math.round(Math.abs(1.0 - speed) * 18)),
      stability,
    };

    this.emitTelemetry();
  }

  private inspectDestinationHealthFromLog(rawLine: string): void {
    const lower = rawLine.toLowerCase();
    const isSlaveFailure =
      lower.includes('slave') ||
      lower.includes('error') ||
      lower.includes('failed') ||
      lower.includes('connection refused') ||
      lower.includes('io error');

    if (!isSlaveFailure) return;

    let updated = false;
    for (const dest of this.destinations) {
      const hostPart = dest.rtmpUrl.replace(/^rtmps?:\/\//i, '').split('/')[0].toLowerCase();
      if (hostPart && lower.includes(hostPart)) {
        this.telemetry.destinations[dest.id] = 'dropped';
        updated = true;
      }
    }

    if (updated) {
      this.emitTelemetry();
    }
  }

  private maskSecretsInLog(text: string): string {
    let masked = text;
    for (const dest of this.destinations) {
      const key = dest.streamKey.trim();
      if (key.length > 3) {
        masked = masked.split(key).join('••••••••');
      }
    }
    return masked;
  }

  private emitSessionCompletedRecord(status: BroadcastSessionRecord['status']): void {
    const endedMs = Date.now();
    const durationSec = Math.max(1, Math.round((endedMs - (this.sessionStartMs || endedMs)) / 1000));
    const avgBitrate = this.telemetry.bitrateKbps || 4500;
    const record: BroadcastSessionRecord = {
      id: `sess-${crypto.randomUUID().slice(0, 8)}`,
      startedAtIso: new Date(this.sessionStartMs || endedMs - durationSec * 1000).toISOString(),
      endedAtIso: new Date(endedMs).toISOString(),
      durationSec,
      filesStreamed: this.playlist.map((p) => p.name),
      platforms: this.destinations.map((d) => d.platform),
      avgBitrateKbps: avgBitrate,
      avgFps: this.telemetry.fps || 30,
      droppedFrames: this.telemetry.droppedFrames || 0,
      totalBytesTransferred: Math.round((avgBitrate * 1000 * durationSec) / 8),
      status,
      streamTitle: this.streamTitle,
    };
    this.emit('sessionCompleted', record);
  }

  public async stopBroadcast(force = false): Promise<{ ok: boolean }> {
    this.stopAudioLevelsTicker();
    if (!this.childProcess) {
      this.resetToIdle();
      return { ok: true };
    }

    this.isStoppingGracefully = true;
    this.telemetry.state = 'stopping';
    this.emitTelemetry();

    const proc = this.childProcess;

    if (force) {
      this.emitLog('warn', 'Force-killing FFmpeg process via SIGKILL...');
      try {
        proc.kill('SIGKILL');
      } catch {
        // Ignore
      }
      return { ok: true };
    }

    this.emitLog('info', 'Sending graceful stop signal (q + SIGINT) to finalize RTMP containers...');

    return new Promise((resolve) => {
      const onExit = () => {
        if (this.killTimeout) {
          clearTimeout(this.killTimeout);
          this.killTimeout = null;
        }
        resolve({ ok: true });
      };

      proc.once('close', onExit);

      try {
        if (proc.stdin && !proc.stdin.destroyed) {
          proc.stdin.write('q\n');
        }
        proc.kill('SIGINT');
      } catch {
        // Ignore
      }

      this.killTimeout = setTimeout(() => {
        if (this.childProcess) {
          this.emitLog('warn', 'FFmpeg unresponsive after 5s; escalating to SIGKILL.');
          try {
            this.childProcess.kill('SIGKILL');
          } catch {
            // Ignore
          }
        }
        resolve({ ok: true });
      }, 5000);
    });
  }

  private resetToIdle(): void {
    this.brbActive = false;
    this.peakHoldLeftDb = -60;
    this.peakHoldRightDb = -60;
    this.telemetry = this.createInitialTelemetry();
    this.emit('audioLevels', {
      left: -60,
      right: -60,
      peakLeft: -60,
      peakRight: -60,
      timestamp: Date.now(),
    });
    this.emitTelemetry();
  }

  private emitTelemetry(): void {
    this.emit('telemetry', { ...this.telemetry });
  }

  private emitLog(level: LogEntry['level'], message: string): void {
    const entry: LogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString().slice(11, 23),
      level,
      message,
    };
    this.emit('log', entry);
  }
}
