import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  Tray,
} from 'electron';
import fs from 'fs';
import path from 'path';
import { FfmpegEngine } from './ffmpegEngine';
import { LocalStateStore } from './storage';
import { buildFfmpegMultiStreamCommand } from './telemetryParser';
import {
  LogEntry,
  MediaItem,
  PersistedAppState,
  ScheduleConfig,
  StartBroadcastPayload,
  StreamDestination,
  TelemetrySnapshot,
} from './types';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let scheduleInterval: NodeJS.Timeout | null = null;

const ffmpegEngine = new FfmpegEngine();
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
    tray.setToolTip('LocalStreamer — Multi-Target FFmpeg Broadcast Engine');

    const updateTrayMenu = () => {
      const snap = ffmpegEngine.getTelemetrySnapshot();
      const contextMenu = Menu.buildFromTemplate([
        {
          label: `Status: ${snap.state.toUpperCase()}`,
          enabled: false,
        },
        { type: 'separator' },
        {
          label: 'Show LocalStreamer Console',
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

function startBackgroundScheduler(): void {
  if (scheduleInterval) clearInterval(scheduleInterval);

  scheduleInterval = setInterval(() => {
    const current = stateStore.getState();
    const sched = current.schedule;

    if (!sched.enabled || !sched.targetIsoTime) {
      return;
    }

    const targetMs = new Date(sched.targetIsoTime).getTime();
    if (Number.isNaN(targetMs)) return;

    const nowMs = Date.now();
    const diffSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));

    const updatedSchedule: ScheduleConfig = {
      ...sched,
      remainingSec: diffSec,
    };

    if (diffSec <= 0 && !sched.triggered) {
      updatedSchedule.enabled = false;
      updatedSchedule.triggered = true;
      updatedSchedule.remainingSec = 0;

      stateStore.updateState({ schedule: updatedSchedule });
      mainWindow?.webContents.send('schedule:tick', updatedSchedule);
      mainWindow?.webContents.send('schedule:triggered');

      showNativeNotification(
        'Scheduled Broadcast Triggered',
        'Initiating automated local FFmpeg multi-stream pipeline now.'
      );

      const snap = ffmpegEngine.getTelemetrySnapshot();
      if (snap.state === 'idle' || snap.state === 'error') {
        const freshState = stateStore.getState();
        ffmpegEngine.startBroadcast({
          playlist: freshState.playlist,
          playlistMode: freshState.playlistMode,
          destinations: freshState.destinations,
          startIndex: 0,
        });
      }
      return;
    }

    stateStore.updateState({ schedule: updatedSchedule });
    mainWindow?.webContents.send('schedule:tick', updatedSchedule);
  }, 1000);
}

function registerIpcHandlers(): void {
  ipcMain.handle('system:health', () => {
    return ffmpegEngine.getSystemHealth();
  });

  ipcMain.handle('state:get', async () => {
    const state = stateStore.getState();
    // Auto-seed sample.mp4 on first launch if playlist is empty and sample.mp4 exists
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
    return stateStore.updateState(partial);
  });

  ipcMain.handle('dialog:selectVideos', async () => {
    return pickAndProbeVideos();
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

  ipcMain.handle('stream:start', (_event, payload: StartBroadcastPayload) => {
    stateStore.updateState({
      playlist: payload.playlist,
      playlistMode: payload.playlistMode,
      destinations: payload.destinations,
    });
    return ffmpegEngine.startBroadcast(payload);
  });

  ipcMain.handle('stream:stop', async (_event, force: boolean) => {
    return ffmpegEngine.stopBroadcast(force);
  });

  ipcMain.handle(
    'stream:previewCommand',
    (_event, payload: { filePath: string; destinations: StreamDestination[] }) => {
      const { displayCommand } = buildFfmpegMultiStreamCommand(
        payload.filePath || '/path/to/video.mp4',
        payload.destinations || [],
        { maskKeys: true }
      );
      return displayCommand;
    }
  );

  ipcMain.handle('schedule:configure', (_event, schedule: ScheduleConfig) => {
    let remainingSec: number | null = null;
    if (schedule.enabled && schedule.targetIsoTime) {
      const diff = Math.ceil((new Date(schedule.targetIsoTime).getTime() - Date.now()) / 1000);
      remainingSec = Math.max(0, diff);
    }
    const normalized: ScheduleConfig = {
      ...schedule,
      remainingSec,
      triggered: false,
    };
    stateStore.updateState({ schedule: normalized });
    return normalized;
  });

  // Forward real-time telemetry and logs from FfmpegEngine to Renderer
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

  ffmpegEngine.on('eof', ({ lastFile }: { lastFile: string }) => {
    showNativeNotification(
      'Broadcast Completed (EOF)',
      `Finished streaming "${lastFile}". All RTMP connections closed cleanly.`
    );
  });
}

async function createMainWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#090b10',
    title: 'LocalStreamer — Multi-Target FFmpeg Broadcast Console',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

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
  await ffmpegEngine.stopBroadcast(false);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
