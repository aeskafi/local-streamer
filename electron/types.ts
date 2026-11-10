export type BinarySource = 'system' | 'bundled' | 'missing';

export type StudioNavTab =
  | 'studio'
  | 'broadcast-hub'
  | 'integrations'
  | 'analytics'
  | 'settings';

export type ControlRoomTab =
  | 'stream-details'
  | 'stream-settings'
  | 'media-queue'
  | 'stream-health';

export interface SystemHealthInfo {
  ffmpegAvailable: boolean;
  ffmpegPath: string | null;
  ffmpegSource: BinarySource;
  ffmpegVersion: string;
  availableEncoders?: string[];
  ffprobeAvailable: boolean;
  ffprobePath: string | null;
  ffprobeSource: BinarySource;
  cpuUsagePercent: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  platform: string;
  arch: string;
}

export type PlaylistMode = 'single' | 'sequential' | 'loop';

export interface MediaItem {
  id: string;
  name: string;
  path: string;
  sizeBytes: number;
  format: string;
  videoCodec: string;
  audioCodec: string;
  audioStreamIndex?: number;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  bitrateKbps: number;
  probed: boolean;
  error?: string;
}

export type DestinationPlatform = 'youtube' | 'twitch' | 'kick' | 'custom';
export type DestinationStatus = 'idle' | 'connecting' | 'active' | 'dropped';

export interface StreamDestination {
  id: string;
  platform: DestinationPlatform;
  name: string;
  rtmpUrl: string;
  streamKey: string;
  enabled: boolean;
  status: DestinationStatus;
}

export interface ScheduleConfig {
  enabled: boolean;
  targetIsoTime: string | null;
  remainingSec: number | null;
  triggered: boolean;
}

export type StreamState =
  | 'idle'
  | 'syncing_metadata'
  | 'starting'
  | 'live'
  | 'stopping'
  | 'error';

export interface AudioVuLevels {
  leftDb: number; // -60 to 0 dBFS
  rightDb: number; // -60 to 0 dBFS
  peakDb: number;
}

export interface AudioLevelsPayload {
  left: number; // -60 to 0 dBFS
  right: number; // -60 to 0 dBFS
  peakLeft: number;
  peakRight: number;
  timestamp: number;
}

export interface PreviewFramePayload {
  frameDataUrl: string;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  timestamp: number;
}

export type NetworkStabilityStatus = 'excellent' | 'good' | 'degraded' | 'offline';

export interface NetworkHealthMetrics {
  rttMs: number;
  packetLossPercent: number;
  jitterMs: number;
  stability: NetworkStabilityStatus;
}

export interface TelemetrySnapshot {
  state: StreamState;
  currentFileIndex: number;
  currentFileName: string | null;
  currentFilePath: string | null;
  outTimeMs: number;
  outTimeFormatted: string;
  totalDurationSec: number;
  progressPercent: number;
  fps: number;
  bitrateKbps: number;
  speed: number;
  frame: number;
  droppedFrames: number;
  startedAt: number | null;
  activeCommand: string | null;
  destinations: Record<string, DestinationStatus>;
  previewFrameBase64?: string | null;
  sourceWidth?: number;
  sourceHeight?: number;
  audioVu?: AudioVuLevels;
  networkHealth?: NetworkHealthMetrics;
  brbActive?: boolean;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'stderr' | 'warn' | 'error' | 'cmd' | 'api';
  message: string;
}

// --- Phase 2: Native OAuth 2.0 Loopback & Account Hub ---

export type OAuthProvider = 'youtube' | 'twitch';

export interface OAuthClientCredentials {
  youtubeClientId: string;
  youtubeClientSecret: string;
  twitchClientId: string;
  twitchClientSecret: string;
  loopbackPort: number;
}

export interface ConnectedAccount {
  provider: OAuthProvider;
  connected: boolean;
  accountId: string;
  displayName: string;
  handle: string;
  avatarUrl: string;
  subscriberOrFollowerCount: string;
  isLive: boolean;
  scopes: string[];
  connectedAt: string | null;
  expiresAt: number | null;
  encryptedTokenBlob?: string;
  encryptionBackend: 'safeStorage' | 'aes-local';
  autoDiscoveredStreamKey?: string;
  autoDiscoveredRtmpUrl?: string;
}

// --- Phase 3: Metadata Control & Pre-Flight API Synchronization ---

export type StreamVisibility = 'public' | 'unlisted' | 'private';
export type StreamLatencyPreference = 'normal' | 'low' | 'ultraLow';

