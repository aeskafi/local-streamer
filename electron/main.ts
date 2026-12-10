import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  Tray,
} from 'electron';
import fs from 'fs';
import path from 'path';
import { FfmpegEngine } from './ffmpegEngine';
import { DEFAULT_ACCOUNTS, LocalStateStore } from './storage';
import { buildFfmpegMultiStreamCommand } from './telemetryParser';
import { LoopbackOAuthServer, decryptTokenPayload } from './auth/oauthServer';
import { executePreFlightMetadataSync, searchTwitchCategoriesCatalog } from './preFlightSync';
import { reapplyYouTubeThumbnailWhenLive } from './platforms/youtube-api';
import { executeSystemPowerAction } from './powerManager';
import { chatAggregator } from './chatAggregator';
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
import { SchedulerService } from './schedulerService';
import {
  BroadcastMetadata,
  BroadcastSessionRecord,
  ChatAggregatorStatus,
  ChatPlatformOrigin,
  GlobalEngineSettings,
  LogEntry,
  MediaItem,
  OAuthProvider,
  PersistedAppState,
  PostStreamCountdownPayload,
  PostStreamPowerAction,
  SceneLayoutProfile,
  ScheduleConfig,
  StartBroadcastPayload,
  StartBroadcastResponse,
  StreamDestination,
  TelemetrySnapshot,
  UnifiedChatMessage,
} from './types';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let scheduleInterval: NodeJS.Timeout | null = null;
let schedulerService: SchedulerService | null = null;
let postStreamPowerInterval: NodeJS.Timeout | null = null;
let postStreamCountdownState: PostStreamCountdownPayload = {
  active: false,
  action: 'none',
  remainingSec: 0,
  totalDelaySec: 60,
};

const ffmpegEngine = new FfmpegEngine();
const oauthServer = new LoopbackOAuthServer();
let stateStore: LocalStateStore;

// Suppress benign Chromium / Linux VSync and D-Bus console noise
app.commandLine.appendSwitch('log-level', '3');
app.commandLine.appendSwitch('disable-gpu-vsync');

function showNativeNotification(title: string, body: string): void {
  try {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show();
    }
  } catch {
    // Ignore notification errors in headless environments
  }
}

function createApplicationMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Add Local Videos...',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            if (!mainWindow) return;
            const items = await pickAndProbeVideos();
            if (items.length > 0) {
              const current = stateStore.getState();
              const updated = stateStore.updateState({
                playlist: [...current.playlist, ...items],
              });
              mainWindow.webContents.send('state:updated', updated);
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Stop Active Broadcast',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => {
            ffmpegEngine.stopBroadcast(false);
          },
        },
        { type: 'separator' },
        {
          label: 'Quit LocalStreamer',
          accelerator: 'CmdOrCtrl+Q',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check FFmpeg Binary Status',
          click: () => {
            const health = ffmpegEngine.getSystemHealth();
            dialog.showMessageBox({
              type: health.ffmpegAvailable ? 'info' : 'warning',
              title: 'FFmpeg Engine Diagnostic',
              message: health.ffmpegAvailable
                ? `FFmpeg Active (${health.ffmpegSource.toUpperCase()})`
                : 'FFmpeg Binary Missing',
              detail: [
                `FFmpeg Path: ${health.ffmpegPath || 'Not found'}`,
                `Version: ${health.ffmpegVersion}`,
                `FFprobe Path: ${health.ffprobePath || 'Not found'} (${health.ffprobeSource})`,
                `Platform: ${health.platform} (${health.arch})`,
              ].join('\n'),
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createSystemTray(): void {
  try {
    const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
    const trayIcon = fs.existsSync(iconPath)
      ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
      : nativeImage.createEmpty();

    tray = new Tray(trayIcon);
    tray.setToolTip('LocalStreamer — Multi-Target FFmpeg Broadcast Studio');

    const updateTrayMenu = () => {
      const snap = ffmpegEngine.getTelemetrySnapshot();
      const contextMenu = Menu.buildFromTemplate([
        {
          label: `Status: ${snap.state.toUpperCase()}`,
          enabled: false,
        },
        { type: 'separator' },
        {
          label: 'Show LocalStreamer Studio',
          click: () => {
            mainWindow?.show();
            mainWindow?.focus();
          },
        },
        {
          label: 'Stop Active Broadcast',
          enabled: snap.state === 'live' || snap.state === 'starting',
          click: () => {
            ffmpegEngine.stopBroadcast(false);
          },
        },
        { type: 'separator' },
        {
          label: 'Quit',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ]);
      tray?.setContextMenu(contextMenu);
    };

    updateTrayMenu();
    ffmpegEngine.on('telemetry', updateTrayMenu);

    tray.on('click', () => {
      if (mainWindow?.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow?.show();
      }
    });
  } catch {
    // Tray may not be supported on some minimal window managers
  }
}

async function pickAndProbeVideos(): Promise<MediaItem[]> {
  let filePaths: string[] = [];

  try {
    const dialogOpts: Electron.OpenDialogOptions = {
      title: 'Select Local Pre-Recorded Video Files',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Video Media Files',
          extensions: ['mp4', 'mkv', 'mov', 'flv', 'ts', 'webm', 'avi', 'm4v'],
        },
        { name: 'All Files', extensions: ['*'] },
      ],
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);

    if (!result.canceled && result.filePaths.length > 0) {
      filePaths = result.filePaths;
    }
  } catch {
    if (process.platform === 'linux') {
      const { spawnSync } = require('child_process');
      const zenity = spawnSync(
        'zenity',
        [
          '--file-selection',
          '--multiple',
          '--separator=\n',
          '--title=Select Local Video Files',
          '--file-filter=Video files | *.mp4 *.mkv *.mov *.flv *.ts *.webm *.avi *.m4v',
        ],
        { encoding: 'utf8', timeout: 120000 }
      );
      if (zenity.status === 0 && zenity.stdout.trim()) {
        filePaths = zenity.stdout
          .trim()
          .split(/\r?\n/)
          .map((s: string) => s.trim())
          .filter(Boolean);
      }
    }
  }

  const items: MediaItem[] = [];
  for (const filePath of filePaths) {
    const item = await ffmpegEngine.probeMediaFile(filePath);
    items.push(item);
  }
  return items;
}

async function pickThumbnailImage(): Promise<{ path: string; dataUrl: string } | null> {
  let filePath = '';
  try {
    const dialogOpts: Electron.OpenDialogOptions = {
      title: 'Select Custom Broadcast Thumbnail (.jpg / .png)',
      properties: ['openFile'],
      filters: [
        { name: 'Images (.jpg, .png, .webp)', extensions: ['jpg', 'jpeg', 'png', 'webp'] },
      ],
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);
    if (!result.canceled && result.filePaths[0]) {
      filePath = result.filePaths[0];
    }
  } catch {
    // Ignore
  }

  if (!filePath || !fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return {
    path: filePath,
    dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
  };
}

function startQueueScheduler(): void {
  if (schedulerService) {
    schedulerService.stop();
  }
  schedulerService = new SchedulerService({
    getState: () => stateStore.getState(),
    updateState: (partial) => stateStore.updateState(partial),
    getTelemetrySnapshot: () => ffmpegEngine.getTelemetrySnapshot(),
    startBroadcast: (payload) => ffmpegEngine.startBroadcast(payload),
    onQueueUpdated: (payload) => {
      mainWindow?.webContents.send('queue:updated', payload);
    },
    onScheduleTick: (updated) => {
      mainWindow?.webContents.send('schedule:tick', updated);
    },
    onSlotTriggered: (launch) => {
      showNativeNotification(
        `Queue slot: ${launch.slot.label}`,
        `Starting "${launch.asset.name}" from the Smart Queue.`
      );
      mainWindow?.webContents.send('schedule:triggered');
    },
  });
  schedulerService.start(1000);
}

function startBackgroundScheduler(): void {
  if (scheduleInterval) clearInterval(scheduleInterval);

  scheduleInterval = setInterval(() => {
    const current = stateStore.getState();
    const sched = current.schedule;

    const evalResult = evaluateScheduleTick(sched, Date.now());

    if (evalResult.autoEndAction) {
      stateStore.updateState({ schedule: evalResult.updatedSchedule });
      mainWindow?.webContents.send('schedule:tick', evalResult.updatedSchedule);

      const snap = ffmpegEngine.getTelemetrySnapshot();
      if (snap.state === 'live' || snap.state === 'starting') {
        if (evalResult.autoEndAction === 'stop-stream') {
          showNativeNotification(
            'Scheduled Slot Completed',
            `Auto-stopping "${evalResult.autoEndSlotTitle || 'Scheduled Broadcast'}".`
          );
          ffmpegEngine.stopBroadcast(false);
        } else if (evalResult.autoEndAction === 'switch-to-brb') {
          showNativeNotification(
            'Scheduled Slot Completed',
            `Switching "${evalResult.autoEndSlotTitle || 'Scheduled Broadcast'}" to BRB Intermission.`
          );
          ffmpegEngine.toggleBrbSlate(true);
        }
      }
    }

    if (evalResult.triggerSlot || evalResult.triggerQuickTimer) {
      stateStore.updateState({ schedule: evalResult.updatedSchedule });
      mainWindow?.webContents.send('schedule:tick', evalResult.updatedSchedule);
      mainWindow?.webContents.send('schedule:triggered');

      const slotTitle = evalResult.triggerSlot?.title || 'Scheduled Broadcast';
      showNativeNotification(
        `Scheduled Broadcast: ${slotTitle}`,
        'Initiating automated local FFmpeg multi-stream pipeline now.'
      );

      const snap = ffmpegEngine.getTelemetrySnapshot();
      if (snap.state === 'idle' || snap.state === 'error') {
        const freshState = stateStore.getState();
        const { payload, metadataToSync, warmupSec } = resolveScheduledLaunchPayload(
          freshState,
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
      mainWindow?.webContents.send('schedule:tick', evalResult.updatedSchedule);
    }
  }, 1000);
}

function registerIpcHandlers(): void {
  const emitApiLog = (message: string, level: 'api' | 'warn' | 'error' = 'api') => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const entry: LogEntry = {
        id: `api-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString().slice(11, 23),
        level,
        message,
      };
      mainWindow.webContents.send('stream:log', entry);
    }
  };

  oauthServer.setLogCallback(emitApiLog);

  ipcMain.handle('system:health', () => {
    return ffmpegEngine.getSystemHealth();
  });

  ipcMain.handle('state:get', async () => {
    const state = stateStore.getState();
    if (state.playlist.length === 0) {
      const sampleCandidate = path.resolve(process.cwd(), 'sample.mp4');
      if (fs.existsSync(sampleCandidate)) {
        const probed = await ffmpegEngine.probeMediaFile(sampleCandidate);
        return stateStore.updateState({ playlist: [probed] });
      }
    }
    return state;
  });

  ipcMain.handle('state:save', (_event, partial: Partial<PersistedAppState>) => {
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
    return updated;
  });

  ipcMain.handle('dialog:selectVideos', async () => {
    return pickAndProbeVideos();
  });

  ipcMain.handle('dialog:selectImage', async () => {
    return pickThumbnailImage();
  });

  ipcMain.handle('dialog:selectBrbMedia', async (_event, type: 'video' | 'image') => {
    try {
      const dialogOpts: Electron.OpenDialogOptions =
        type === 'video'
          ? {
              title: 'Select BRB Intermission Video Loop (.mp4 / .mkv / .mov)',
              properties: ['openFile'],
              filters: [
                {
                  name: 'Video files (*.mp4, *.mkv, *.mov, *.webm)',
                  extensions: ['mp4', 'mkv', 'mov', 'webm', 'ts', 'flv'],
                },
              ],
            }
          : {
              title: 'Select BRB Intermission Image Card (.png / .jpg)',
              properties: ['openFile'],
              filters: [
                {
                  name: 'Image files (*.png, *.jpg, *.jpeg, *.webp)',
                  extensions: ['png', 'jpg', 'jpeg', 'webp'],
                },
              ],
            };
      const result = mainWindow
        ? await dialog.showOpenDialog(mainWindow, dialogOpts)
        : await dialog.showOpenDialog(dialogOpts);
      if (!result.canceled && result.filePaths[0]) {
        return {
          path: result.filePaths[0],
          name: path.basename(result.filePaths[0]),
        };
      }
    } catch {
      // Ignore
    }
    return null;
  });

  ipcMain.handle('media:probe', async (_event, filePaths: string[]) => {
    const results: MediaItem[] = [];
    for (const fp of filePaths) {
      if (fp && typeof fp === 'string') {
        const item = await ffmpegEngine.probeMediaFile(fp);
        results.push(item);
      }
    }
    return results;
  });

  ipcMain.handle('media:inspectUrl', async (_event, rawUrl: string) => {
    return inspectRemoteUrl(rawUrl);
  });

  ipcMain.handle(
    'media:importRemote',
    async (
      _event,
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
      }
    ) => {
      const health = ffmpegEngine.getSystemHealth();
      return importRemoteMediaEntries(payload, {
        probeMediaFile: (fp) => ffmpegEngine.probeMediaFile(fp),
        ffmpegPath: health.ffmpegPath,
        onProgress: (progress) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('media:remoteProgress', progress);
          }
        },
      });
    }
  );

  ipcMain.handle('media:clearCache', async () => {
    return clearRemoteMediaCache();
  });

  ipcMain.handle('media:ensureYtdlp', async () => {
    return ensureYtdlpInstalled();
  });

  ipcMain.handle(
    'stream:start',
    async (_event, payload: StartBroadcastPayload): Promise<StartBroadcastResponse> => {
      const current = stateStore.getState();
      const metadata = payload.metadata || current.metadata;
      const settings = payload.settings || current.settings;
      let activeDestinations = payload.destinations;
      let ytThumbBroadcastId = '';

      // Atomic Pre-Flight Pipeline Hook
      if (!payload.skipPreFlight && metadata?.enablePreFlightSync) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('stream:telemetry', {
            ...ffmpegEngine.getTelemetrySnapshot(),
            state: 'syncing_metadata',
          });
        }
        emitApiLog(
          `[Pre-Flight] State -> SYNCING_METADATA. Pushing title, description, privacy, tags & thumbnail...`,
          'api'
        );

        // 1. Renew OAuth tokens if needed before broadcast
        const accounts = { ...current.accounts };
        for (const prov of ['youtube', 'twitch'] as OAuthProvider[]) {
          if (accounts[prov]?.connected) {
            accounts[prov] = await oauthServer.refreshAccountToken(
              prov,
              accounts[prov],
              current.oauthCredentials
            );
          }
        }

        // 2. Sync metadata & discover stream keys
        const preFlight = await executePreFlightMetadataSync(
          metadata,
          activeDestinations,
          accounts,
          current.oauthCredentials,
          { onApiLog: emitApiLog }
        );

        if (preFlight.updatedDestinations) {
          activeDestinations = preFlight.updatedDestinations;
        }

        const ytPre = preFlight.platformResults.find((r) => r.platform === 'youtube');
        if (ytPre?.ok && ytPre.broadcastId && ytPre.endpoint !== 'Manual RTMP Passthrough') {
          ytThumbBroadcastId = ytPre.broadcastId;
        }

        stateStore.updateState({
          accounts,
          destinations: activeDestinations,
          metadata,
          settings,
        });

        if (preFlight.requiresFallbackConfirmation) {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('stream:telemetry', {
              ...ffmpegEngine.getTelemetrySnapshot(),
              state: 'idle',
            });
          }
          return {
            ok: false,
            preFlightFailedPrompt: true,
            preFlightWarning:
              preFlight.warningMessage || 'API sync failed. Fall back to manual RTMP stream?',
            preFlightResult: preFlight,
          };
        }
      }

      const storedState = stateStore.getState();
      const resolvedLayoutProfile =
        payload.layoutProfile ||
        storedState.layoutProfiles?.find((p) => p.id === storedState.activeLayoutProfileId) ||
        storedState.layoutProfiles?.[0];

      stateStore.updateState({
        playlist: payload.playlist,
        playlistMode: payload.playlistMode,
        bufferGuard: payload.bufferGuard,
        destinations: activeDestinations,
        metadata,
        settings,
      });

      const startRes = await ffmpegEngine.startBroadcast({
        ...payload,
        destinations: activeDestinations,
        metadata,
        settings,
        layoutProfile: resolvedLayoutProfile,
      });

      // YouTube may reset a stream-key broadcast's thumbnail when it transitions to `live`,
      // so re-apply the custom thumbnail once the broadcast is actually live.
      if (startRes?.ok && ytThumbBroadcastId && (metadata.thumbnailDataUrl || metadata.thumbnailPath)) {
        const ytAcc = stateStore.getState().accounts.youtube;
        const token = ytAcc?.connected ? decryptTokenPayload(ytAcc.encryptedTokenBlob) : null;
        if (token?.accessToken && !token.accessToken.startsWith('youtube_access_')) {
          void reapplyYouTubeThumbnailWhenLive(token.accessToken, ytThumbBroadcastId, metadata, {
            onApiLog: emitApiLog,
            isCancelled: () => {
              const s = ffmpegEngine.getTelemetrySnapshot().state;
              return s === 'idle' || s === 'error';
            },
          }).catch(() => {});
        }
      }

      return startRes;
    }
  );

  ipcMain.handle('stream:stop', async (_event, force: boolean) => {
    return ffmpegEngine.stopBroadcast(force);
  });

  ipcMain.handle('stream:toggleBrb', async (_event, active: boolean) => {
    return ffmpegEngine.toggleBrbSlate(Boolean(active));
  });

  ipcMain.handle('stream:updateLayout', async (_event, layoutProfile: SceneLayoutProfile) => {
    return ffmpegEngine.updateLiveSceneLayout(layoutProfile);
  });

  ipcMain.handle(
    'stream:previewCommand',
    (
      _event,
      payload: {
        filePath: string;
        destinations: StreamDestination[];
        settings?: GlobalEngineSettings;
        bufferGuard?: boolean;
        layoutProfile?: SceneLayoutProfile;
      }
    ) => {
      const { displayCommand } = buildFfmpegMultiStreamCommand(
        payload.filePath || '/path/to/video.mp4',
        payload.destinations || [],
        {
          maskKeys: true,
          bufferGuard: payload.bufferGuard ?? false,
          settings: payload.settings || stateStore.getState().settings,
          layoutProfile: payload.layoutProfile,
          availableEncoders: ffmpegEngine.getAvailableEncoders(),
          supportsDrawtext: ffmpegEngine.supportsDrawtextFilter(),
        }
      );
      return displayCommand;
    }
  );

  ipcMain.handle('schedule:configure', (_event, schedule: ScheduleConfig) => {
    const normalized = normalizeScheduleConfig(schedule, Date.now());
    stateStore.updateState({ schedule: normalized });
    return normalized;
  });

  // OAuth 2.0 Loopback Handlers
  ipcMain.handle('oauth:start', async (_event, provider: OAuthProvider) => {
    const state = stateStore.getState();
    const dest = state.destinations.find((d) => d.platform === provider);
    const res = await oauthServer.startHandshake(
      provider,
      state.oauthCredentials,
      dest?.streamKey || '',
      (connectedAccount) => {
        const latest = stateStore.getState();
        const updatedAccounts = {
          ...latest.accounts,
          [provider]: connectedAccount,
        };
        const updatedDestinations = latest.destinations.map((d) => {
          if (d.platform === provider && connectedAccount.autoDiscoveredStreamKey && !d.streamKey) {
            return { ...d, streamKey: connectedAccount.autoDiscoveredStreamKey };
          }
          return d;
        });
        stateStore.updateState({
          accounts: updatedAccounts,
          destinations: updatedDestinations,
        });
        mainWindow?.webContents.send('oauth:updated', updatedAccounts);
        mainWindow?.webContents.send('auth:state-updated', updatedAccounts);
      }
    );
    return res;
  });

  ipcMain.handle(
    'oauth:connectToken',
    async (
      _event,
      payload: {
        provider: OAuthProvider;
        accessToken: string;
        refreshToken?: string;
        clientId?: string;
      }
    ) => {
      const state = stateStore.getState();
      const dest = state.destinations.find((d) => d.platform === payload.provider);
      const res = await oauthServer.connectWithDirectAccessToken({
        ...payload,
        clientId:
          payload.clientId ||
          (payload.provider === 'twitch' ? state.oauthCredentials.twitchClientId : undefined),
        existingStreamKey: dest?.streamKey || '',
      });

      if (res.ok && res.account) {
        const latest = stateStore.getState();
        const updatedAccounts = {
          ...latest.accounts,
          [payload.provider]: res.account,
        };
        const updatedDestinations = latest.destinations.map((d) => {
          if (d.platform === payload.provider) {
            return {
              ...d,
              rtmpUrl: res.discoveredRtmpUrl || d.rtmpUrl,
              streamKey: res.discoveredStreamKey || d.streamKey,
            };
          }
          return d;
        });
        const updatedCredentials =
          payload.provider === 'twitch' && res.discoveredClientId
            ? { ...latest.oauthCredentials, twitchClientId: res.discoveredClientId }
            : latest.oauthCredentials;

        stateStore.updateState({
          accounts: updatedAccounts,
          destinations: updatedDestinations,
          oauthCredentials: updatedCredentials,
        });
        mainWindow?.webContents.send('oauth:updated', updatedAccounts);
        mainWindow?.webContents.send('auth:state-updated', updatedAccounts);
      }

      return res;
    }
  );

  ipcMain.handle('oauth:disconnect', (_event, provider: OAuthProvider) => {
    const state = stateStore.getState();
    const updatedAccounts = {
      ...state.accounts,
      [provider]: { ...DEFAULT_ACCOUNTS[provider] },
    };
    stateStore.updateState({ accounts: updatedAccounts });
    mainWindow?.webContents.send('oauth:updated', updatedAccounts);
    mainWindow?.webContents.send('auth:state-updated', updatedAccounts);
    return updatedAccounts;
  });

  ipcMain.handle('oauth:refresh', async (_event, provider: OAuthProvider) => {
    const state = stateStore.getState();
    const existing = state.accounts[provider];
    if (!existing) return { ok: false, error: 'Account not found' };
    const refreshed = await oauthServer.refreshAccountToken(
      provider,
      existing,
      state.oauthCredentials
    );
    const updatedAccounts = {
      ...state.accounts,
      [provider]: refreshed,
    };
    stateStore.updateState({ accounts: updatedAccounts });
    mainWindow?.webContents.send('oauth:updated', updatedAccounts);
    mainWindow?.webContents.send('auth:state-updated', updatedAccounts);
    return { ok: true, account: refreshed };
  });

  ipcMain.handle('metadata:sync', async (_event, metadata: BroadcastMetadata) => {
    const state = stateStore.getState();
    stateStore.updateState({ metadata });
    return executePreFlightMetadataSync(
      metadata,
      state.destinations,
      state.accounts,
      state.oauthCredentials,
      { onApiLog: emitApiLog }
    );
  });

  ipcMain.handle('twitch:searchCategories', async (_event, query: string) => {
    const state = stateStore.getState();
    return searchTwitchCategoriesCatalog(
      query,
      state.accounts.twitch,
      state.oauthCredentials
    );
  });

  const stopPostStreamPowerCountdown = (notifyCancel = false) => {
    if (postStreamPowerInterval) {
      clearInterval(postStreamPowerInterval);
      postStreamPowerInterval = null;
    }
    if (postStreamCountdownState.active) {
      postStreamCountdownState = {
        ...postStreamCountdownState,
        active: false,
        remainingSec: 0,
      };
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('power:countdown', postStreamCountdownState);
      }
      if (notifyCancel) {
        emitApiLog(
          '[Power Manager] Post-stream Auto Sleep / Auto Shut Down countdown cancelled by user.',
          'api'
        );
      }
    }
  };

  const triggerSystemPowerAction = (action: PostStreamPowerAction) => {
    stopPostStreamPowerCountdown(false);
    const res = executeSystemPowerAction(action, {
      onLog: emitApiLog,
      onQuitApp: () => {
        isQuitting = true;
        app.quit();
      },
    });
    return { ok: res.ok, error: res.error };
  };

  ipcMain.handle('power:cancelCountdown', () => {
    stopPostStreamPowerCountdown(true);
    return { ok: true };
  });

  ipcMain.handle('power:executeNow', (_event, action: PostStreamPowerAction) => {
    return triggerSystemPowerAction(action);
  });

  ipcMain.handle('app:quit', async () => {
    isQuitting = true;
    await ffmpegEngine.stopBroadcast(false);
    app.quit();
    return { ok: true };
  });

  ipcMain.handle('window:toggleFullscreen', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, isFullScreen: false };
    }
    const nextState = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(nextState);
    return { ok: true, isFullScreen: mainWindow.isFullScreen() };
  });

  ipcMain.handle('window:getState', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { isFullScreen: false, isMaximized: false };
    }
    return {
      isFullScreen: mainWindow.isFullScreen(),
      isMaximized: mainWindow.isMaximized(),
    };
  });

  ipcMain.handle('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize();
    }
    return { ok: true };
  });

  ipcMain.handle('config:export', async () => {
    try {
      const saveOpts: Electron.SaveDialogOptions = {
        title: 'Export LocalStreamer Studio Configuration Backup',
        defaultPath: `localstreamer-backup-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: 'JSON Backup (*.json)', extensions: ['json'] }],
      };
      const result = mainWindow
        ? await dialog.showSaveDialog(mainWindow, saveOpts)
        : await dialog.showSaveDialog(saveOpts);
      if (result.canceled || !result.filePath) {
        return { ok: false };
      }
      const state = stateStore.getState();
      const safeExport = {
        version: '1.1.0',
        exportedAt: new Date().toISOString(),
        playlistMode: state.playlistMode,
        bufferGuard: state.bufferGuard,
        destinations: state.destinations,
        metadata: state.metadata,
        metadataPresets: state.metadataPresets,
        settings: state.settings,
        layoutProfiles: state.layoutProfiles,
        activeLayoutProfileId: state.activeLayoutProfileId,
      };
      fs.writeFileSync(result.filePath, JSON.stringify(safeExport, null, 2), 'utf-8');
      return { ok: true, path: result.filePath };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to export configuration' };
    }
  });

  ipcMain.handle('config:import', async () => {
    try {
      const openOpts: Electron.OpenDialogOptions = {
        title: 'Import LocalStreamer Studio Configuration Backup',
        properties: ['openFile'],
        filters: [{ name: 'JSON Backup (*.json)', extensions: ['json'] }],
      };
      const result = mainWindow
        ? await dialog.showOpenDialog(mainWindow, openOpts)
        : await dialog.showOpenDialog(openOpts);
      if (result.canceled || !result.filePaths[0]) {
        return { ok: false };
      }
      const raw = fs.readFileSync(result.filePaths[0], 'utf-8');
      const parsed = JSON.parse(raw);
      const patch: Partial<PersistedAppState> = {};
      if (Array.isArray(parsed.destinations)) patch.destinations = parsed.destinations;
      if (parsed.metadata && typeof parsed.metadata === 'object') patch.metadata = parsed.metadata;
      if (Array.isArray(parsed.metadataPresets)) patch.metadataPresets = parsed.metadataPresets;
      if (parsed.settings && typeof parsed.settings === 'object') patch.settings = parsed.settings;
      if (parsed.playlistMode) patch.playlistMode = parsed.playlistMode;
      if (Array.isArray(parsed.layoutProfiles)) patch.layoutProfiles = parsed.layoutProfiles;
      if (parsed.activeLayoutProfileId) patch.activeLayoutProfileId = parsed.activeLayoutProfileId;
      const updated = stateStore.updateState(patch);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('state:updated', updated);
      }
      return { ok: true, state: updated };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Invalid backup JSON file' };
    }
  });

  // Multi-Platform Chat Aggregator Bus IPC Handlers
  ipcMain.handle(
    'chat:start',
    (
      _event,
      config: { twitchChannel?: string; youtubeLiveChatId?: string; steamBroadcastId?: string }
    ) => {
      const state = stateStore.getState();
      const ytToken = state.accounts.youtube?.connected
        ? decryptTokenPayload(state.accounts.youtube.encryptedTokenBlob)?.accessToken
        : undefined;
      return chatAggregator.start({
        ...config,
        youtubeAccessToken: ytToken,
      });
    }
  );

  ipcMain.handle('chat:stop', () => {
    return chatAggregator.stop();
  });

  ipcMain.handle('chat:status', () => {
    return chatAggregator.getStatus();
  });

  ipcMain.handle(
    'chat:sendSimulated',
    (
      _event,
      payload: { platform: ChatPlatformOrigin; username?: string; message: string }
    ) => {
      return chatAggregator.injectCustomMessage(payload);
    }
  );

  chatAggregator.on('message', (msg: UnifiedChatMessage) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('chat:message', msg);
    }
  });

  chatAggregator.on('status', (status: ChatAggregatorStatus) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('chat:status', status);
    }
  });

  // Forward real-time telemetry, logs, and session records from FfmpegEngine to Renderer
  ffmpegEngine.on('telemetry', (snapshot: TelemetrySnapshot) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('stream:telemetry', snapshot);
    }
  });

  ffmpegEngine.on('log', (entry: LogEntry) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('stream:log', entry);
    }
  });

  ffmpegEngine.on('previewFrame', (payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ffmpeg:preview-frame', payload);
    }
  });

  ffmpegEngine.on('audioLevels', (payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ffmpeg:audio-levels', payload);
    }
  });

  ffmpegEngine.on('sessionCompleted', (record: BroadcastSessionRecord) => {
    stateStore.appendSessionRecord(record);
  });

  ffmpegEngine.on('eof', ({ lastFile }: { lastFile: string }) => {
    const currentSettings = stateStore.getState().settings;
    const action: PostStreamPowerAction = currentSettings.postStreamAction || 'none';
    const delaySec = Math.max(5, Math.min(600, Number(currentSettings.postStreamDelaySec) || 60));

    if (action === 'none') {
      showNativeNotification(
        'Broadcast Completed (EOF)',
        `Finished streaming "${lastFile}". All RTMP connections closed cleanly.`
      );
      return;
    }

    const actionLabel =
      action === 'sleep'
        ? 'System Sleep / Suspend'
        : action === 'shutdown'
          ? 'System Shut Down'
          : 'Quit LocalStreamer Studio';

    showNativeNotification(
      `Broadcast Finished — ${actionLabel} in ${delaySec}s`,
      `Finished "${lastFile}". Open LocalStreamer to cancel if you are still using your computer.`
    );
    emitApiLog(
      `[Power Manager] Broadcast reached EOF ("${lastFile}"). Initiating ${delaySec}s grace countdown before ${actionLabel}...`,
      'api'
    );

    stopPostStreamPowerCountdown(false);
    postStreamCountdownState = {
      active: true,
      action,
      remainingSec: delaySec,
      totalDelaySec: delaySec,
      lastFile,
    };

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.webContents.send('power:countdown', postStreamCountdownState);
    }

    postStreamPowerInterval = setInterval(() => {
      if (!postStreamCountdownState.active) {
        if (postStreamPowerInterval) clearInterval(postStreamPowerInterval);
        postStreamPowerInterval = null;
        return;
      }

      const nextRem = postStreamCountdownState.remainingSec - 1;
      if (nextRem <= 0) {
        triggerSystemPowerAction(action);
        return;
      }

      postStreamCountdownState = {
        ...postStreamCountdownState,
        remainingSec: nextRem,
      };
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('power:countdown', postStreamCountdownState);
      }
    }, 1000);
  });
}

