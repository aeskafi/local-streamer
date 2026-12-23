import { spawn, spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  InspectRemoteUrlResult,
  MediaItem,
  RemoteMediaImportProgress,
  RemotePlaylistEntry,
  RemoteUrlKind,
} from './types';

export interface YtdlpBinaryInfo {
  available: boolean;
  path: string | null;
  version: string;
}

export interface ParsedYouTubeUrl {
  isYouTube: boolean;
  kind: RemoteUrlKind;
  videoId?: string;
  playlistId?: string;
}

export function isRemoteUrl(value: string): boolean {
  return /^https?:\/\//i.test((value || '').trim());
}

export function parseYouTubeUrl(rawUrl: string): ParsedYouTubeUrl {
  const clean = (rawUrl || '').trim();
  if (!isRemoteUrl(clean)) {
    return { isYouTube: false, kind: 'direct-url' };
  }

  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return { isYouTube: false, kind: 'direct-url' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const isYtHost =
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com';

  if (!isYtHost) {
    return { isYouTube: false, kind: 'direct-url' };
  }

  let videoId: string | undefined;
  const playlistId = parsed.searchParams.get('list') || undefined;

  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    if (seg) videoId = seg;
  } else if (parsed.pathname === '/watch') {
    videoId = parsed.searchParams.get('v') || undefined;
  } else if (parsed.pathname.startsWith('/shorts/')) {
    videoId = parsed.pathname.split('/')[2] || undefined;
  } else if (parsed.pathname.startsWith('/live/')) {
    videoId = parsed.pathname.split('/')[2] || undefined;
  } else if (parsed.pathname.startsWith('/embed/')) {
    videoId = parsed.pathname.split('/')[2] || undefined;
  }

  if (playlistId && (!videoId || parsed.pathname === '/playlist')) {
    return {
      isYouTube: true,
      kind: 'youtube-playlist',
      videoId,
      playlistId,
    };
  }

  if (videoId) {
    return {
      isYouTube: true,
      kind: 'youtube-video',
      videoId,
      playlistId,
    };
  }

  if (playlistId) {
    return {
      isYouTube: true,
      kind: 'youtube-playlist',
      playlistId,
    };
  }

  return { isYouTube: true, kind: 'youtube-video' };
}

export function getManagedYtdlpPath(customBaseDir?: string): string {
  let baseDir = customBaseDir;
  if (!baseDir) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const electron = require('electron');
      if (electron?.app?.getPath) {
        baseDir = electron.app.getPath('userData');
      }
    } catch {
      // Not in Electron main process
    }
  }
  const binDir = path.join(baseDir || path.join(os.homedir(), '.local-streamer'), 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const exeName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  return path.join(binDir, exeName);
}

function getYtdlpDownloadUrl(): string {
  if (process.platform === 'win32') {
    return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';
  }
  if (process.platform === 'darwin') {
    return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos';
  }
  if (process.arch === 'arm64') {
    return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64';
  }
  return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux';
}

let pendingYtdlpInstall: Promise<YtdlpBinaryInfo & { ok: boolean; error?: string }> | null = null;