export interface BroadcastMetadata {
  title: string;
  description: string;
  visibility: StreamVisibility;
  thumbnailPath: string | null;
  thumbnailDataUrl: string | null;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  // YouTube Specifics
  youtubeCategoryId: string;
  youtubeMadeForKids: boolean;
  youtubeAutoStart: boolean;
  youtubeAutoStop: boolean;
  youtubeLatencyPreference?: StreamLatencyPreference;
  activeBroadcastId?: string;
  boundStreamId?: string;
  // Twitch Specifics
  twitchCategoryId: string;
  twitchCategoryName: string;
  twitchTags: string[];
  // Kick Specifics
  kickCategoryName?: string;
  kickStreamTitle?: string;
  kickLanguage?: string;
  kickMatureContent?: boolean;
  // Pre-Flight Behavior
  enablePreFlightSync: boolean;
}

export interface MetadataPreset {
  id: string;
  name: string;
  createdAt: string;
  metadata: BroadcastMetadata;
}

export interface TwitchCategoryOption {
  id: string;
  name: string;
  boxArtUrl?: string;
}

export type PreFlightPlatformId = 'youtube' | 'twitch' | 'kick';

export interface PreFlightPlatformResult {
  platform: PreFlightPlatformId;
  ok: boolean;
  httpStatus?: number;
  endpoint?: string;
  syncedTitle?: string;
  broadcastId?: string;
  boundStreamId?: string;
  discoveredRtmpUrl?: string;
  discoveredStreamKey?: string;
  thumbnailUploaded?: boolean;
  /** Human-readable reason when a custom thumbnail was selected but YouTube rejected it. */
  thumbnailWarning?: string;
  warning?: string;
}

export interface PreFlightSyncResult {
  ok: boolean;
  requiresFallbackConfirmation?: boolean;
  warningMessage?: string;
  platformResults: PreFlightPlatformResult[];
  updatedDestinations?: StreamDestination[];
}

// --- Phase 4 & 5: Analytics, History & Global Engine Settings ---

export interface BroadcastSessionRecord {
  id: string;
  startedAtIso: string;
  endedAtIso: string;
  durationSec: number;
  filesStreamed: string[];
  platforms: DestinationPlatform[];
  avgBitrateKbps: number;
  avgFps: number;
  droppedFrames: number;
  totalBytesTransferred: number;
  status: 'completed' | 'stopped' | 'error';
  streamTitle: string;
}

export type HardwareAccelMode = 'software' | 'nvenc' | 'vaapi' | 'qsv' | 'videotoolbox';
export type AudioNormalizationMode = 'off' | 'ebur128' | 'compressor';
export type PostStreamPowerAction = 'none' | 'sleep' | 'shutdown' | 'quit-app';
export type BitrateProfileId =
  | 'youtube-1080p60'
  | 'youtube-1440p60'
  | 'youtube-4k60'
  | 'twitch-1080p60'
  | 'kick-1080p60'
  | 'multistream-safe'
  | 'custom';

export interface PostStreamCountdownPayload {
  active: boolean;
  action: PostStreamPowerAction;
  remainingSec: number;
  totalDelaySec: number;
  lastFile?: string;
}

export interface GlobalEngineSettings {
  hardwareAccel: HardwareAccelMode;
  bitrateProfile?: BitrateProfileId;
  enforcePlatformBitrateCap?: boolean;
  videoBitrateKbps: number;
  audioBitrateKbps: number;
  x264Preset: 'ultrafast' | 'superfast' | 'veryfast' | 'faster' | 'fast';
  keyframeIntervalSec: number;
  audioNormalization: AudioNormalizationMode;
  customFfmpegFlags: string;
  brbSlateTitle: string;
  brbSlateSubtitle: string;
  brbCustomVideoPath: string | null;
  enableLivePreviewThumbnails: boolean;
  previewIntervalSec: number;
  postStreamAction?: PostStreamPowerAction;
  postStreamDelaySec?: number;
}

export interface PersistedAppState {
  playlist: MediaItem[];
  playlistMode: PlaylistMode;
  bufferGuard?: boolean;
  destinations: StreamDestination[];
  schedule: ScheduleConfig;
  metadata: BroadcastMetadata;
  metadataPresets: MetadataPreset[];
  accounts: Record<OAuthProvider, ConnectedAccount>;
  oauthCredentials: OAuthClientCredentials;
  sessionHistory: BroadcastSessionRecord[];
  settings: GlobalEngineSettings;
}

