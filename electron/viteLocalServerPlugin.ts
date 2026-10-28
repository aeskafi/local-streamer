import type { Plugin } from 'vite';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { FfmpegEngine } from './ffmpegEngine';
import { LocalStateStore } from './storage';
import { buildFfmpegMultiStreamCommand } from './telemetryParser';
import { LogEntry, MediaItem, ScheduleConfig, TelemetrySnapshot } from './types';

/**
 * Searches common local directories for a file matching name and byte size
 * so browser-selected files resolve to their real in-place absolute OS paths
 * without duplicating files whenever possible.
 */
function findLocalFileByNameAndSize(fileName: string, sizeBytes: number): string | null {
  const home = os.homedir();
  const candidateDirs = [
    process.cwd(),
    path.join(home, 'Videos'),
    path.join(home, 'Downloads'),
    path.join(home, 'Desktop'),
    path.join(home, 'Documents'),
    home,
  ];

  // 1. Direct check in candidate directories
  for (const dir of candidateDirs) {
    try {
      const candidate = path.join(dir, fileName);
      if (fs.existsSync(candidate)) {
        const stat = fs.statSync(candidate);
        if (stat.isFile() && (sizeBytes <= 0 || stat.size === sizeBytes)) {
          return candidate;
        }
      }
    } catch {
      // Ignore permission errors
    }
  }

  // 2. Shallow recursive search (up to depth 3) in cwd and ~/Videos, ~/Downloads
  const searchRoots = [
    process.cwd(),
    path.join(home, 'Videos'),
    path.join(home, 'Downloads'),
    path.join(home, 'Projects'),
  ];

  const searchDepth = (dir: string, depth: number): string | null => {
    if (depth > 3) return null;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
          continue;
        }
        const fullPath = path.join(dir, entry.name);
        if (entry.isFile() && entry.name === fileName) {
          const stat = fs.statSync(fullPath);
          if (sizeBytes <= 0 || stat.size === sizeBytes) {
            return fullPath;
          }
        } else if (entry.isDirectory()) {
          const found = searchDepth(fullPath, depth + 1);
          if (found) return found;
        }
      }
    } catch {
      // Ignore
    }
    return null;
  };

  for (const root of searchRoots) {
    if (fs.existsSync(root)) {
      const found = searchDepth(root, 1);
      if (found) return found;
    }
  }

  return null;
}