export async function ensureYtdlpInstalled(
  customBaseDir?: string
): Promise<YtdlpBinaryInfo & { ok: boolean; error?: string }> {
  const existing = resolveYtdlpBinary();
  if (existing.available && existing.path) {
    return { ok: true, ...existing };
  }

  if (pendingYtdlpInstall) {
    return pendingYtdlpInstall;
  }

  pendingYtdlpInstall = (async () => {
    const destPath = getManagedYtdlpPath(customBaseDir);
    const tmpPath = `${destPath}.tmp-${Date.now()}`;
    const downloadUrl = getYtdlpDownloadUrl();

    try {
      const resp = await fetch(downloadUrl, { redirect: 'follow' });
      if (!resp.ok || !resp.body) {
        return {
          ok: false,
          available: false,
          path: null,
          version: 'missing',
          error: `Failed to download yt-dlp (HTTP ${resp.status}).`,
        };
      }

      const fileStream = fs.createWriteStream(tmpPath);
      const reader = resp.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            fileStream.write(Buffer.from(value));
          }
        }
        await new Promise<void>((res, rej) => {
          fileStream.end(() => res());
          fileStream.on('error', rej);
        });
      } catch (err) {
        fileStream.destroy();
        throw err;
      }

      if (process.platform !== 'win32') {
        fs.chmodSync(tmpPath, 0o755);
      }
      fs.renameSync(tmpPath, destPath);

      const ver = spawnSync(destPath, ['--version'], { encoding: 'utf8', timeout: 5000 });
      if (ver.status === 0) {
        return {
          ok: true,
          available: true,
          path: destPath,
          version: (ver.stdout || '').trim() || 'installed',
        };
      }

      return {
        ok: false,
        available: false,
        path: null,
        version: 'missing',
        error: `Downloaded yt-dlp failed to execute: ${ver.stderr || `exit ${ver.status}`}`,
      };
    } catch (err: any) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore
      }
      return {
        ok: false,
        available: false,
        path: null,
        version: 'missing',
        error: err?.message || 'Failed to automatically install yt-dlp.',
      };
    } finally {
      pendingYtdlpInstall = null;
    }
  })();

  return pendingYtdlpInstall;
}

export function resolveYtdlpBinary(): YtdlpBinaryInfo {
  const candidates: string[] = [];
  if (process.env.YTDLP_PATH) {
    candidates.push(process.env.YTDLP_PATH);
  }
  try {
    candidates.push(getManagedYtdlpPath());
  } catch {
    // Ignore
  }

  const whichCmd = process.platform === 'win32' ? 'where' : 'which';
  try {
    const res = spawnSync(whichCmd, ['yt-dlp'], { encoding: 'utf8', timeout: 2500 });
    if (res.status === 0 && res.stdout) {
      const firstLine = res.stdout.trim().split(/\r?\n/)[0]?.trim();
      if (firstLine) candidates.push(firstLine);
    }
  } catch {
    // Ignore
  }

  const home = os.homedir();
  if (process.platform === 'win32') {
    candidates.push(
      path.join(home, 'AppData', 'Local', 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe'),
      'C:\\yt-dlp\\yt-dlp.exe'
    );
  } else {
    candidates.push(
      path.join(home, '.local', 'bin', 'yt-dlp'),
      '/home/linuxbrew/.linuxbrew/bin/yt-dlp',
      '/opt/homebrew/bin/yt-dlp',
      '/usr/local/bin/yt-dlp',
      '/usr/bin/yt-dlp'
    );
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate) continue;
    const normalized = path.resolve(candidate);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    try {
      if (fs.existsSync(candidate)) {
        const ver = spawnSync(candidate, ['--version'], { encoding: 'utf8', timeout: 3000 });
        if (ver.status === 0) {
          return {
            available: true,
            path: candidate,
            version: (ver.stdout || '').trim() || 'installed',
          };
        }
      }
    } catch {
      // Try next candidate
    }
  }

  return { available: false, path: null, version: 'missing' };
}

export function getRemoteCacheDir(customBaseDir?: string): string {
  let baseDir = customBaseDir;
  if (!baseDir) {
    try {
      // Lazy-require electron so pure Node/Vitest tests don't crash
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const electron = require('electron');
      if (electron?.app?.getPath) {
        baseDir = electron.app.getPath('userData');
      }
    } catch {
      // Not in Electron main process
    }
  }
  const target = path.join(baseDir || os.tmpdir(), 'remote-media-cache');
  fs.mkdirSync(target, { recursive: true });
  return target;
}

export function getRemoteCacheStats(customBaseDir?: string): { count: number; totalBytes: number } {
  try {
    const dir = getRemoteCacheDir(customBaseDir);
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    let count = 0;
    let totalBytes = 0;
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      if (ent.name.endsWith('.part') || ent.name.endsWith('.ytdl')) continue;
      try {
        const stat = fs.statSync(path.join(dir, ent.name));
        count += 1;
        totalBytes += stat.size;
      } catch {
        // Ignore
      }
    }
    return { count, totalBytes };
  } catch {
    return { count: 0, totalBytes: 0 };
  }
}

