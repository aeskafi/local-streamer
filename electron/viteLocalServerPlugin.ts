import type { Plugin } from 'vite';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { FfmpegEngine } from './ffmpegEngine';
import { DEFAULT_ACCOUNTS, LocalStateStore } from './storage';
import { buildFfmpegMultiStreamCommand } from './telemetryParser';
import { LoopbackOAuthServer } from './auth/oauthServer';
import { processQueueTick } from './queueEngine';
import { executePreFlightMetadataSync, searchTwitchCategoriesCatalog } from './preFlightSync';
import {
  clearRemoteMediaCache,
  ensureYtdlpInstalled,
  importRemoteMediaEntries,
  inspectRemoteUrl,
} from './remoteMediaResolver';
import {
  evaluateScheduleTick,
  normalizeScheduleConfig,
  resolveScheduledLaunchPayload,
} from './schedulerEngine';
import {
  BroadcastMetadata,
  BroadcastSessionRecord,
  LogEntry,
  MediaItem,
  OAuthProvider,
  ScheduleConfig,
  StartBroadcastPayload,
  TelemetrySnapshot,
} from './types';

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
      const oauthServer = new LoopbackOAuthServer();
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

      const emitApiLog = (message: string, level: 'api' | 'warn' | 'error' = 'api') => {
        const entry: LogEntry = {
          id: `api-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString().slice(11, 23),
          level,
          message,
        };
        broadcastSse('log', entry);
      };

      oauthServer.setLogCallback(emitApiLog);

      ffmpegEngine.on('telemetry', (snapshot: TelemetrySnapshot) => {
        broadcastSse('telemetry', snapshot);
      });

      ffmpegEngine.on('log', (entry: LogEntry) => {
        broadcastSse('log', entry);
      });

      ffmpegEngine.on('previewFrame', (payload) => {
        broadcastSse('ffmpeg:preview-frame', payload);
      });

      ffmpegEngine.on('audioLevels', (payload) => {
        broadcastSse('ffmpeg:audio-levels', payload);
      });

      ffmpegEngine.on('sessionCompleted', (record: BroadcastSessionRecord) => {
        const updated = stateStore.appendSessionRecord(record);
        broadcastSse('stateUpdated', updated);
      });

      const timer = setInterval(() => {
        const current = stateStore.getState();
        const evalResult = evaluateScheduleTick(current.schedule, Date.now());

        if (evalResult.autoEndAction) {
          stateStore.updateState({ schedule: evalResult.updatedSchedule });
          broadcastSse('schedule', evalResult.updatedSchedule);
          const snap = ffmpegEngine.getTelemetrySnapshot();
          if (snap.state === 'live' || snap.state === 'starting') {
            if (evalResult.autoEndAction === 'stop-stream') {
              ffmpegEngine.stopBroadcast(false);
            } else if (evalResult.autoEndAction === 'switch-to-brb') {
              ffmpegEngine.toggleBrbSlate(true);
            }
          }
        }

        if (evalResult.triggerSlot || evalResult.triggerQuickTimer) {
          stateStore.updateState({ schedule: evalResult.updatedSchedule });
          broadcastSse('schedule', evalResult.updatedSchedule);

          const snap = ffmpegEngine.getTelemetrySnapshot();
          if (snap.state === 'idle' || snap.state === 'error') {
            const fresh = stateStore.getState();
            const { payload, metadataToSync, warmupSec } = resolveScheduledLaunchPayload(
              fresh,
              evalResult.triggerSlot
            );
            if (metadataToSync) {
              stateStore.updateState({ metadata: metadataToSync });
            }
            const res = ffmpegEngine.startBroadcast(payload);
            if (res.ok && warmupSec > 0) {
              setTimeout(() => {
                ffmpegEngine.toggleBrbSlate(true);
                setTimeout(() => {
                  const currentSnap = ffmpegEngine.getTelemetrySnapshot();
                  if (currentSnap.brbActive) {
                    ffmpegEngine.toggleBrbSlate(false);
                  }
                }, warmupSec * 1000);
              }, 500);
            }
          }
          return;
        }

        if (evalResult.changed) {
          stateStore.updateState({ schedule: evalResult.updatedSchedule });
          broadcastSse('schedule', evalResult.updatedSchedule);
        }
      }, 1000);
      timer.unref();

      const queueTimer = setInterval(() => {
        const state = stateStore.getState();
        if (!state.smartQueue) return;
        const snap = ffmpegEngine.getTelemetrySnapshot();
        const streamIdle = snap.state === 'idle' || snap.state === 'error';
        const result = processQueueTick(state, Date.now(), streamIdle);
        if (result.changed) {
          stateStore.updateState({ smartQueue: result.smartQueue, library: result.library });
          broadcastSse('queue', { smartQueue: result.smartQueue, library: result.library });
        }
        if (result.launch) {
          if (result.launch.metadataToSync) {
            stateStore.updateState({ metadata: result.launch.metadataToSync });
          }
          ffmpegEngine.startBroadcast(result.launch.payload);
          const slotDuration = result.launch.slot.durationMinutes;
          if (slotDuration > 0) {
            const updated = {
              ...stateStore.getState().schedule,
              activeSlotId: result.launch.entry.id,
              activeSlotTitle: result.launch.asset.name,
              activeSlotEndMs: Date.now() + slotDuration * 60_000,
              activeSlotRemainingSec: slotDuration * 60,
              endAction: result.launch.slot.endAction,
            };
            stateStore.updateState({ schedule: updated });
            broadcastSse('schedule', updated);
          }
        }
      }, 1000);
      queueTimer.unref();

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
            const updated = stateStore.updateState(partial);
            if (partial.settings) {
              ffmpegEngine.updateLiveSettings(partial.settings);
            }
            if (partial.layoutProfiles || partial.activeLayoutProfileId) {
              const activeId = partial.activeLayoutProfileId || updated.activeLayoutProfileId;
              const activeProfile =
                (partial.layoutProfiles || updated.layoutProfiles)?.find((p) => p.id === activeId) ||
                (partial.layoutProfiles || updated.layoutProfiles)?.[0];
              if (activeProfile) {
                ffmpegEngine.updateLiveSceneLayout(activeProfile);
              }
            }
            return sendJson(200, updated);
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

            if (explicitPath && fs.existsSync(explicitPath)) {
              const item = await ffmpegEngine.probeMediaFile(explicitPath);
              return sendJson(200, item);
            }

            const existingLocalPath = findLocalFileByNameAndSize(fileName, sizeBytes);
            if (existingLocalPath) {
              await readRawBuffer(req);
              const item = await ffmpegEngine.probeMediaFile(existingLocalPath);
              return sendJson(200, item);
            }

            const cacheDir = path.join(process.cwd(), '.media-cache');
            fs.mkdirSync(cacheDir, { recursive: true });
            const targetPath = path.join(cacheDir, fileName);
            const buffer = await readRawBuffer(req);
            fs.writeFileSync(targetPath, buffer);
            const item = await ffmpegEngine.probeMediaFile(targetPath);
            return sendJson(200, item);
          }

          if (url === '/api/dialog/select-videos' && req.method === 'POST') {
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
              }
            }

            const items: MediaItem[] = [];
            for (const fp of selectedPaths) {
              items.push(await ffmpegEngine.probeMediaFile(fp));
            }
            return sendJson(200, items);
          }

          if (url === '/api/media/inspect-url' && req.method === 'POST') {
            const body = (await readJsonBody(req)) as { url?: string };
            const result = await inspectRemoteUrl(body?.url || '');
            return sendJson(200, result);
          }

          if (url === '/api/media/import-remote' && req.method === 'POST') {
            const body = (await readJsonBody(req)) as {
              entries?: Array<{
                url: string;
                title?: string;
                youtubeVideoId?: string;
                youtubePlaylistId?: string;
                thumbnailUrl?: string;
                durationSec?: number;
              }>;
              mode?: 'cache' | 'direct';
            };
            const health = ffmpegEngine.getSystemHealth();
            const result = await importRemoteMediaEntries(
              { entries: body?.entries || [], mode: body?.mode },
              {
                probeMediaFile: (fp) => ffmpegEngine.probeMediaFile(fp),
                ffmpegPath: health.ffmpegPath,
                onProgress: (progress) => broadcastSse('remote-progress', progress),
              }
            );
            return sendJson(200, result);
          }

          if (url === '/api/media/clear-cache' && req.method === 'POST') {
            return sendJson(200, clearRemoteMediaCache());
          }

          if (url === '/api/media/ensure-ytdlp' && req.method === 'POST') {
            return sendJson(200, await ensureYtdlpInstalled());
          }

          if (url === '/api/stream/start' && req.method === 'POST') {
            const payload = (await readJsonBody(req)) as StartBroadcastPayload;
            const current = stateStore.getState();
            const metadata = payload.metadata || current.metadata;
            const settings = payload.settings || current.settings;
            let activeDestinations = payload.destinations;

            if (!payload.skipPreFlight && metadata?.enablePreFlightSync) {
              broadcastSse('telemetry', {
                ...ffmpegEngine.getTelemetrySnapshot(),
                state: 'syncing_metadata',
              });
              emitApiLog(
                `[Pre-Flight] State -> SYNCING_METADATA. Pushing title, description, privacy, tags & thumbnail...`,
                'api'
              );
              const preFlight = await executePreFlightMetadataSync(
                metadata,
                activeDestinations,
                current.accounts,
                current.oauthCredentials,
                { onApiLog: emitApiLog }
              );

              if (preFlight.updatedDestinations) {
                activeDestinations = preFlight.updatedDestinations;
              }

              if (preFlight.requiresFallbackConfirmation) {
                broadcastSse('telemetry', {
                  ...ffmpegEngine.getTelemetrySnapshot(),
                  state: 'idle',
                });
                return sendJson(200, {
                  ok: false,
                  preFlightFailedPrompt: true,
                  preFlightWarning:
                    preFlight.warningMessage || 'API sync failed. Fall back to manual RTMP stream?',
                  preFlightResult: preFlight,
                });
              }
            }

            stateStore.updateState({
              playlist: payload.playlist,
              playlistMode: payload.playlistMode,
              bufferGuard: payload.bufferGuard,
              destinations: activeDestinations,
              metadata,
              settings,
            });
            return sendJson(
              200,
              ffmpegEngine.startBroadcast({
                ...payload,
                destinations: activeDestinations,
                metadata,
                settings,
              })
            );
          }

          if (url === '/api/stream/stop' && req.method === 'POST') {
            const { force } = await readJsonBody(req);
            return sendJson(200, await ffmpegEngine.stopBroadcast(Boolean(force)));
          }

          if (url === '/api/stream/brb' && req.method === 'POST') {
            const { active } = await readJsonBody(req);
            return sendJson(200, await ffmpegEngine.toggleBrbSlate(Boolean(active)));
          }

          if (url === '/api/stream/layout' && req.method === 'POST') {
            const layoutProfile = (await readJsonBody(req)) as SceneLayoutProfile;
            return sendJson(200, ffmpegEngine.updateLiveSceneLayout(layoutProfile));
          }

          if (url === '/api/stream/preview' && req.method === 'POST') {
            const { filePath, destinations, settings, bufferGuard } = await readJsonBody(req);
            const { displayCommand } = buildFfmpegMultiStreamCommand(
              filePath || '/path/to/video.mp4',
              destinations || [],
              {
                maskKeys: true,
                bufferGuard: bufferGuard ?? false,
                settings: settings || stateStore.getState().settings,
              }
            );
            return sendJson(200, { command: displayCommand });
          }

          if (url === '/api/schedule' && req.method === 'POST') {
            const schedule = (await readJsonBody(req)) as ScheduleConfig;
            const normalized = normalizeScheduleConfig(schedule, Date.now());
            stateStore.updateState({ schedule: normalized });
            return sendJson(200, normalized);
          }

          // OAuth 2.0 endpoints for local server mode
          if (url === '/api/oauth/start' && req.method === 'POST') {
            const { provider } = (await readJsonBody(req)) as { provider: OAuthProvider };
            const state = stateStore.getState();
            const dest = state.destinations.find((d) => d.platform === provider);
            const result = await oauthServer.startHandshake(
              provider,
              state.oauthCredentials,
              dest?.streamKey || '',
              (connectedAccount) => {
                const latest = stateStore.getState();
                const updatedAccounts = {
                  ...latest.accounts,
                  [provider]: connectedAccount,
                };
                stateStore.updateState({ accounts: updatedAccounts });
                broadcastSse('oauthUpdated', updatedAccounts);
              }
            );
            return sendJson(200, result);
          }

          if (url === '/api/oauth/connect-token' && req.method === 'POST') {
            const payload = (await readJsonBody(req)) as {
              provider: OAuthProvider;
              accessToken: string;
              refreshToken?: string;
              clientId?: string;
            };
            const state = stateStore.getState();
            const dest = state.destinations.find((d) => d.platform === payload.provider);
            const result = await oauthServer.connectWithDirectAccessToken({
              ...payload,
              clientId:
                payload.clientId ||
                (payload.provider === 'twitch' ? state.oauthCredentials.twitchClientId : undefined),
              existingStreamKey: dest?.streamKey || '',
            });

            if (result.ok && result.account) {
              const latest = stateStore.getState();
              const updatedAccounts = {
                ...latest.accounts,
                [payload.provider]: result.account,
              };
              const updatedDestinations = latest.destinations.map((d) => {
                if (d.platform === payload.provider) {
                  return {
                    ...d,
                    rtmpUrl: result.discoveredRtmpUrl || d.rtmpUrl,
                    streamKey: result.discoveredStreamKey || d.streamKey,
                  };
                }
                return d;
              });
              const updatedCredentials =
                payload.provider === 'twitch' && result.discoveredClientId
                  ? { ...latest.oauthCredentials, twitchClientId: result.discoveredClientId }
                  : latest.oauthCredentials;

              stateStore.updateState({
                accounts: updatedAccounts,
                destinations: updatedDestinations,
                oauthCredentials: updatedCredentials,
              });
              broadcastSse('oauthUpdated', updatedAccounts);
              broadcastSse('auth:state-updated', updatedAccounts);
            }

            return sendJson(200, result);
          }

          if (url === '/api/oauth/disconnect' && req.method === 'POST') {
            const { provider } = (await readJsonBody(req)) as { provider: OAuthProvider };
            const state = stateStore.getState();
            const updatedAccounts = {
              ...state.accounts,
              [provider]: { ...DEFAULT_ACCOUNTS[provider] },
            };
            stateStore.updateState({ accounts: updatedAccounts });
            broadcastSse('oauthUpdated', updatedAccounts);
            return sendJson(200, updatedAccounts);
          }

          if (url === '/api/oauth/refresh' && req.method === 'POST') {
            const { provider } = (await readJsonBody(req)) as { provider: OAuthProvider };
            const state = stateStore.getState();
            const refreshed = await oauthServer.refreshAccountToken(
              provider,
              state.accounts[provider],
              state.oauthCredentials
            );
            const updatedAccounts = {
              ...state.accounts,
              [provider]: refreshed,
            };
            stateStore.updateState({ accounts: updatedAccounts });
            broadcastSse('oauthUpdated', updatedAccounts);
            return sendJson(200, { ok: true, account: refreshed });
          }

          if (url === '/api/metadata/sync' && req.method === 'POST') {
            const metadata = (await readJsonBody(req)) as BroadcastMetadata;
            const state = stateStore.getState();
            stateStore.updateState({ metadata });
            const syncResult = await executePreFlightMetadataSync(
              metadata,
              state.destinations,
              state.accounts,
              state.oauthCredentials,
              { onApiLog: emitApiLog }
            );
            return sendJson(200, syncResult);
          }

          if (url.startsWith('/api/twitch/categories') && req.method === 'GET') {
            const parsedUrl = new URL(url, 'http://localhost');
            const q = parsedUrl.searchParams.get('q') || '';
            const state = stateStore.getState();
            const results = await searchTwitchCategoriesCatalog(
              q,
              state.accounts.twitch,
              state.oauthCredentials
            );
            return sendJson(200, results);
          }

          return sendJson(404, { error: 'Not found' });
        } catch (err: any) {
          return sendJson(500, { error: err?.message || 'Internal server error' });
        }
      });
    },
  };
}