function readJsonBody(req: any): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8');
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function readRawBuffer(req: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export function localStreamerServerPlugin(): Plugin {
  return {
    name: 'local-streamer-backend',
    configureServer(server) {
      const ffmpegEngine = new FfmpegEngine();
      const userDataDir = path.join(os.homedir(), '.config', 'local-streamer');
      const stateStore = new LocalStateStore(userDataDir);
      const sseClients = new Set<any>();

      const broadcastSse = (event: string, data: unknown) => {
        const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        for (const res of sseClients) {
          try {
            res.write(payload);
          } catch {
            sseClients.delete(res);
          }
        }
      };

      ffmpegEngine.on('telemetry', (snapshot: TelemetrySnapshot) => {
        broadcastSse('telemetry', snapshot);
      });

      ffmpegEngine.on('log', (entry: LogEntry) => {
        broadcastSse('log', entry);
      });

      // Background schedule timer for local server mode
      const timer = setInterval(() => {
        const current = stateStore.getState();
        const sched = current.schedule;
        if (!sched.enabled || !sched.targetIsoTime) return;

        const targetMs = new Date(sched.targetIsoTime).getTime();
        if (Number.isNaN(targetMs)) return;

        const diffSec = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
        const updated: ScheduleConfig = { ...sched, remainingSec: diffSec };

        if (diffSec <= 0 && !sched.triggered) {
          updated.enabled = false;
          updated.triggered = true;
          updated.remainingSec = 0;
          stateStore.updateState({ schedule: updated });
          broadcastSse('schedule', updated);

          const snap = ffmpegEngine.getTelemetrySnapshot();
          if (snap.state === 'idle' || snap.state === 'error') {
            const fresh = stateStore.getState();
            ffmpegEngine.startBroadcast({
              playlist: fresh.playlist,
              playlistMode: fresh.playlistMode,
              destinations: fresh.destinations,
              startIndex: 0,
            });
          }
          return;
        }

        stateStore.updateState({ schedule: updated });
        broadcastSse('schedule', updated);
      }, 1000);
      timer.unref();

      server.middlewares.use(async (req, res, next) => {
        const url = req.url || '';
        if (!url.startsWith('/api/')) {
          return next();
        }

        const sendJson = (status: number, data: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(data));
        };

        try {
          if (url.startsWith('/api/events') && req.method === 'GET') {
            res.writeHead(200, {
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
              Connection: 'keep-alive',
            });
            res.write(`event: telemetry\ndata: ${JSON.stringify(ffmpegEngine.getTelemetrySnapshot())}\n\n`);
            sseClients.add(res);
            req.on('close', () => sseClients.delete(res));
            return;
          }

          if (url === '/api/health' && req.method === 'GET') {
            return sendJson(200, ffmpegEngine.getSystemHealth());
          }

          if (url === '/api/state' && req.method === 'GET') {
            const state = stateStore.getState();
            if (state.playlist.length === 0) {
              const sampleCandidate = path.resolve(process.cwd(), 'sample.mp4');
              if (fs.existsSync(sampleCandidate)) {
                const probed = await ffmpegEngine.probeMediaFile(sampleCandidate);
                return sendJson(200, stateStore.updateState({ playlist: [probed] }));
              }
            }
            return sendJson(200, state);
          }

          if (url === '/api/state' && req.method === 'POST') {
            const partial = await readJsonBody(req);
            return sendJson(200, stateStore.updateState(partial));
          }

          if (url === '/api/media/probe' && req.method === 'POST') {
            const { filePaths } = await readJsonBody(req);
            const items: MediaItem[] = [];
            for (const fp of filePaths || []) {
              if (fp && typeof fp === 'string') {
                items.push(await ffmpegEngine.probeMediaFile(fp));
              }
            }
            return sendJson(200, items);
          }

          if (url.startsWith('/api/media/upload') && req.method === 'POST') {
            const parsedUrl = new URL(url, 'http://localhost');
            const fileName = path.basename(parsedUrl.searchParams.get('name') || `video-${Date.now()}.mp4`);
            const sizeBytes = Number(parsedUrl.searchParams.get('size') || '0');
            const explicitPath = parsedUrl.searchParams.get('path') || '';

            // 1. If explicit full path was provided and exists, probe directly without copying
            if (explicitPath && fs.existsSync(explicitPath)) {
              const item = await ffmpegEngine.probeMediaFile(explicitPath);
              return sendJson(200, item);
            }

            // 2. Check if the file already exists locally by name & byte size
            const existingLocalPath = findLocalFileByNameAndSize(fileName, sizeBytes);
            if (existingLocalPath) {
              // Drain request stream and probe the existing file in-place
              await readRawBuffer(req);
              const item = await ffmpegEngine.probeMediaFile(existingLocalPath);
              return sendJson(200, item);
            }

            // 3. Otherwise store in local .media-cache directory and probe with ffprobe
            const cacheDir = path.join(process.cwd(), '.media-cache');
            fs.mkdirSync(cacheDir, { recursive: true });
            const targetPath = path.join(cacheDir, fileName);
            const buffer = await readRawBuffer(req);
            fs.writeFileSync(targetPath, buffer);
            const item = await ffmpegEngine.probeMediaFile(targetPath);
            return sendJson(200, item);
          }

          if (url === '/api/dialog/select-videos' && req.method === 'POST') {
            // Native OS file dialog fallback for Linux (zenity / kdialog), macOS (osascript), Windows (PowerShell)
            let selectedPaths: string[] = [];

            if (process.platform === 'linux') {
              const zenity = spawnSync(
                'zenity',
                [
                  '--file-selection',
                  '--multiple',
                  '--separator=\n',
                  '--title=Select Local Video Files',
                  '--file-filter=Video files | *.mp4 *.mkv *.mov *.flv *.ts *.webm *.avi *.m4v',
                  '--file-filter=All files | *',
                ],
                { encoding: 'utf8', timeout: 120000 }
              );
              if (zenity.status === 0 && zenity.stdout.trim()) {
                selectedPaths = zenity.stdout
                  .trim()
                  .split(/\r?\n/)
                  .map((s) => s.trim())
                  .filter(Boolean);
              } else if (zenity.error) {
                const kdialog = spawnSync(
                  'kdialog',
                  ['--multiple', '--separate-output', '--getopenfilename', process.cwd(), '*.mp4 *.mkv *.mov *.flv *.ts *.webm *.avi'],
                  { encoding: 'utf8', timeout: 120000 }
                );
                if (kdialog.status === 0 && kdialog.stdout.trim()) {
                  selectedPaths = kdialog.stdout
                    .trim()
                    .split(/\r?\n/)
                    .map((s) => s.trim())
                    .filter(Boolean);
                }
              }
            }

            const items: MediaItem[] = [];
            for (const fp of selectedPaths) {
              items.push(await ffmpegEngine.probeMediaFile(fp));
            }
            return sendJson(200, items);
          }

          if (url === '/api/stream/start' && req.method === 'POST') {
            const payload = await readJsonBody(req);
            stateStore.updateState({
              playlist: payload.playlist,
              playlistMode: payload.playlistMode,
              destinations: payload.destinations,
            });
            return sendJson(200, ffmpegEngine.startBroadcast(payload));
          }

          if (url === '/api/stream/stop' && req.method === 'POST') {
            const { force } = await readJsonBody(req);
            return sendJson(200, await ffmpegEngine.stopBroadcast(Boolean(force)));
          }

          if (url === '/api/stream/preview' && req.method === 'POST') {
            const { filePath, destinations } = await readJsonBody(req);
            const { displayCommand } = buildFfmpegMultiStreamCommand(
              filePath || '/path/to/video.mp4',
              destinations || [],
              { maskKeys: true }
            );
            return sendJson(200, { command: displayCommand });
          }

          if (url === '/api/schedule' && req.method === 'POST') {
            const schedule = (await readJsonBody(req)) as ScheduleConfig;
            let remainingSec: number | null = null;
            if (schedule.enabled && schedule.targetIsoTime) {
              remainingSec = Math.max(
                0,
                Math.ceil((new Date(schedule.targetIsoTime).getTime() - Date.now()) / 1000)
              );
            }
            const normalized: ScheduleConfig = {
              ...schedule,
              remainingSec,
              triggered: false,
            };
            stateStore.updateState({ schedule: normalized });
            return sendJson(200, normalized);
          }

          return sendJson(404, { error: 'Not found' });
        } catch (err: any) {
          return sendJson(500, { error: err?.message || 'Internal server error' });
        }
      });
    },
  };
}