export function clearRemoteMediaCache(customBaseDir?: string): {
  ok: boolean;
  removedFiles: number;
  freedBytes: number;
} {
  let removedFiles = 0;
  let freedBytes = 0;
  try {
    const dir = getRemoteCacheDir(customBaseDir);
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      const fullPath = path.join(dir, ent.name);
      try {
        const stat = fs.statSync(fullPath);
        fs.unlinkSync(fullPath);
        removedFiles += 1;
        freedBytes += stat.size;
      } catch {
        // Ignore individual locked file
      }
    }
    return { ok: true, removedFiles, freedBytes };
  } catch {
    return { ok: false, removedFiles, freedBytes };
  }
}

function deriveTitleFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const lastSeg = parsed.pathname.split('/').filter(Boolean).pop();
    if (lastSeg) {
      return decodeURIComponent(lastSeg);
    }
    return parsed.hostname;
  } catch {
    return rawUrl;
  }
}

function sanitizeFilename(name: string): string {
  return (name || 'video')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export async function inspectRemoteUrl(rawUrl: string): Promise<InspectRemoteUrlResult> {
  const cleanUrl = (rawUrl || '').trim();
  if (!isRemoteUrl(cleanUrl)) {
    return {
      ok: false,
      kind: 'direct-url',
      url: cleanUrl,
      entries: [],
      ytdlpAvailable: resolveYtdlpBinary().available,
      error: 'Please enter a valid http:// or https:// URL.',
    };
  }

  const parsedYt = parseYouTubeUrl(cleanUrl);
  let ytdlp = resolveYtdlpBinary();

  if (!parsedYt.isYouTube) {
    return {
      ok: true,
      kind: 'direct-url',
      url: cleanUrl,
      title: deriveTitleFromUrl(cleanUrl),
      entries: [
        {
          id: crypto.randomUUID(),
          title: deriveTitleFromUrl(cleanUrl),
          url: cleanUrl,
          durationSec: 0,
        },
      ],
      ytdlpAvailable: ytdlp.available,
    };
  }

  if (!ytdlp.available || !ytdlp.path) {
    const installed = await ensureYtdlpInstalled();
    ytdlp = {
      available: installed.available,
      path: installed.path,
      version: installed.version,
    };
    if (!installed.available || !installed.path) {
      return {
        ok: false,
        kind: parsedYt.kind,
        url: cleanUrl,
        youtubeVideoId: parsedYt.videoId,
        youtubePlaylistId: parsedYt.playlistId,
        entries: [],
        ytdlpAvailable: false,
        error:
          installed.error ||
          'Could not automatically install yt-dlp. Please check your internet connection.',
      };
    }
  }

  return new Promise((resolve) => {
    const proc = spawn(
      ytdlp.path!,
      ['--flat-playlist', '--dump-single-json', '--no-warnings', '--ignore-errors', cleanUrl],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // Ignore
      }
      resolve({
        ok: false,
        kind: parsedYt.kind,
        url: cleanUrl,
        youtubeVideoId: parsedYt.videoId,
        youtubePlaylistId: parsedYt.playlistId,
        entries: [],
        ytdlpAvailable: true,
        error: 'Timed out while fetching YouTube metadata.',
      });
    }, 30000);

    proc.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 && !stdout.trim()) {
        resolve({
          ok: false,
          kind: parsedYt.kind,
          url: cleanUrl,
          youtubeVideoId: parsedYt.videoId,
          youtubePlaylistId: parsedYt.playlistId,
          entries: [],
          ytdlpAvailable: true,
          error: stderr.trim() || `yt-dlp exited with code ${code}`,
        });
        return;
      }

      try {
        const data = JSON.parse(stdout);
        const rawEntries: any[] = Array.isArray(data.entries) ? data.entries : [];
        if (rawEntries.length > 0) {
          const entries: RemotePlaylistEntry[] = rawEntries
            .filter((e) => e && (e.id || e.url || e.webpage_url))
            .map((e) => {
              const vidId = e.id || '';
              const entryUrl =
                e.webpage_url ||
                (e.url && isRemoteUrl(e.url)
                  ? e.url
                  : vidId
                    ? `https://www.youtube.com/watch?v=${vidId}`
                    : cleanUrl);
              const thumb =
                e.thumbnail ||
                (Array.isArray(e.thumbnails) && e.thumbnails.length > 0
                  ? e.thumbnails[e.thumbnails.length - 1]?.url
                  : undefined) ||
                (vidId ? `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg` : undefined);
              return {
                id: vidId || crypto.randomUUID(),
                title: e.title || vidId || 'YouTube Video',
                url: entryUrl,
                durationSec: Math.round(Number(e.duration) || 0),
                thumbnailUrl: thumb,
                uploader: e.uploader || e.channel || data.uploader || data.channel,
              };
            });

          resolve({
            ok: true,
            kind: 'youtube-playlist',
            url: cleanUrl,
            title: data.title || 'YouTube Playlist',
            youtubePlaylistId: data.id || parsedYt.playlistId,
            entries,
            ytdlpAvailable: true,
          });
          return;
        }

        const vidId = data.id || parsedYt.videoId;
        const thumb =
          data.thumbnail ||
          (vidId ? `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg` : undefined);
        resolve({
          ok: true,
          kind: 'youtube-video',
          url: cleanUrl,
          title: data.title || 'YouTube Video',
          youtubeVideoId: vidId,
          youtubePlaylistId: parsedYt.playlistId,
          entries: [
            {
              id: vidId || crypto.randomUUID(),
              title: data.title || 'YouTube Video',
              url: data.webpage_url || cleanUrl,
              durationSec: Math.round(Number(data.duration) || 0),
              thumbnailUrl: thumb,
              uploader: data.uploader || data.channel,
            },
          ],
          ytdlpAvailable: true,
        });
      } catch (err: any) {
        resolve({
          ok: false,
          kind: parsedYt.kind,
          url: cleanUrl,
          youtubeVideoId: parsedYt.videoId,
          youtubePlaylistId: parsedYt.playlistId,
          entries: [],
          ytdlpAvailable: true,
          error: err?.message || 'Failed to parse yt-dlp metadata response.',
        });
      }
    });
  });
}

