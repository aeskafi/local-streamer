import { StreamDestination } from './types';

export interface ParsedProgressMetrics {
  frame?: number;
  fps?: number;
  bitrateKbps?: number;
  outTimeMs?: number;
  outTimeFormatted?: string;
  droppedFrames?: number;
  speed?: number;
  progressState?: 'continue' | 'end';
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
  return Math.round(((hours * 3600 + minutes * 60 + seconds + frac) * 1000));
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
  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0'),
  ].join(':') + '.' + String(centis).padStart(2, '0');
}

/**
 * Parses FFmpeg `-progress pipe:1` key=value chunk lines.
 * Note: In FFmpeg `-progress`, `out_time_ms` is actually reported in microseconds in many FFmpeg builds,
 * alongside `out_time_us` and `out_time=HH:MM:SS. microseconds`. We prioritize `out_time` or normalize `out_time_ms`.
 */
export function parseProgressBlock(chunk: string): ParsedProgressMetrics {
  const lines = chunk.split(/\r?\n/);
  const result: ParsedProgressMetrics = {};

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || !line.includes('=')) continue;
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
          // FFmpeg's -progress out_time_ms is historically microseconds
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
 * Parses classic FFmpeg stderr status line:
 * e.g. "frame=  240 fps= 30.0 q=-1.0 size=    1420kB time=00:00:08.00 bitrate=1454.1kbits/s dup=0 drop=0 speed=1.00x"
 */
export function parseStderrLine(line: string): ParsedProgressMetrics | null {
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
 * Format: "[f=flv:onfail=ignore]<dest1>|[f=flv:onfail=ignore]<dest2>"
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
    fps?: number;
    preRollSec?: number;
    postRollSec?: number;
  }
): { args: string[]; displayCommand: string } {
  // Always pass real, unmasked stream keys to the actual FFmpeg process args
  const realTeeArg = buildTeeMuxerArgument(destinations, false);
  const displayTeeArg = buildTeeMuxerArgument(destinations, options?.maskKeys ?? false);
  const audioIdx = options?.audioStreamIndex ?? 0;
  const loopArgs = options?.streamLoop ? ['-stream_loop', '-1'] : [];
  const loopDisplay = options?.streamLoop ? '-stream_loop -1 ' : '';

  if (options?.bufferGuard && !options?.streamLoop) {
    const preSec = options.preRollSec ?? 3;
    const postSec = options.postRollSec ?? 3;
    const delayMs = preSec * 1000;
    const targetFps = Math.max(15, Math.min(60, Math.round(options.fps || 30)));
    const gop = targetFps * 2;
    const vf = `tpad=start_duration=${preSec}:start_mode=clone:stop_duration=${postSec}:stop_mode=clone,format=yuv420p,realtime`;
    const af = `adelay=${delayMs}:all=1,apad=pad_dur=${postSec},aresample=async=1,arealtime`;

    const args: string[] = [
      '-hide_banner',
      '-i',
      filePath,
      '-map',
      '0:v:0',
      '-map',
      `0:a:${audioIdx}?`,
      '-vf',
      vf,
      '-af',
      af,
      '-shortest',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-tune',
      'zerolatency',
      '-b:v',
      '4500k',
      '-maxrate',
      '4500k',
      '-bufsize',
      '9000k',
      '-g',
      String(gop),
      '-keyint_min',
      String(gop),
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-ar',
      '48000',
      '-flags',
      '+global_header',
    ];

    if (options?.includeProgressPipe) {
      args.push('-progress', 'pipe:1');
    }

    args.push('-f', 'tee', realTeeArg);

    const displayCommand = `ffmpeg -i "${filePath}" -map 0:v:0 -map 0:a:${audioIdx}? -vf "${vf}" -af "${af}" -shortest -c:v libx264 -preset veryfast -tune zerolatency -b:v 4500k -maxrate 4500k -bufsize 9000k -g ${gop} -c:a aac -b:a 160k -flags +global_header -f tee "${displayTeeArg}"`;

    return { args, displayCommand };
  }

  const args: string[] = [
    '-hide_banner',
    '-re',
    ...loopArgs,
    '-i',
    filePath,
    '-re',
    ...loopArgs,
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
    '160k',
    '-af',
    'aresample=async=1',
    '-flags',
    '+global_header',
  ];

  if (options?.includeProgressPipe) {
    args.push('-progress', 'pipe:1');
  }

  args.push('-f', 'tee', realTeeArg);

  const displayCommand = `ffmpeg -re ${loopDisplay}-i "${filePath}" -re ${loopDisplay}-i "${filePath}" -map 0:v:0 -map 1:a:${audioIdx}? -c:v copy -tag:v 7 -c:a aac -b:a 160k -af aresample=async=1 -flags +global_header -f tee "${displayTeeArg}"`;

  return { args, displayCommand };
}
