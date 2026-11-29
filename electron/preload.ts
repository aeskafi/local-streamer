import { contextBridge, ipcRenderer, webUtils } from 'electron';
import {
  AudioLevelsPayload,
  BroadcastMetadata,
  ChatAggregatorStatus,
  ChatPlatformOrigin,
  ConnectedAccount,
  ElectronBridgeAPI,
  GlobalEngineSettings,
  LibraryAsset,
  LogEntry,
  OAuthProvider,
  PersistedAppState,
  PostStreamCountdownPayload,
  PostStreamPowerAction,
  PreviewFramePayload,
  RemoteMediaImportProgress,
  SceneLayoutProfile,
  ScheduleConfig,
  SmartQueueState,
  StartBroadcastPayload,
  StreamDestination,
  TelemetrySnapshot,
  UnifiedChatMessage,
} from './types';

const api: ElectronBridgeAPI & { getFilePathForDroppedFile: (file: File) => string } = {
  getSystemHealth: () => ipcRenderer.invoke('system:health'),
  getPersistedState: () => ipcRenderer.invoke('state:get'),
  savePersistedState: (partial: Partial<PersistedAppState>) => ipcRenderer.invoke('state:save', partial),
  selectVideoFiles: () => ipcRenderer.invoke('dialog:selectVideos'),
  selectImageFile: () => ipcRenderer.invoke('dialog:selectImage'),
  selectBrbMediaFile: (type: 'video' | 'image') => ipcRenderer.invoke('dialog:selectBrbMedia', type),
  probeFiles: (filePaths: string[]) => ipcRenderer.invoke('media:probe', filePaths),
  inspectRemoteUrl: (url: string) => ipcRenderer.invoke('media:inspectUrl', url),
  importRemoteMedia: (payload: {
    entries: Array<{
      url: string;
      title?: string;
      youtubeVideoId?: string;
      youtubePlaylistId?: string;
      thumbnailUrl?: string;
      durationSec?: number;
    }>;
    mode?: 'cache' | 'direct';
  }) => ipcRenderer.invoke('media:importRemote', payload),
  clearRemoteMediaCache: () => ipcRenderer.invoke('media:clearCache'),
  ensureYtdlp: () => ipcRenderer.invoke('media:ensureYtdlp'),
  onRemoteMediaProgress: (callback: (progress: RemoteMediaImportProgress) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      progress: RemoteMediaImportProgress
    ) => callback(progress);
    ipcRenderer.on('media:remoteProgress', handler);
    return () => ipcRenderer.removeListener('media:remoteProgress', handler);
  },
  startBroadcast: (payload: StartBroadcastPayload) => ipcRenderer.invoke('stream:start', payload),
  stopBroadcast: (force?: boolean) => ipcRenderer.invoke('stream:stop', Boolean(force)),
  toggleBrbSlate: (active: boolean) => ipcRenderer.invoke('stream:toggleBrb', Boolean(active)),
  updateLiveSceneLayout: (layoutProfile: SceneLayoutProfile) =>
    ipcRenderer.invoke('stream:updateLayout', layoutProfile),
  getCommandPreview: (payload: {
    filePath: string;
    destinations: StreamDestination[];
    settings?: GlobalEngineSettings;
    bufferGuard?: boolean;
    layoutProfile?: SceneLayoutProfile;
  }) => ipcRenderer.invoke('stream:previewCommand', payload),
  configureSchedule: (schedule: ScheduleConfig) => ipcRenderer.invoke('schedule:configure', schedule),

  // OAuth 2.0 & Accounts
  startOAuthFlow: (provider: OAuthProvider) => ipcRenderer.invoke('oauth:start', provider),
  connectWithAccessToken: (payload: {
    provider: OAuthProvider;
    accessToken: string;
    refreshToken?: string;
    clientId?: string;
  }) => ipcRenderer.invoke('oauth:connectToken', payload),
  disconnectOAuthAccount: (provider: OAuthProvider) => ipcRenderer.invoke('oauth:disconnect', provider),
  refreshOAuthToken: (provider: OAuthProvider) => ipcRenderer.invoke('oauth:refresh', provider),

  // Pre-Flight & Metadata
  syncBroadcastMetadata: (metadata: BroadcastMetadata) => ipcRenderer.invoke('metadata:sync', metadata),
  searchTwitchCategories: (query: string) => ipcRenderer.invoke('twitch:searchCategories', query),

  // Post-Stream Power Management (Auto Sleep / Auto Shut Down)
  cancelPostStreamPowerAction: () => ipcRenderer.invoke('power:cancelCountdown'),
  executePowerActionNow: (action: PostStreamPowerAction) => ipcRenderer.invoke('power:executeNow', action),

  // Window & Application Lifecycle (Fullscreen, Minimize, Backup/Restore, Quit)
  quitApplication: () => ipcRenderer.invoke('app:quit'),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggleFullscreen'),
  getWindowState: () => ipcRenderer.invoke('window:getState'),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  exportConfigBundle: () => ipcRenderer.invoke('config:export'),
  importConfigBundle: () => ipcRenderer.invoke('config:import'),

  // Multi-Platform Chat Aggregator Bus
  startChatAggregator: (config?: {
    twitchChannel?: string;
    youtubeUrlOrId?: string;
    youtubeBroadcastId?: string;
    youtubeLiveChatId?: string;
    steamBroadcastId?: string;
    enableDemoPulse?: boolean;
  }) => ipcRenderer.invoke('chat:start', config),
  stopChatAggregator: () => ipcRenderer.invoke('chat:stop'),
  getChatStatus: () => ipcRenderer.invoke('chat:status'),
  sendSimulatedChatMessage: (payload: {
    platform: ChatPlatformOrigin;
    username?: string;
    message: string;
  }) => ipcRenderer.invoke('chat:sendSimulated', payload),
  onChatMessage: (callback: (msg: UnifiedChatMessage) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, msg: UnifiedChatMessage) => callback(msg);
    ipcRenderer.on('chat:message', handler);
    return () => ipcRenderer.removeListener('chat:message', handler);
  },
  onChatStatus: (callback: (status: ChatAggregatorStatus) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, status: ChatAggregatorStatus) =>
      callback(status);
    ipcRenderer.on('chat:status', handler);
    return () => ipcRenderer.removeListener('chat:status', handler);
  },

  // Subscriptions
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

  onQueueUpdated: (
    callback: (payload: { smartQueue: SmartQueueState; library: LibraryAsset[] }) => void
  ) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: { smartQueue: SmartQueueState; library: LibraryAsset[] }
    ) => callback(payload);
    ipcRenderer.on('queue:updated', handler);
    return () => ipcRenderer.removeListener('queue:updated', handler);
  },
  onScheduleTriggered: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('schedule:triggered', handler);
    return () => ipcRenderer.removeListener('schedule:triggered', handler);
  },

  onOAuthUpdated: (callback: (accounts: Record<OAuthProvider, ConnectedAccount>) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      accounts: Record<OAuthProvider, ConnectedAccount>
    ) => callback(accounts);
    ipcRenderer.on('oauth:updated', handler);
    return () => ipcRenderer.removeListener('oauth:updated', handler);
  },

  onAuthStateUpdated: (callback: (accounts: Record<OAuthProvider, ConnectedAccount>) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      accounts: Record<OAuthProvider, ConnectedAccount>
    ) => callback(accounts);
    ipcRenderer.on('auth:state-updated', handler);
    return () => ipcRenderer.removeListener('auth:state-updated', handler);
  },

  onPreviewFrame: (callback: (payload: PreviewFramePayload) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: PreviewFramePayload) =>
      callback(payload);
    ipcRenderer.on('ffmpeg:preview-frame', handler);
    return () => ipcRenderer.removeListener('ffmpeg:preview-frame', handler);
  },

  onAudioLevels: (callback: (payload: AudioLevelsPayload) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: AudioLevelsPayload) =>
      callback(payload);
    ipcRenderer.on('ffmpeg:audio-levels', handler);
    return () => ipcRenderer.removeListener('ffmpeg:audio-levels', handler);
  },

  onPostStreamPowerCountdown: (callback: (payload: PostStreamCountdownPayload) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: PostStreamCountdownPayload) =>
      callback(payload);
    ipcRenderer.on('power:countdown', handler);
    return () => ipcRenderer.removeListener('power:countdown', handler);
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