function findCachedYouTubeFile(cacheDir: string, videoId?: string): string | null {
  if (!videoId) return null;
  try {
    const files = fs.readdirSync(cacheDir);
    const match = files.find(
      (f) =>
        f.includes(`[${videoId}]`) &&
        !f.endsWith('.part') &&
        !f.endsWith('.ytdl') &&
        /\.(mp4|mkv|webm|mov)$/i.test(f)
    );
    if (match) {
      const full = path.join(cacheDir, match);
      const stat = fs.statSync(full);
      if (stat.size > 0) return full;
    }
  } catch {
    // Ignore
  }
  return null;
}

async function runYtdlpGetUrl(ytdlpPath: string, args: string[]): Promise<{ ok: boolean; url?: string; stderr: string }> {
  return new Promise((resolve) => {
    const proc = spawn(ytdlpPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    proc.stdout?.on('data', (c: Buffer) => {
      stdout += c.toString('utf8');
    });
    proc.stderr?.on('data', (c: Buffer) => {
      stderr += c.toString('utf8');
    });
    proc.on('close', (code) => {
      const lines = stdout
        .trim()
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => isRemoteUrl(l));
      if (code === 0 && lines.length === 1) {
        resolve({ ok: true, url: lines[0], stderr });
      } else {
        resolve({ ok: false, stderr: stderr.trim() || `exit ${code}` });
      }
    });
  });
}

async function resolveYouTubeDirectStreamUrl(ytdlpPath: string, videoUrl: string): Promise<string | null> {
  const attempts: string[][] = [
    ['--no-playlist', '--no-warnings', '-f', 'b[ext=mp4]/b/best[vcodec!=none][acodec!=none]', '-g', videoUrl],
    [
      '--no-playlist',
      '--no-warnings',
      '--extractor-args',
      'youtube:player_client=android,tv,web',
      '-f',
      'b/best[vcodec!=none][acodec!=none]/18/22',
      '-g',
      videoUrl,
    ],
    ['--no-playlist', '--no-warnings', '-g', videoUrl],
  ];

  let lastErr = '';
  for (const args of attempts) {
    const res = await runYtdlpGetUrl(ytdlpPath, args);
    if (res.ok && res.url) {
      return res.url;
    }
    if (res.stderr) {
      lastErr = res.stderr;
    }
  }

  // Return null so caller can fall back to local cache merge if only split DASH streams exist
  if (lastErr) {
    return null;
  }
  return null;
}