async function createMainWindow(): Promise<void> {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  const { width: workWidth, height: workHeight } = screen.getPrimaryDisplay().workAreaSize;
  const initialWidth = Math.min(1480, workWidth);
  const initialHeight = Math.min(940, workHeight);
  const minWidth = Math.min(1120, Math.max(800, workWidth));
  const minHeight = Math.min(700, Math.max(540, workHeight));

  mainWindow = new BrowserWindow({
    width: initialWidth,
    height: initialHeight,
    minWidth,
    minHeight,
    backgroundColor: '#090b10',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    title: 'LocalStreamer Studio — Multi-Target FFmpeg Broadcast Suite',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (workWidth <= 1366 && workHeight <= 820) {
    mainWindow.maximize();
  }

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    await mainWindow.loadURL(devServerUrl);
  } else {
    await mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('close', (event) => {
    const snap = ffmpegEngine.getTelemetrySnapshot();
    if (!isQuitting && (snap.state === 'live' || snap.state === 'starting') && tray) {
      event.preventDefault();
      mainWindow?.hide();
      showNativeNotification(
        'LocalStreamer Minimized to Tray',
        'Active broadcast continues running in the background.'
      );
    }
  });
}

app.whenReady().then(async () => {
  stateStore = new LocalStateStore(app.getPath('userData'));
  createApplicationMenu();
  createSystemTray();
  registerIpcHandlers();
  startBackgroundScheduler();
  startQueueScheduler();
  await createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else {
      mainWindow?.show();
    }
  });
});

app.on('before-quit', async () => {
  isQuitting = true;
  if (scheduleInterval) clearInterval(scheduleInterval);
  if (schedulerService) schedulerService.stop();
  if (postStreamPowerInterval) clearInterval(postStreamPowerInterval);
  oauthServer.stopServer();
  await ffmpegEngine.stopBroadcast(false);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
