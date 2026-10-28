import { contextBridge, ipcRenderer, webUtils } from 'electron';
import {
  ElectronBridgeAPI,
  LogEntry,
  PersistedAppState,
  ScheduleConfig,
  StartBroadcastPayload,
  StreamDestination,
  TelemetrySnapshot,
} from './types';

const api: ElectronBridgeAPI & { getFilePathForDroppedFile: (file: File) => string } = {
  getSystemHealth: () => ipcRenderer.invoke('system:health'),
  getPersistedState: () => ipcRenderer.invoke('state:get'),
  savePersistedState: (partial: Partial<PersistedAppState>) => ipcRenderer.invoke('state:save', partial),
  selectVideoFiles: () => ipcRenderer.invoke('dialog:selectVideos'),
  probeFiles: (filePaths: string[]) => ipcRenderer.invoke('media:probe', filePaths),
  startBroadcast: (payload: StartBroadcastPayload) => ipcRenderer.invoke('stream:start', payload),
  stopBroadcast: (force?: boolean) => ipcRenderer.invoke('stream:stop', Boolean(force)),
  getCommandPreview: (payload: { filePath: string; destinations: StreamDestination[] }) =>
    ipcRenderer.invoke('stream:previewCommand', payload),
  configureSchedule: (schedule: ScheduleConfig) => ipcRenderer.invoke('schedule:configure', schedule),

  onTelemetry: (callback: (snapshot: TelemetrySnapshot) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, snapshot: TelemetrySnapshot) => callback(snapshot);
    ipcRenderer.on('stream:telemetry', handler);
    return () => ipcRenderer.removeListener('stream:telemetry', handler);
  },

  onLog: (callback: (entry: LogEntry) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, entry: LogEntry) => callback(entry);
    ipcRenderer.on('stream:log', handler);
    return () => ipcRenderer.removeListener('stream:log', handler);
  },

  onScheduleTick: (callback: (schedule: ScheduleConfig) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, schedule: ScheduleConfig) => callback(schedule);
    ipcRenderer.on('schedule:tick', handler);
    return () => ipcRenderer.removeListener('schedule:tick', handler);
  },

  onScheduleTriggered: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('schedule:triggered', handler);
    return () => ipcRenderer.removeListener('schedule:triggered', handler);
  },

  getFilePathForDroppedFile: (file: File): string => {
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        return webUtils.getPathForFile(file);
      }
    } catch {
      // Fallback for legacy File.path property
    }
    return (file as any).path || '';
  },
};

contextBridge.exposeInMainWorld('streamerAPI', api);