async function downloadYouTubeToCache(
  ytdlpPath: string,
  videoUrl: string,
  title: string,
  videoId: string | undefined,
  ffmpegPath: string | null,
  cacheDir: string,
  onProgress: (percent: number) => void
): Promise<string> {
  const existing = findCachedYouTubeFile(cacheDir, videoId);
  if (existing) {
    onProgress(100);
    return existing;
  }

  const safeTitle = sanitizeFilename(title || 'youtube-video');
  const idTag = videoId ? `[${videoId}]` : `[${crypto.randomUUID().slice(0, 8)}]`;
  const outputTemplate = path.join(cacheDir, `${safeTitle} ${idTag}.%(ext)s`);

  const args = [
    '--newline',
    '--no-playlist',
    '--no-warnings',
    '-f',
    'bv*[vcodec^=avc1]+ba/bv*+ba/b/best',
    '--merge-output-format',
    'mp4',
    '-o',
    outputTemplate,
    '--print',
    'after_move:filepath',
  ];

  if (ffmpegPath) {
    args.push('--ffmpeg-location', path.dirname(ffmpegPath));
  }
  args.push(videoUrl);

  return new Promise((resolve, reject) => {
    const proc = spawn(ytdlpPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let lastLine = '';
    let stderr = '';

    const handleChunk = (text: string) => {
      const lines = text.split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const pctMatch = trimmed.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
        if (pctMatch) {
          onProgress(Math.min(99, Math.round(parseFloat(pctMatch[1]))));
        } else if (!trimmed.startsWith('[') && fs.existsSync(trimmed)) {
          lastLine = trimmed;
        }
      }
    };

    proc.stdout?.on('data', (c: Buffer) => handleChunk(c.toString('utf8')));
    proc.stderr?.on('data', (c: Buffer) => {
      stderr += c.toString('utf8');
    });

    proc.on('close', (code) => {
      if (code === 0) {
        const resolvedPath =
          (lastLine && fs.existsSync(lastLine) ? lastLine : null) ||
          findCachedYouTubeFile(cacheDir, videoId);
        if (resolvedPath) {
          onProgress(100);
          resolve(resolvedPath);
          return;
        }
      }
      reject(new Error(stderr.trim() || `yt-dlp download failed with code ${code}`));
    });
  });
}

async function downloadDirectUrlToCache(
  url: string,
  title: string,
  cacheDir: string,
  onProgress: (percent: number) => void
): Promise<string> {
  const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 10);
  let ext = '.mp4';
  try {
    const pathname = new URL(url).pathname;
    const parsedExt = path.extname(pathname);
    if (parsedExt && /^\.[a-z0-9]{2,5}$/i.test(parsedExt)) {
      ext = parsedExt;
    }
  } catch {
    // Keep .mp4
  }
  const destPath = path.join(cacheDir, `${sanitizeFilename(title)} [${hash}]${ext}`);
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) {
    onProgress(100);
    return destPath;
  }

  const resp = await fetch(url);
  if (!resp.ok || !resp.body) {
    throw new Error(`HTTP ${resp.status} while downloading ${url}`);
  }

  const totalBytes = Number(resp.headers.get('content-length') || 0);
  let received = 0;
  const fileStream = fs.createWriteStream(destPath);
  const reader = resp.body.getReader();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        fileStream.write(Buffer.from(value));
        received += value.byteLength;
        if (totalBytes > 0) {
          onProgress(Math.min(99, Math.round((received / totalBytes) * 100)));
        }
      }
    }
    await new Promise<void>((res, rej) => {
      fileStream.end(() => res());
      fileStream.on('error', rej);
    });
    onProgress(100);
    return destPath;
  } catch (err) {
    fileStream.destroy();
    try {
      fs.unlinkSync(destPath);
    } catch {
      // Ignore
    }
    throw err;
  }
}

