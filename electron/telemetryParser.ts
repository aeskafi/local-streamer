import fs from 'fs';
import os from 'os';
import path from 'path';
import { GlobalEngineSettings, SceneElement, SceneLayoutProfile, StreamDestination } from './types';
import { LIVE_CHAT_OVERLAY_FILE } from './chatAggregator';

export interface ParsedProgressMetrics {
  frame?: number;
  fps?: number;
  bitrateKbps?: number;
  outTimeMs?: number;
  outTimeFormatted?: string;
  droppedFrames?: number;
  speed?: number;
  progressState?: 'continue' | 'end';
  rmsDbLeft?: number;
  rmsDbRight?: number;
}

export interface ParsedAudioStats {
  leftPeakDb?: number;
  rightPeakDb?: number;
  overallPeakDb?: number;
}

/**
 * Clamps raw dB values (including -inf or NaN) into [-60, 0] dBFS range
 */
export function clampDbLevel(raw: string | number): number {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === '-inf' || clean === 'inf' || clean === 'nan') return -60;
    const parsed = parseFloat(clean);
    if (Number.isNaN(parsed)) return -60;
    return Math.max(-60, Math.min(0, Math.round(parsed * 10) / 10));
  }
  if (Number.isNaN(raw) || !Number.isFinite(raw)) return -60;
  return Math.max(-60, Math.min(0, Math.round(raw * 10) / 10));
}

/**
 * Parses FFmpeg `astats` / `ametadata` lines from stderr or stdout:
 * - `lavfi.astats.1.Peak_level=-14.21`
 * - `lavfi.astats.2.Peak_level=-15.04`
 * - `lavfi.astats.Overall.Peak_level=-14.21`
 * - `RMS level dB: -16.4`
 */
export function parseAudioStatsLine(line: string): ParsedAudioStats | null {
  const ch1Match = line.match(/lavfi\.astats\.1\.(?:Peak_level|RMS_level)\s*=\s*(-?[\d.]+|-inf)/i);
  if (ch1Match) {
    return { leftPeakDb: clampDbLevel(ch1Match[1]) };
  }

  const ch2Match = line.match(/lavfi\.astats\.2\.(?:Peak_level|RMS_level)\s*=\s*(-?[\d.]+|-inf)/i);
  if (ch2Match) {
    return { rightPeakDb: clampDbLevel(ch2Match[1]) };
  }

  const overallMatch = line.match(
    /lavfi\.astats\.Overall\.(?:Peak_level|RMS_level)\s*=\s*(-?[\d.]+|-inf)/i
  );
  if (overallMatch) {
    return { overallPeakDb: clampDbLevel(overallMatch[1]) };
  }

  const classicPeakMatch = line.match(/(?:Peak|RMS) level dB:\s*(-?[\d.]+|-inf)/i);
  if (classicPeakMatch) {
    const db = clampDbLevel(classicPeakMatch[1]);
    return { leftPeakDb: db, rightPeakDb: Math.max(-60, Math.min(0, db - 0.6)), overallPeakDb: db };
  }

  return null;
}

/**
 * Converts HH:MM:SS.xx string into milliseconds
 */
export function parseTimecodeToMs(timecode: string): number {
  const clean = timecode.trim();
  const match = clean.match(/^(\d+):(\d{2}):(\d{2})(?:\.(\d+))?$/);
  if (!match) return 0;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const seconds = parseInt(match[3], 10);
  const frac = match[4] ? parseFloat(`0.${match[4]}`) : 0;
  return Math.round((hours * 3600 + minutes * 60 + seconds + frac) * 1000);
}

/**
 * Formats milliseconds into HH:MM:SS.cc
 */
export function formatMsToTimecode(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.floor(safeMs / 1000);
  const centis = Math.floor((safeMs % 1000) / 10);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return (
    [
      String(hours).padStart(2, '0'),
      String(minutes).padStart(2, '0'),
      String(seconds).padStart(2, '0'),
    ].join(':') +
    '.' +
    String(centis).padStart(2, '0')
  );
}

/**
 * Parses FFmpeg `-progress pipe:1` key=value chunk lines.
 */
export function parseProgressBlock(chunk: string): ParsedProgressMetrics {
  const lines = chunk.split(/\r?\n/);
  const result: ParsedProgressMetrics = {};

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || !line.includes('=')) continue;

    const audioStat = parseAudioStatsLine(line);
    if (audioStat) {
      if (audioStat.leftPeakDb !== undefined) result.rmsDbLeft = audioStat.leftPeakDb;
      if (audioStat.rightPeakDb !== undefined) result.rmsDbRight = audioStat.rightPeakDb;
      if (audioStat.overallPeakDb !== undefined) {
        if (result.rmsDbLeft === undefined) result.rmsDbLeft = audioStat.overallPeakDb;
        if (result.rmsDbRight === undefined) {
          result.rmsDbRight = Math.max(-60, Math.min(0, audioStat.overallPeakDb - 0.5));
        }
      }
      continue;
    }

    const [key, rawVal] = line.split('=', 2).map((s) => s.trim());
    if (!rawVal || rawVal === 'N/A') continue;

    switch (key) {
      case 'frame': {
        const val = parseInt(rawVal, 10);
        if (!Number.isNaN(val)) result.frame = val;
        break;
      }
      case 'fps': {
        const val = parseFloat(rawVal);
        if (!Number.isNaN(val)) result.fps = val;
        break;
      }
      case 'bitrate': {
        const match = rawVal.match(/([\d.]+)\s*kbits\/s/i);
        if (match) {
          result.bitrateKbps = parseFloat(match[1]);
        }
        break;
      }
      case 'out_time_ms':
      case 'out_time_us': {
        const rawNum = parseInt(rawVal, 10);
        if (!Number.isNaN(rawNum) && result.outTimeMs === undefined) {
          result.outTimeMs = Math.max(0, Math.round(rawNum / 1000));
          result.outTimeFormatted = formatMsToTimecode(result.outTimeMs);
        }
        break;
      }
      case 'out_time': {
        const ms = parseTimecodeToMs(rawVal);
        if (ms >= 0) {
          result.outTimeMs = ms;
          result.outTimeFormatted = formatMsToTimecode(ms);
        }
        break;
      }
      case 'drop_frames': {
        const val = parseInt(rawVal, 10);
        if (!Number.isNaN(val)) result.droppedFrames = val;
        break;
      }
      case 'speed': {
        const cleanSpeed = rawVal.replace(/x$/i, '').trim();
        const val = parseFloat(cleanSpeed);
        if (!Number.isNaN(val)) result.speed = val;
        break;
      }
      case 'progress': {
        if (rawVal === 'continue' || rawVal === 'end') {
          result.progressState = rawVal;
        }
        break;
      }
    }
  }

  return result;
}