export interface StartBroadcastPayload {
  playlist: MediaItem[];
  playlistMode: PlaylistMode;
  bufferGuard?: boolean;
  destinations: StreamDestination[];
  startIndex?: number;
  skipPreFlight?: boolean;
  metadata?: BroadcastMetadata;
  settings?: GlobalEngineSettings;
}

export interface StartBroadcastResponse {
  ok: boolean;
  error?: string;
  command?: string;
  preFlightFailedPrompt?: boolean;
  preFlightWarning?: string;
  preFlightResult?: PreFlightSyncResult;
}

export interface ElectronBridgeAPI {
  getSystemHealth: () => Promise<SystemHealthInfo>;
  getPersistedState: () => Promise<PersistedAppState>;
  savePersistedState: (partial: Partial<PersistedAppState>) => Promise<PersistedAppState>;
  selectVideoFiles: () => Promise<MediaItem[]>;
  selectImageFile: () => Promise<{ path: string; dataUrl: string } | null>;
  probeFiles: (filePaths: string[]) => Promise<MediaItem[]>;
  startBroadcast: (payload: StartBroadcastPayload) => Promise<StartBroadcastResponse>;
  stopBroadcast: (force?: boolean) => Promise<{ ok: boolean }>;
  toggleBrbSlate: (active: boolean) => Promise<{ ok: boolean; brbActive: boolean }>;
  getCommandPreview: (payload: {
    filePath: string;
    destinations: StreamDestination[];
    settings?: GlobalEngineSettings;
    bufferGuard?: boolean;
  }) => Promise<string>;
  configureSchedule: (schedule: ScheduleConfig) => Promise<ScheduleConfig>;
  // OAuth 2.0 & Accounts
  startOAuthFlow: (provider: OAuthProvider) => Promise<{
    ok: boolean;
    authUrl?: string;
    account?: ConnectedAccount;
    error?: string;
  }>;
  connectWithAccessToken: (payload: {
    provider: OAuthProvider;
    accessToken: string;
    refreshToken?: string;
    clientId?: string;
  }) => Promise<{
    ok: boolean;
    account?: ConnectedAccount;
    discoveredClientId?: string;
    discoveredRtmpUrl?: string;
    discoveredStreamKey?: string;
    quotaWarning?: string;
    error?: string;
  }>;
  disconnectOAuthAccount: (provider: OAuthProvider) => Promise<Record<OAuthProvider, ConnectedAccount>>;
  refreshOAuthToken: (provider: OAuthProvider) => Promise<{ ok: boolean; account?: ConnectedAccount; error?: string }>;
  // Pre-Flight & Metadata
  syncBroadcastMetadata: (metadata: BroadcastMetadata) => Promise<PreFlightSyncResult>;
  searchTwitchCategories: (query: string) => Promise<TwitchCategoryOption[]>;
  // Post-Stream Power Management (Auto Sleep / Auto Shut Down)
  cancelPostStreamPowerAction?: () => Promise<{ ok: boolean }>;
  executePowerActionNow?: (action: PostStreamPowerAction) => Promise<{ ok: boolean; error?: string }>;
  // Window & Application Lifecycle (Fullscreen, Minimize,Backup/Restore, Quit)
  quitApplication?: () => Promise<{ ok: boolean }>;
  toggleFullscreen?: () => Promise<{ ok: boolean; isFullScreen: boolean }>;
  getWindowState?: () => Promise<{ isFullScreen: boolean; isMaximized: boolean }>;
  minimizeWindow?: () => Promise<{ ok: boolean }>;
  exportConfigBundle?: () => Promise<{ ok: boolean; path?: string; error?: string }>;
  importConfigBundle?: () => Promise<{ ok: boolean; state?: PersistedAppState; error?: string }>;
  // Subscriptions
  onTelemetry: (callback: (snapshot: TelemetrySnapshot) => void) => () => void;
  onLog: (callback: (entry: LogEntry) => void) => () => void;
  onScheduleTick: (callback: (schedule: ScheduleConfig) => void) => () => void;
  onScheduleTriggered: (callback: () => void) => () => void;
  onOAuthUpdated: (callback: (accounts: Record<OAuthProvider, ConnectedAccount>) => void) => () => void;
  onAuthStateUpdated?: (callback: (accounts: Record<OAuthProvider, ConnectedAccount>) => void) => () => void;
  onPreviewFrame: (callback: (payload: PreviewFramePayload) => void) => () => void;
  onAudioLevels: (callback: (payload: AudioLevelsPayload) => void) => () => void;
  onPostStreamPowerCountdown?: (callback: (payload: PostStreamCountdownPayload) => void) => () => void;
}