export async function importRemoteMediaEntries(
  payload: {
    entries: Array<{
      url: string;
      title?: string;
      youtubeVideoId?: string;
      youtubePlaylistId?: string;
      thumbnailUrl?: string;
      durationSec?: number;
    }>;
    mode?: 'cache' | 'direct';
  },
  deps: {
    probeMediaFile: (filePathOrUrl: string) => Promise<MediaItem>;
    ffmpegPath: string | null;
    onProgress?: (progress: RemoteMediaImportProgress) => void;
    cacheDir?: string;
  }
): Promise<{ ok: boolean; items: MediaItem[]; errors: string[] }> {
  const mode = payload.mode || 'cache';
  const cacheDir = getRemoteCacheDir(deps.cacheDir);
  let ytdlp = resolveYtdlpBinary();
  const items: MediaItem[] = [];
  const errors: string[] = [];

  for (const entry of payload.entries || []) {
    const rawUrl = (entry.url || '').trim();
    if (!isRemoteUrl(rawUrl)) {
      errors.push(`Invalid URL: ${rawUrl}`);
      continue;
    }

    const jobId = crypto.randomUUID();
    const parsedYt = parseYouTubeUrl(rawUrl);
    const displayTitle = entry.title || deriveTitleFromUrl(rawUrl);
    const videoId = entry.youtubeVideoId || parsedYt.videoId;

    const emit = (
      status: RemoteMediaImportProgress['status'],
      percent: number,
      extra?: Partial<RemoteMediaImportProgress>
    ) => {
      deps.onProgress?.({
        jobId,
        url: rawUrl,
        title: displayTitle,
        status,
        percent,
        ...extra,
      });
    };

    try {
      let targetPath = rawUrl;

      if (parsedYt.isYouTube) {
        if (!ytdlp.available || !ytdlp.path) {
          emit('downloading', 2);
          const installed = await ensureYtdlpInstalled();
          ytdlp = {
            available: installed.available,
            path: installed.path,
            version: installed.version,
          };
          if (!ytdlp.available || !ytdlp.path) {
            throw new Error(
              installed.error ||
                'Could not automatically install yt-dlp. Please check your internet connection.'
            );
          }
        }
        if (mode === 'direct') {
          emit('downloading', 15);
          const directUrl = await resolveYouTubeDirectStreamUrl(ytdlp.path, rawUrl);
          if (directUrl) {
            targetPath = directUrl;
          } else {
            // Video only offers split DASH video+audio streams; merge to local cache automatically
            targetPath = await downloadYouTubeToCache(
              ytdlp.path,
              rawUrl,
              displayTitle,
              videoId,
              deps.ffmpegPath,
              cacheDir,
              (pct) => emit('downloading', pct)
            );
          }
        } else {
          emit('downloading', 5);
          targetPath = await downloadYouTubeToCache(
            ytdlp.path,
            rawUrl,
            displayTitle,
            videoId,
            deps.ffmpegPath,
            cacheDir,
            (pct) => emit('downloading', pct)
          );
        }
      } else if (mode === 'cache') {
        emit('downloading', 5);
        targetPath = await downloadDirectUrlToCache(rawUrl, displayTitle, cacheDir, (pct) =>
          emit('downloading', pct)
        );
      }

      emit('probing', 99);
      const probed = await deps.probeMediaFile(targetPath);
      const enriched: MediaItem = {
        ...probed,
        name: displayTitle || probed.name,
        durationSec: probed.durationSec || entry.durationSec || 0,
        sourceType: parsedYt.isYouTube ? 'youtube' : 'url',
        sourceUrl: rawUrl,
        youtubeVideoId: videoId,
        youtubePlaylistId: entry.youtubePlaylistId || parsedYt.playlistId,
        thumbnailUrl:
          entry.thumbnailUrl ||
          (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined),
        downloadStatus: 'ready',
        downloadProgress: 100,
      };

      items.push(enriched);
      emit('ready', 100, { item: enriched });
    } catch (err: any) {
      const msg = err?.message || `Failed to import ${rawUrl}`;
      errors.push(msg);
      emit('error', 0, { error: msg });
    }
  }

  return {
    ok: items.length > 0 && errors.length === 0,
    items,
    errors,
  };
}