/**
 * Parses classic FFmpeg stderr status line
 */
export function parseStderrLine(line: string): ParsedProgressMetrics | null {
  const audioStat = parseAudioStatsLine(line);
  if (audioStat) {
    const l = audioStat.leftPeakDb ?? audioStat.overallPeakDb;
    const r =
      audioStat.rightPeakDb ??
      (audioStat.overallPeakDb !== undefined
        ? Math.max(-60, Math.min(0, audioStat.overallPeakDb - 0.5))
        : undefined);
    return { rmsDbLeft: l, rmsDbRight: r };
  }

  if (!line.includes('time=') && !line.includes('fps=') && !line.includes('bitrate=')) {
    return null;
  }

  const metrics: ParsedProgressMetrics = {};

  const frameMatch = line.match(/frame=\s*(\d+)/);
  if (frameMatch) metrics.frame = parseInt(frameMatch[1], 10);

  const fpsMatch = line.match(/fps=\s*([\d.]+)/);
  if (fpsMatch) metrics.fps = parseFloat(fpsMatch[1]);

  const timeMatch = line.match(/time=\s*(\d+:\d{2}:\d{2}(?:\.\d+)?)/);
  if (timeMatch) {
    const ms = parseTimecodeToMs(timeMatch[1]);
    metrics.outTimeMs = ms;
    metrics.outTimeFormatted = formatMsToTimecode(ms);
  }

  const bitrateMatch = line.match(/bitrate=\s*([\d.]+)\s*kbits\/s/i);
  if (bitrateMatch) metrics.bitrateKbps = parseFloat(bitrateMatch[1]);

  const dropMatch = line.match(/drop=\s*(\d+)/);
  if (dropMatch) metrics.droppedFrames = parseInt(dropMatch[1], 10);

  const speedMatch = line.match(/speed=\s*([\d.]+)x/i);
  if (speedMatch) metrics.speed = parseFloat(speedMatch[1]);

  return Object.keys(metrics).length > 0 ? metrics : null;
}

/**
 * Normalizes RTMP endpoint URL + Stream Key
 */
export function normalizeDestinationTarget(dest: StreamDestination): string {
  const cleanUrl = dest.rtmpUrl.trim().replace(/\/+$/, '');
  const cleanKey = dest.streamKey.trim().replace(/^\/+/, '');
  return cleanKey ? `${cleanUrl}/${cleanKey}` : cleanUrl;
}

/**
 * Builds the resilient multi-stream `-f tee` target string
 * Format: "[f=flv:flvflags=no_duration_filesize:onfail=ignore]<dest1>|..."
 */
export function buildTeeMuxerArgument(destinations: StreamDestination[], maskKeys = false): string {
  const active = destinations.filter((d) => d.enabled && d.rtmpUrl.trim().length > 0);
  return active
    .map((dest) => {
      const cleanUrl = dest.rtmpUrl.trim().replace(/\/+$/, '');
      const cleanKey = dest.streamKey.trim().replace(/^\/+/, '');
      const keyDisplay =
        maskKeys && cleanKey.length > 6
          ? `${cleanKey.slice(0, 3)}••••${cleanKey.slice(-3)}`
          : maskKeys && cleanKey.length > 0
            ? '••••••'
            : cleanKey;
      const targetUrl = keyDisplay ? `${cleanUrl}/${keyDisplay}` : cleanUrl;
      return `[f=flv:flvflags=no_duration_filesize:onfail=ignore]${targetUrl}`;
    })
    .join('|');
}

/**
 * Parses `ffmpeg -encoders` stdout into a list of available encoder names
 */
export function parseAvailableEncodersOutput(stdout: string): string[] {
  const encoders = new Set<string>();
  const lines = stdout.split(/\r?\n/);
  for (const raw of lines) {
    // Typical line: " V....D libx264              libx264 H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10 (codec h264)"
    const match = raw.match(/^\s*[VAS][.F][.S][.X][.B][.D]\s+([a-zA-Z0-9_-]+)\s+/);
    if (match && match[1]) {
      encoders.add(match[1]);
    }
  }
  return Array.from(encoders);
}

/**
 * Resolves the requested hardware encoder and gracefully falls back to `libx264`
 * if the selected hardware encoder (`h264_vaapi`, `h264_nvenc`, etc.) is not supported.
 */
export function resolveVideoEncoder(
  hwAccel?: GlobalEngineSettings['hardwareAccel'],
  availableEncoders?: string[]
): { encoder: string; requestedEncoder: string; fellBack: boolean } {
  let requestedEncoder = 'libx264';
  switch (hwAccel) {
    case 'nvenc':
      requestedEncoder = 'h264_nvenc';
      break;
    case 'vaapi':
      requestedEncoder = 'h264_vaapi';
      break;
    case 'qsv':
      requestedEncoder = 'h264_qsv';
      break;
    case 'videotoolbox':
      requestedEncoder = 'h264_videotoolbox';
      break;
    default:
      requestedEncoder = 'libx264';
      break;
  }

  if (
    requestedEncoder !== 'libx264' &&
    Array.isArray(availableEncoders) &&
    availableEncoders.length > 0 &&
    !availableEncoders.includes(requestedEncoder)
  ) {
    return {
      encoder: 'libx264',
      requestedEncoder,
      fellBack: true,
    };
  }

  return {
    encoder: requestedEncoder,
    requestedEncoder,
    fellBack: false,
  };
}

export const PREVIEW_PIPE_VF = 'fps=2,scale=320:180:force_original_aspect_ratio=decrease';
export const ASTATS_METADATA_FILTER =
  'astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.Peak_level:file=-';

export interface PlatformBitratePolicy {
  effectiveVideoBitrateKbps: number;
  maxSafeVideoBitrateKbps: number;
  limitingPlatform: 'instagram' | 'twitch' | 'steam' | 'kick' | 'youtube' | 'custom';
  requiresTranscodeForCap: boolean;
  requiresVertical9x16: boolean;
  audioSampleRateHz: 44100 | 48000;
  forceLoopForSteam: boolean;
  advisoryMessage?: string;
}

/**
 * Escapes text or file paths for safe inclusion inside an FFmpeg `drawtext` filter expression.
 */
export function escapeFfmpegFilterValue(raw: string): string {
  return (raw || '')
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, '')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * Normalizes a CSS hex color (`#3EA6FF`) into FFmpeg `0xRRGGBB` syntax.
 */
function normalizeFfmpegColor(raw?: string, fallback = '0x0f172a'): string {
  const clean = (raw || '').trim();
  const hexMatch = clean.match(/^#?([0-9a-fA-F]{6})$/);
  if (hexMatch) {
    return `0x${hexMatch[1]}`;
  }
  return fallback;
}

/**
 * Atomically writes the text content for a Banner scene element to `/tmp/localstreamer-banner-<id>.txt`
 * so `drawtext=textfile=...:reload=1` updates on the live stream in real-time without restarting FFmpeg.
 */
export function writeBannerOverlayFile(element: SceneElement): string {
  const safeId = (element.id || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filePath = path.join(os.tmpdir(), `localstreamer-banner-${safeId}.txt`);
  try {
    const cleanText =
      (element.textContent || '')
        .replace(/[^\x20-\x7E]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || 'LIVE STREAM';
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, `${cleanText}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Non-fatal in read-only environments
  }
  return filePath;
}

/**
 * Syncs all banner text files on disk for a SceneLayoutProfile.
 */
export function syncSceneLayoutTextFiles(profile?: SceneLayoutProfile): void {
  ensureLiveChatOverlayFileExists(LIVE_CHAT_OVERLAY_FILE);
  if (!profile || !Array.isArray(profile.elements)) return;
  for (const el of profile.elements) {
    if (el.type === 'banner') {
      writeBannerOverlayFile(el);
    }
  }
}
export function ensureLiveChatOverlayFileExists(filePath = LIVE_CHAT_OVERLAY_FILE): void {
  try {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(
        filePath,
        'LIVE MULTI-PLATFORM CHAT\nWaiting for live viewer messages...\n',
        'utf8'
      );
    }
  } catch {
    // Non-fatal in read-only environments
  }
}

/**
 * Builds the FFmpeg `-vf` filter chain for a 9:16 Vertical (1080x1920) or 16:9 Horizontal (1920x1080) canvas,
 * including custom Video layer scaling/positioning, Background Fill (blurred motion or studio accent color),
 * real-time Live Chat Overlay (`drawtext=textfile=...:reload=1`), and Banner burn-in
 * at the exact coordinates configured in the Layout Designer.
 *
 * When `options.includeTextOverlays` is `false`, omits `drawtext` filters for minimal FFmpeg builds
 * compiled without `libfreetype` while preserving all video scaling, backdrop blur, and `drawbox` overlays.
 */
export function buildSceneLayoutVideoFilter(
  profile?: SceneLayoutProfile,
  chatOverlayFilePath = LIVE_CHAT_OVERLAY_FILE,
  options?: { includeTextOverlays?: boolean }
): string | null {
  if (!profile) return null;

  const isVertical = profile.aspectRatio === '9:16';
  const shouldBurnElements = Boolean(profile.burnOverlaysIntoStream ?? true);
  if (!isVertical && !shouldBurnElements) {
    return null;
  }

  const includeText = options?.includeTextOverlays ?? true;
  const w = Math.max(320, Math.round((profile.canvasWidth || (isVertical ? 1080 : 1920)) / 2) * 2);
  const h = Math.max(320, Math.round((profile.canvasHeight || (isVertical ? 1920 : 1080)) / 2) * 2);

  const elements = Array.isArray(profile.elements) ? profile.elements : [];
  const bgEl = elements.find((el) => el.type === 'background-fill' && el.visible);
  const videoEl = elements.find((el) => el.type === 'video' && el.visible);

  const bgHex = normalizeFfmpegColor(bgEl?.accentColor, isVertical ? '0x1e1b4b' : '0x0f172a');
  const useBlurredBackdrop = Boolean(
    profile.blurredBackgroundFill || (bgEl && (bgEl.blurStrengthPx ?? 0) > 0 && isVertical)
  );

  const hasCustomVideoPlacement = Boolean(
    videoEl &&
      (Math.abs(videoEl.x) > 0.5 ||
        Math.abs(videoEl.y) > 0.5 ||
        Math.abs(videoEl.width - 100) > 0.5 ||
        Math.abs(videoEl.height - 100) > 0.5)
  );

  const stages: string[] = [];

  if (videoEl && hasCustomVideoPlacement) {
    const padPx = Math.max(0, Math.round(videoEl.paddingPx || 0));
    const vidX = Math.max(0, Math.round((videoEl.x / 100) * w) + padPx);
    const vidY = Math.max(0, Math.round((videoEl.y / 100) * h) + padPx);
    const rawVidW = Math.max(128, Math.round((videoEl.width / 100) * w) - padPx * 2);
    const rawVidH = Math.max(128, Math.round((videoEl.height / 100) * h) - padPx * 2);
    const vidW = Math.round(rawVidW / 2) * 2;
    const vidH = Math.round(rawVidH / 2) * 2;
    const isCoverCrop = videoEl.cropMode === 'cover' || videoEl.cropMode === 'center-crop';
    const fgScaleChain = isCoverCrop
      ? `scale=${vidW}:${vidH}:force_original_aspect_ratio=increase,crop=${vidW}:${vidH}`
      : `scale=${vidW}:${vidH}:force_original_aspect_ratio=decrease,pad=${vidW}:${vidH}:(ow-iw)/2:(oh-ih)/2:${bgHex}`;

    if (useBlurredBackdrop || Boolean(bgEl && (bgEl.blurStrengthPx ?? 0) > 0)) {
      stages.push(
        `split=2[bg][fg];[bg]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=20:5,drawbox=x=0:y=0:w=${w}:h=${h}:color=${bgHex}@0.38:t=fill[bgblur];[fg]${fgScaleChain}[fgscale];[bgblur][fgscale]overlay=${vidX}:${vidY}`
      );
    } else {
      stages.push(
        `split=2[bg][fg];[bg]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},drawbox=x=0:y=0:w=${w}:h=${h}:color=${bgHex}@0.96:t=fill[bgfill];[fg]${fgScaleChain}[fgscale];[bgfill][fgscale]overlay=${vidX}:${vidY}`
      );
    }
  } else if (isVertical) {
    if (useBlurredBackdrop) {
      stages.push(
        `split=2[bg][fg];[bg]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=20:10[bgblur];[fg]scale=${w}:${h}:force_original_aspect_ratio=decrease[fgscale];[bgblur][fgscale]overlay=(W-w)/2:(H-h)/2`
      );
    } else {
      stages.push(
        `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:${bgHex}`
      );
    }
  } else if (shouldBurnElements) {
    stages.push(
      `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:${bgHex}`
    );
  }

  // Burn live-reloading Chat Overlay and Banner elements into the outgoing video stream when enabled
  if (shouldBurnElements && elements.length > 0) {
    stages.push(
      ...buildSceneOverlayStages(profile, w, h, {
        includeTextOverlays: includeText,
        chatOverlayFilePath,
      })
    );
  }

  if (stages.length === 0) return null;
  stages.push('format=yuv420p');
  return stages.join(',');
}

/**
 * Builds the `drawbox` / `drawtext` overlay stages (Chat Overlay + Banners) for a scene layout
 * on a `w`×`h` canvas. Text is read from files with `reload=1` so edits appear live without restarting FFmpeg.
 */
export function buildSceneOverlayStages(
  profile: SceneLayoutProfile | undefined,
  w: number,
  h: number,
  options?: { includeTextOverlays?: boolean; chatOverlayFilePath?: string }
): string[] {
  const stages: string[] = [];
  if (!profile || !Array.isArray(profile.elements)) return stages;
  const isVertical = h > w;
  const includeText = options?.includeTextOverlays ?? true;
  const chatOverlayFilePath = options?.chatOverlayFilePath ?? LIVE_CHAT_OVERLAY_FILE;

  const sorted = [...profile.elements]
    .filter((el) => el.visible && (el.type === 'chat-overlay' || el.type === 'banner'))
    .sort((a, b) => a.zIndex - b.zIndex);

  for (const el of sorted) {
    const boxX = Math.max(0, Math.round((el.x / 100) * w));
    const boxY = Math.max(0, Math.round((el.y / 100) * h));
    const boxW = Math.max(64, Math.round((el.width / 100) * w));
    const boxH = Math.max(36, Math.round((el.height / 100) * h));
    const pad = Math.max(10, el.paddingPx ?? 12);
    const alpha = Math.max(0.25, Math.min(0.95, Number((el.opacity ?? 0.9) * 0.82)));
    const accentHex = normalizeFfmpegColor(
      el.accentColor,
      el.type === 'chat-overlay' ? '0x3EA6FF' : '0xFF0000'
    );

    if (el.type === 'chat-overlay') {
      stages.push(
        `drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=${boxH}:color=0x0a0e17@${alpha.toFixed(2)}:t=fill`,
        `drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=4:color=${accentHex}@0.95:t=fill`
      );
      if (includeText && chatOverlayFilePath) {
        ensureLiveChatOverlayFileExists(chatOverlayFilePath);
        const safeFile = escapeFfmpegFilterValue(chatOverlayFilePath);
        const fontSize = isVertical ? 22 : 20;
        stages.push(
          `drawtext=textfile='${safeFile}':reload=1:x=${boxX + pad}:y=${boxY + pad}:fontsize=${fontSize}:fontcolor=white:line_spacing=8:shadowcolor=black@0.85:shadowx=1:shadowy=1`
        );
      }
    } else if (el.type === 'banner') {
      stages.push(
        `drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=${boxH}:color=0x0a0e17@${alpha.toFixed(2)}:t=fill`,
        `drawbox=x=${boxX}:y=${boxY}:w=6:h=${boxH}:color=${accentHex}@0.98:t=fill`
      );
      if (includeText && el.textContent?.trim()) {
        const bannerFilePath = writeBannerOverlayFile(el);
        const safeBannerFile = escapeFfmpegFilterValue(bannerFilePath);
        const fontSize = isVertical ? 24 : 22;
        stages.push(
          `drawtext=textfile='${safeBannerFile}':reload=1:x=${boxX + pad + 6}:y=${boxY + Math.max(6, Math.round((boxH - fontSize) / 2))}:fontsize=${fontSize}:fontcolor=white:shadowcolor=black@0.85:shadowx=1:shadowy=1`
        );
      }
    }
  }
  return stages;
}

/**
 * Computes the safe video bitrate ceiling across all enabled RTMP/RTMPS destinations:
 * - Instagram Live (RTMPS 9:16 1080x1920): 4000 kbps CBR ceiling, 44.1 kHz AAC, 2s keyframe (-g fps*2)
 * - Twitch: 6000 kbps official recommended CBR ceiling (8000 kbps hard ceiling before Error 2000)
 * - Steam Store Broadcast (RTMP 16:9 1080p): 7000 kbps CBR recommended, continuous loop support
 * - Kick (AWS IVS RTMPS): 8000 kbps hard CBR ceiling
 * - YouTube Live: up to 51000 kbps (8000-12000 kbps recommended for 1080p60, 18000+ for 1440p60/4K)
 */
export function resolvePlatformBitratePolicy(
  destinations: StreamDestination[],
  requestedBitrateKbps = 6000,
  sourceVideoBitrateKbps = 0,
  enforcePlatformCap = true
): PlatformBitratePolicy {
  const enabled = destinations.filter((d) => d.enabled && d.rtmpUrl.trim().length > 0);
  const hasInstagram = enabled.some(
    (d) => d.platform === 'instagram' || /instagram\.com/i.test(d.rtmpUrl)
  );
  const hasTwitch = enabled.some(
    (d) => d.platform === 'twitch' || /twitch\.tv/i.test(d.rtmpUrl)
  );
  const hasSteam = enabled.some(
    (d) => d.platform === 'steam' || /steamcontent\.com|steampowered\.com/i.test(d.rtmpUrl)
  );
  const hasKick = enabled.some(
    (d) => d.platform === 'kick' || /live-video\.net|kick\.com/i.test(d.rtmpUrl)
  );
  const hasYouTube = enabled.some(
    (d) => d.platform === 'youtube' || /youtube\.com/i.test(d.rtmpUrl)
  );

  let maxSafeVideoBitrateKbps = 51000;
  let limitingPlatform: PlatformBitratePolicy['limitingPlatform'] = hasYouTube
    ? 'youtube'
    : 'custom';

  if (hasInstagram) {
    maxSafeVideoBitrateKbps = 4500;
    limitingPlatform = 'instagram';
  } else if (hasTwitch) {
    maxSafeVideoBitrateKbps = 6000;
    limitingPlatform = 'twitch';
  } else if (hasSteam) {
    maxSafeVideoBitrateKbps = 7000;
    limitingPlatform = 'steam';
  } else if (hasKick) {
    maxSafeVideoBitrateKbps = 8000;
    limitingPlatform = 'kick';
  }

  const effectiveVideoBitrateKbps = enforcePlatformCap
    ? Math.min(requestedBitrateKbps, maxSafeVideoBitrateKbps)
    : requestedBitrateKbps;

  const hardIngestCeilingKbps = hasInstagram
    ? 4800
    : hasTwitch || hasKick || hasSteam
      ? 8200
      : 51000;
  const requiresTranscodeForCap =
    (enforcePlatformCap &&
      (hasInstagram || hasTwitch || hasKick || hasSteam) &&
      sourceVideoBitrateKbps > hardIngestCeilingKbps) ||
    hasInstagram;

  const audioSampleRateHz: 44100 | 48000 = hasInstagram ? 44100 : 48000;

  let advisoryMessage: string | undefined;
  if (hasInstagram) {
    advisoryMessage = `Instagram Live (9:16 1080×1920 RTMPS) active: formatting 9:16 vertical canvas at ${effectiveVideoBitrateKbps} kbps CBR with 44.1 kHz AAC and 2s keyframe cadence.`;
  } else if (requiresTranscodeForCap) {
    advisoryMessage = `Source video is ${sourceVideoBitrateKbps} kbps, which exceeds ${limitingPlatform.toUpperCase()}'s ${maxSafeVideoBitrateKbps} kbps CBR ingest limit. Automatically transcoding at ${effectiveVideoBitrateKbps} kbps CBR so ${limitingPlatform.toUpperCase()} does not reject the stream.`;
  } else if (enforcePlatformCap && requestedBitrateKbps > maxSafeVideoBitrateKbps) {
    advisoryMessage = `Capped target video bitrate from ${requestedBitrateKbps} kbps to ${effectiveVideoBitrateKbps} kbps to comply with ${limitingPlatform.toUpperCase()} ingest limits.`;
  }

  return {
    effectiveVideoBitrateKbps,
    maxSafeVideoBitrateKbps,
    limitingPlatform,
    requiresTranscodeForCap,
    requiresVertical9x16: hasInstagram,
    audioSampleRateHz,
    forceLoopForSteam: hasSteam,
    advisoryMessage,
  };
}

/**
 * Builds the complete FFmpeg CLI arguments array and readable string representation
 */
export function buildFfmpegMultiStreamCommand(
  filePath: string,
  destinations: StreamDestination[],
  options?: {
    includeProgressPipe?: boolean;
    maskKeys?: boolean;
    audioStreamIndex?: number;
    streamLoop?: boolean;
    bufferGuard?: boolean;
    forceTranscode?: boolean;
    sourceBitrateKbps?: number;
    fps?: number;
    preRollSec?: number;
    postRollSec?: number;
    settings?: GlobalEngineSettings;
    enablePreviewPipe?: boolean;
    enableAudioStats?: boolean;
    availableEncoders?: string[];
    seekOffsetSec?: number;
    layoutProfile?: SceneLayoutProfile;
    supportsDrawtext?: boolean;
  }
): {
  args: string[];
  displayCommand: string;
  resolvedEncoder?: string;
  requestedEncoder?: string;
  fellBackToSoftware?: boolean;
  bitratePolicy?: PlatformBitratePolicy;
} {
  const realTeeArg = buildTeeMuxerArgument(destinations, false);
  const displayTeeArg = buildTeeMuxerArgument(destinations, options?.maskKeys ?? false);
  const audioIdx = options?.audioStreamIndex ?? 0;
  const loopArgs = options?.streamLoop ? ['-stream_loop', '-1'] : [];
  const loopDisplay = options?.streamLoop ? '-stream_loop -1 ' : '';
  const seekSec = options?.seekOffsetSec && options.seekOffsetSec > 0 ? Math.floor(options.seekOffsetSec) : 0;
  const seekArgs = seekSec > 0 ? ['-ss', String(seekSec)] : [];
  const isRemoteInput = /^https?:\/\//i.test(filePath.trim());
  const networkInputArgs = isRemoteInput
    ? ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5']
    : [];
  const settings = options?.settings;

  const requestedBitrate = settings?.videoBitrateKbps || 6000;
  const enforceCap = settings?.enforcePlatformBitrateCap ?? false;
  const bitratePolicy = resolvePlatformBitratePolicy(
    destinations,
    requestedBitrate,
    options?.sourceBitrateKbps || 0,
    enforceCap
  );
  const videoBitrate = bitratePolicy.effectiveVideoBitrateKbps;
  const audioBitrate = settings?.audioBitrateKbps || 160;
  const x264Preset = settings?.x264Preset || 'veryfast';
  const keyintSec = settings?.keyframeIntervalSec || 2;
  const { encoder: vCodec, requestedEncoder, fellBack } = resolveVideoEncoder(
    settings?.hardwareAccel,
    options?.availableEncoders
  );

  let normFilter = '';
  if (settings?.audioNormalization === 'ebur128') {
    normFilter = 'loudnorm=I=-16:TP=-1.5:LRA=11,';
  } else if (settings?.audioNormalization === 'compressor') {
    normFilter = 'acompressor=threshold=-18dB:ratio=3:attack=20:release=250,';
  }

  const astatsSuffix = options?.enableAudioStats ? `,${ASTATS_METADATA_FILTER}` : '';
  const activeProfile =
    options?.layoutProfile ||
    (bitratePolicy.requiresVertical9x16
      ? {
          id: 'auto-instagram-9x16',
          name: 'Instagram 9:16 Vertical',
          aspectRatio: '9:16',
          canvasWidth: 1080,
          canvasHeight: 1920,
          targetFps: 30,
          blurredBackgroundFill: true,
          burnOverlaysIntoStream: true,
          snapToGrid: true,
          gridSizePercent: 2,
          assignedPlatforms: ['instagram'],
          elements: [],
        }
      : undefined);

  const layoutFilter = buildSceneLayoutVideoFilter(activeProfile, LIVE_CHAT_OVERLAY_FILE, {
    includeTextOverlays: options?.supportsDrawtext ?? true,
  });
  const previewScaleStage =
    activeProfile?.aspectRatio === '9:16'
      ? 'fps=2,scale=180:320:force_original_aspect_ratio=decrease'
      : PREVIEW_PIPE_VF;
  const composedPreviewVf = layoutFilter
    ? `${layoutFilter},${previewScaleStage}`
    : previewScaleStage;

  const shouldTranscodeForCap = Boolean(
    options?.forceTranscode || bitratePolicy.requiresTranscodeForCap || layoutFilter
  );
  const audioSampleRate = String(bitratePolicy.audioSampleRateHz || 48000);

  if (options?.bufferGuard && !options?.streamLoop) {
    const preSec = options.preRollSec ?? 3;
    const postSec = options.postRollSec ?? 3;
    const delayMs = preSec * 1000;
    const targetFps = Math.max(15, Math.min(60, Math.round(options.fps || 30)));
    const gop = targetFps * keyintSec;
    const baseLayoutStages = layoutFilter
      ? layoutFilter.replace(/,format=yuv420p$/, '')
      : '';
    const vf = baseLayoutStages
      ? `${baseLayoutStages},tpad=start_duration=${preSec}:start_mode=clone:stop_duration=${postSec}:stop_mode=clone,format=yuv420p,realtime`
      : `tpad=start_duration=${preSec}:start_mode=clone:stop_duration=${postSec}:stop_mode=clone,format=yuv420p,realtime`;
    const afDisplay = `${normFilter}adelay=${delayMs}:all=1,apad=pad_dur=${postSec},aresample=async=1,arealtime`;
    const afExec = `${afDisplay}${astatsSuffix}`;

    const encoderArgs: string[] =
      vCodec === 'libx264'
        ? ['-c:v', 'libx264', '-preset', x264Preset, '-tune', 'zerolatency']
        : ['-c:v', vCodec];

    const args: string[] = [
      '-hide_banner',
      ...networkInputArgs,
      ...seekArgs,
      '-i',
      filePath,
      '-map',
      '0:v:0',
      '-map',
      `0:a:${audioIdx}?`,
      '-vf',
      vf,
      '-af',
      afExec,
      '-shortest',
      ...encoderArgs,
      '-b:v',
      `${videoBitrate}k`,
      '-maxrate',
      `${videoBitrate}k`,
      '-bufsize',
      `${videoBitrate * 2}k`,
      '-g',
      String(gop),
      '-keyint_min',
      String(gop),
      '-c:a',
      'aac',
      '-b:a',
      `${audioBitrate}k`,
      '-ar',
      audioSampleRate,
      '-flags',
      '+global_header',
    ];

    if (settings?.customFfmpegFlags?.trim()) {
      const extraFlags = settings.customFfmpegFlags.trim().split(/\s+/);
      args.push(...extraFlags);
    }

    if (options?.includeProgressPipe) {
      args.push('-progress', 'pipe:1');
    }

    args.push('-f', 'tee', realTeeArg);

    if (options?.enablePreviewPipe) {
      // Prepend matching tpad pre-roll so Output #1 (pipe:3) emits frames at t=0.0s instead of stalling Output #0 for 3.5s
      const previewVf = baseLayoutStages
        ? `${baseLayoutStages},tpad=start_duration=${preSec}:start_mode=clone,${previewScaleStage}`
        : `tpad=start_duration=${preSec}:start_mode=clone,${PREVIEW_PIPE_VF}`;
      args.push(
        '-map',
        '0:v:0',
        '-vf',
        previewVf,
        '-q:v',
        '8',
        '-an',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        'pipe:3'
      );
    }

    const displayCommand = `ffmpeg -i "${filePath}" -map 0:v:0 -map 0:a:${audioIdx}? -vf "${vf}" -af "${afDisplay}" -shortest ${encoderArgs.join(' ')} -b:v ${videoBitrate}k -maxrate ${videoBitrate}k -bufsize ${videoBitrate * 2}k -g ${gop} -c:a aac -b:a ${audioBitrate}k -ar ${audioSampleRate} -flags +global_header -f tee "${displayTeeArg}"`;

    return {
      args,
      displayCommand,
      resolvedEncoder: vCodec,
      requestedEncoder,
      fellBackToSoftware: fellBack,
      bitratePolicy,
    };
  }

  // Real-Time CBR Transcode Mode (when source bitrate exceeds Twitch/Kick CBR ceiling or custom Scene Layout is active)
  if (shouldTranscodeForCap) {
    const targetFps = Math.max(15, Math.min(60, Math.round(options?.fps || 30)));
    const gop = targetFps * keyintSec;
    const afDirectDisplay = `${normFilter}aresample=async=1`;
    const afDirectExec = `${afDirectDisplay}${astatsSuffix}`;
    const encoderArgs: string[] =
      vCodec === 'libx264'
        ? ['-c:v', 'libx264', '-preset', x264Preset, '-tune', 'zerolatency']
        : ['-c:v', vCodec];
    const vfArgs = layoutFilter ? ['-vf', layoutFilter] : [];
    const vfDisplay = layoutFilter ? `-vf "${layoutFilter}" ` : '';

    const args: string[] = [
      '-hide_banner',
      '-re',
      ...networkInputArgs,
      ...loopArgs,
      ...seekArgs,
      '-i',
      filePath,
      '-map',
      '0:v:0',
      '-map',
      `0:a:${audioIdx}?`,
      ...vfArgs,
      ...encoderArgs,
      '-pix_fmt',
      'yuv420p',
      '-b:v',
      `${videoBitrate}k`,
      '-maxrate',
      `${videoBitrate}k`,
      '-bufsize',
      `${videoBitrate * 2}k`,
      '-g',
      String(gop),
      '-keyint_min',
      String(gop),
      '-c:a',
      'aac',
      '-b:a',
      `${audioBitrate}k`,
      '-ar',
      audioSampleRate,
      '-af',
      afDirectExec,
      '-flags',
      '+global_header',
    ];

    if (settings?.customFfmpegFlags?.trim()) {
      const extraFlags = settings.customFfmpegFlags.trim().split(/\s+/);
      args.push(...extraFlags);
    }

    if (options?.includeProgressPipe) {
      args.push('-progress', 'pipe:1');
    }

    args.push('-f', 'tee', realTeeArg);

    if (options?.enablePreviewPipe) {
      args.push(
        '-map',
        '0:v:0',
        '-vf',
        composedPreviewVf,
        '-q:v',
        '8',
        '-an',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        'pipe:3'
      );
    }

    const displayCommand = `ffmpeg -re ${loopDisplay}-i "${filePath}" -map 0:v:0 -map 0:a:${audioIdx}? ${vfDisplay}${encoderArgs.join(' ')} -b:v ${videoBitrate}k -maxrate ${videoBitrate}k -bufsize ${videoBitrate * 2}k -g ${gop} -c:a aac -b:a ${audioBitrate}k -ar ${audioSampleRate} -af ${afDirectDisplay} -flags +global_header -f tee "${displayTeeArg}"`;

    return {
      args,
      displayCommand,
      resolvedEncoder: vCodec,
      requestedEncoder,
      fellBackToSoftware: fellBack,
      bitratePolicy,
    };
  }

  // Direct Copy Mode: video remains 100% `-c:v copy` (zero video re-encoding on primary stream)
  const afDirectDisplay = `${normFilter}aresample=async=1`;
  const afDirectExec = `${afDirectDisplay}${astatsSuffix}`;
  const args: string[] = [
    '-hide_banner',
    '-re',
    ...networkInputArgs,
    ...loopArgs,
    ...seekArgs,
    '-i',
    filePath,
    '-re',
    ...networkInputArgs,
    ...loopArgs,
    ...seekArgs,
    '-i',
    filePath,
    '-map',
    '0:v:0',
    '-map',
    `1:a:${audioIdx}?`,
    '-c:v',
    'copy',
    '-tag:v',
    '7',
    '-c:a',
    'aac',
    '-b:a',
    `${audioBitrate}k`,
    '-af',
    afDirectExec,
    '-flags',
    '+global_header',
  ];

  if (options?.includeProgressPipe) {
    args.push('-progress', 'pipe:1');
  }

  args.push('-f', 'tee', realTeeArg);

  if (options?.enablePreviewPipe) {
    args.push(
      '-map',
      '0:v:0',
      '-vf',
      PREVIEW_PIPE_VF,
      '-q:v',
      '8',
      '-an',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      'pipe:3'
    );
  }

  const displayCommand = `ffmpeg -re ${loopDisplay}-i "${filePath}" -re ${loopDisplay}-i "${filePath}" -map 0:v:0 -map 1:a:${audioIdx}? -c:v copy -tag:v 7 -c:a aac -b:a ${audioBitrate}k -af ${afDirectDisplay} -flags +global_header -f tee "${displayTeeArg}"`;

  return {
    args,
    displayCommand,
    resolvedEncoder: 'copy',
    requestedEncoder: 'copy',
    fellBackToSoftware: false,
    bitratePolicy,
  };
}

/**
 * Writes the BRB title/subtitle text files used by `drawtext=textfile=...:reload=1`
 * so edits made in Settings while the BRB is on-air appear live without restarting FFmpeg.
 */
export function writeBrbTextFiles(settings?: GlobalEngineSettings): {
  titleFile: string;
  subtitleFile: string;
} {
  const titleFile = path.join(os.tmpdir(), 'localstreamer-brb-title.txt');
  const subtitleFile = path.join(os.tmpdir(), 'localstreamer-brb-subtitle.txt');
  const clean = (raw: string | undefined, fallback: string) =>
    (raw || '')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || fallback;
  try {
    for (const [file, text] of [
      [titleFile, clean(settings?.brbSlateTitle, 'BE RIGHT BACK')],
      [subtitleFile, clean(settings?.brbSlateSubtitle, 'STREAM INTERMISSION - STAND BY')],
    ] as const) {
      fs.writeFileSync(`${file}.tmp`, `${text}\n`, 'utf8');
      fs.renameSync(`${file}.tmp`, file);
    }
  } catch {
    // Non-fatal in read-only environments
  }
  return { titleFile, subtitleFile };
}

export type BrbResolvedSource = 'slate' | 'video' | 'image' | 'layout';

/**
 * Resolves which BRB source should actually be used, falling back to the built-in text slate
 * when the configured video/image file is missing on disk.
 */
export function resolveBrbSource(settings?: GlobalEngineSettings): {
  type: BrbResolvedSource;
  filePath: string | null;
  fellBack: boolean;
} {
  const requested =
    settings?.brbSlateSourceType ||
    (settings?.brbCustomVideoPath ? 'video' : settings?.brbCustomImagePath ? 'image' : 'slate');
  const candidate =
    requested === 'video'
      ? settings?.brbCustomVideoPath
      : requested === 'image'
        ? settings?.brbCustomImagePath
        : null;

  if (requested === 'slate' || requested === ('text' as any)) {
    return { type: 'slate', filePath: null, fellBack: false };
  }
  if (requested === 'layout') {
    return { type: 'layout', filePath: null, fellBack: false };
  }
  if ((requested === 'video' || requested === 'image') && candidate && fs.existsSync(candidate)) {
    return { type: requested, filePath: candidate, fellBack: false };
  }
  return { type: 'slate', filePath: null, fellBack: candidate !== null };
}

/**
 * Builds the FFmpeg arguments for the professional BRB / Intermission pipeline.
 *
 * Sources:
 * - `slate`: Branded text card (solid background + accent bars + live-editable title/subtitle)
 * - `video`: User video looped infinitely (`-stream_loop -1`), fit to the canvas
 * - `image`: User image looped as a still video feed (`-loop 1`)
 *
 * Every source is always re-encoded to a consistent canvas (16:9 1920x1080 or 9:16 1080x1920)
 * with a guaranteed audio track (silent `anullsrc` when the source has none), and can optionally
 * keep the active Scene Layout's live chat + banners on-screen (`brbIncludeLiveOverlays`).
 */
export function buildBrbSlateFfmpegCommand(
  destinations: StreamDestination[],
  settings?: GlobalEngineSettings,
  maskKeys = false,
  enablePreviewPipe = false,
  options?: {
    layoutProfile?: SceneLayoutProfile;
    supportsDrawtext?: boolean;
    sourceHasAudio?: boolean;
    forceSlate?: boolean;
  }
): { args: string[]; displayCommand: string; sourceType: BrbResolvedSource; fellBack: boolean } {
  const realTeeArg = buildTeeMuxerArgument(destinations, false);
  const displayTeeArg = buildTeeMuxerArgument(destinations, maskKeys);

  const resolved = options?.forceSlate
    ? { type: 'slate' as const, filePath: null, fellBack: false }
    : resolveBrbSource(settings);
  const includeText = options?.supportsDrawtext ?? true;
  const profile = options?.layoutProfile;

  const isVertical = profile?.aspectRatio === '9:16';
  const w = isVertical ? 1080 : 1920;
  const h = isVertical ? 1920 : 1080;
  const fps = 30;
  const keyintSec = settings?.keyframeIntervalSec || 2;
  const gop = fps * keyintSec;

  const policy = resolvePlatformBitratePolicy(
    destinations,
    settings?.videoBitrateKbps || 6000,
    0,
    settings?.enforcePlatformBitrateCap ?? true
  );
  // A mostly-static BRB card does not need the full program bitrate
  const videoBitrate = Math.max(1500, Math.min(policy.effectiveVideoBitrateKbps, 6000));
  const audioBitrate = settings?.audioBitrateKbps || 160;
  const sampleRate = policy.audioSampleRateHz || 48000;
  const x264Preset = settings?.x264Preset || 'veryfast';

  const bgHex = normalizeFfmpegColor(settings?.brbBackgroundColor, '0x0f172a');
  const accentHex = normalizeFfmpegColor(settings?.brbAccentColor, '0x3EA6FF');

  const inputArgs: string[] = [];
  let inputDisplay = '';
  let audioMap = '1:a:0';

  if (resolved.type === 'video' && resolved.filePath) {
    inputArgs.push('-re', '-stream_loop', '-1', '-i', resolved.filePath);
    inputDisplay = `-re -stream_loop -1 -i "${resolved.filePath}"`;
    if (options?.sourceHasAudio !== false) {
      audioMap = '0:a:0?';
    }
  } else if (resolved.type === 'image' && resolved.filePath) {
    inputArgs.push('-re', '-loop', '1', '-framerate', String(fps), '-i', resolved.filePath);
    inputDisplay = `-re -loop 1 -framerate ${fps} -i "${resolved.filePath}"`;
  } else {
    inputArgs.push('-re', '-f', 'lavfi', '-i', `color=c=${bgHex}:s=${w}x${h}:r=${fps}`);
    inputDisplay = `-re -f lavfi -i "color=c=${bgHex}:s=${w}x${h}:r=${fps}"`;
  }

  // Input #1: guaranteed silent stereo audio bed (used when the BRB source has no audio track)
  inputArgs.push(
    '-f',
    'lavfi',
    '-i',
    `anullsrc=channel_layout=stereo:sample_rate=${sampleRate}`
  );
  inputDisplay += ` -f lavfi -i "anullsrc=channel_layout=stereo:sample_rate=${sampleRate}"`;

  const stages: string[] = [];
  if (resolved.type === 'slate' || resolved.type === 'layout') {
    const { titleFile, subtitleFile } = writeBrbTextFiles(settings);
    const barH = Math.round(h * 0.012);
    stages.push(
      `drawbox=x=0:y=0:w=${w}:h=${barH}:color=${accentHex}@1:t=fill`,
      `drawbox=x=0:y=${h - barH}:w=${w}:h=${barH}:color=${accentHex}@1:t=fill`,
      `drawbox=x=${Math.round(w * 0.2)}:y=${Math.round(h * 0.56)}:w=${Math.round(w * 0.6)}:h=4:color=${accentHex}@0.9:t=fill`
    );
    if (includeText) {
      const titleSize = isVertical ? 88 : 104;
      const subSize = isVertical ? 34 : 38;
      stages.push(
        `drawtext=textfile='${escapeFfmpegFilterValue(titleFile)}':reload=1:fontsize=${titleSize}:fontcolor=white:x=(w-text_w)/2:y=h*0.56-text_h-36:shadowcolor=black@0.7:shadowx=3:shadowy=3`,
        `drawtext=textfile='${escapeFfmpegFilterValue(subtitleFile)}':reload=1:fontsize=${subSize}:fontcolor=${accentHex}:x=(w-text_w)/2:y=h*0.56+36`
      );
    }
  } else {
    stages.push(
      `scale=${w}:${h}:force_original_aspect_ratio=decrease`,
      `pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:${bgHex}`,
      'setsar=1',
      `fps=${fps}`
    );
  }

  // "Layout" BRB mode or brbIncludeLiveOverlays: keep the active scene's live chat + banners visible over the BRB card
  const shouldIncludeOverlays =
    resolved.type === 'layout' ||
    Boolean(settings?.brbIncludeLiveOverlays && profile && (profile.burnOverlaysIntoStream ?? true));

  if (shouldIncludeOverlays && profile) {
    stages.push(
      ...buildSceneOverlayStages(profile, w, h, { includeTextOverlays: includeText })
    );
  }
  stages.push('format=yuv420p');

  const previewScale = isVertical
    ? 'fps=2,scale=180:320:force_original_aspect_ratio=decrease'
    : PREVIEW_PIPE_VF;
  const filterComplex = enablePreviewPipe
    ? `[0:v]${stages.join(',')},split=2[vout][vprevsrc];[vprevsrc]${previewScale}[vprev]`
    : `[0:v]${stages.join(',')}[vout]`;

  const args: string[] = [
    '-hide_banner',
    ...inputArgs,
    '-filter_complex',
    filterComplex,
    '-map',
    '[vout]',
    '-map',
    audioMap,
    '-af',
    `aresample=async=1,${ASTATS_METADATA_FILTER}`,
    '-c:v',
    'libx264',
    '-preset',
    x264Preset,
    '-tune',
    'zerolatency',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(fps),
    '-b:v',
    `${videoBitrate}k`,
    '-maxrate',
    `${videoBitrate}k`,
    '-bufsize',
    `${videoBitrate * 2}k`,
    '-g',
    String(gop),
    '-keyint_min',
    String(gop),
    '-c:a',
    'aac',
    '-b:a',
    `${audioBitrate}k`,
    '-ar',
    String(sampleRate),
    '-ac',
    '2',
    '-flags',
    '+global_header',
    '-progress',
    'pipe:1',
    '-f',
    'tee',
    realTeeArg,
  ];

  if (enablePreviewPipe) {
    args.push(
      '-map',
      '[vprev]',
      '-q:v',
      '8',
      '-an',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      'pipe:3'
    );
  }

  const displayCommand = `ffmpeg ${inputDisplay} -filter_complex "${filterComplex}" -map [vout] -map ${audioMap} -c:v libx264 -preset ${x264Preset} -tune zerolatency -b:v ${videoBitrate}k -maxrate ${videoBitrate}k -bufsize ${videoBitrate * 2}k -g ${gop} -c:a aac -b:a ${audioBitrate}k -ar ${sampleRate} -flags +global_header -f tee "${displayTeeArg}"`;

  return { args, displayCommand, sourceType: resolved.type, fellBack: resolved.fellBack };
}
