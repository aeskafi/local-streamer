export type BinarySource = 'system' | 'bundled' | 'missing';

export type StudioNavTab =
  | 'studio'
  | 'scheduler'
  | 'calendar'
  | 'platform-profiles'
  | 'layout-designer'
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
  ytdlpAvailable?: boolean;
  ytdlpPath?: string | null;
  ytdlpVersion?: string;
  remoteCacheBytes?: number;
  remoteCacheCount?: number;
  cpuUsagePercent: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  platform: string;
  arch: string;
}

export type PlaylistMode = 'single' | 'sequential' | 'loop';

export type MediaSourceType = 'local' | 'url' | 'youtube';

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
  sourceType?: MediaSourceType;
  sourceUrl?: string;
  youtubeVideoId?: string;
  youtubePlaylistId?: string;
  thumbnailUrl?: string;
  downloadStatus?: 'ready' | 'downloading' | 'error';
  downloadProgress?: number;
}

export type RemoteUrlKind = 'direct-url' | 'youtube-video' | 'youtube-playlist';

export interface RemotePlaylistEntry {
  id: string;
  title: string;
  url: string;
  durationSec: number;
  thumbnailUrl?: string;
  uploader?: string;
}

export interface InspectRemoteUrlResult {
  ok: boolean;
  kind: RemoteUrlKind;
  url: string;
  title?: string;
  youtubeVideoId?: string;
  youtubePlaylistId?: string;
  entries: RemotePlaylistEntry[];
  ytdlpAvailable: boolean;
  error?: string;
}

export interface RemoteMediaImportProgress {
  jobId: string;
  url: string;
  title: string;
  status: 'downloading' | 'probing' | 'ready' | 'error';
  percent: number;
  error?: string;
  item?: MediaItem;
}

export type DestinationPlatform =
  | 'youtube'
  | 'twitch'
  | 'kick'
  | 'instagram'
  | 'steam'
  | 'custom';
export type DestinationStatus = 'idle' | 'connecting' | 'active' | 'dropped';
export type SceneAspectRatio = '16:9' | '9:16' | '1:1';
export type SceneElementType = 'video' | 'chat-overlay' | 'background-fill' | 'banner' | 'badge';

export interface SceneElement {
  id: string;
  type: SceneElementType;
  label: string;
  x: number; // Normalized percentage 0..100
  y: number; // Normalized percentage 0..100
  width: number; // Normalized percentage 5..100
  height: number; // Normalized percentage 5..100
  zIndex: number;
  opacity: number; // 0.1..1.0
  visible: boolean;
  locked?: boolean;
  paddingPx?: number;
  borderRadiusPx?: number;
  autoHideSec?: number; // 0 = never hide
  textContent?: string;
  accentColor?: string;
  blurStrengthPx?: number;
  cropMode?: 'contain' | 'cover' | 'center-crop';
}

export interface SceneLayoutProfile {
  id: string;
  name: string;
  aspectRatio: SceneAspectRatio;
  canvasWidth: number;
  canvasHeight: number;
  targetFps: 30 | 60;
  blurredBackgroundFill: boolean;
  burnOverlaysIntoStream?: boolean;
  snapToGrid: boolean;
  gridSizePercent: number;
  assignedPlatforms: DestinationPlatform[];
  elements: SceneElement[];
}

export type ChatPlatformOrigin = 'youtube' | 'twitch' | 'steam' | 'kick' | 'instagram' | 'system';

export interface ChatBadgeItem {
  id: string;
  label: string;
  color: string;
}

export interface UnifiedChatMessage {
  id: string;
  platform: ChatPlatformOrigin;
  username: string;
  displayName: string;
  avatarUrl?: string;
  color: string;
  message: string;
  badges: ChatBadgeItem[];
  emotes?: Array<{ code: string; url?: string }>;
  timestamp: number;
  isHighlighted?: boolean;
}

export interface ChatAggregatorStatus {
  running: boolean;
  connectedPlatforms: ChatPlatformOrigin[];
  totalMessagesReceived: number;
  twitchChannel?: string;
  youtubeLiveChatId?: string;
  youtubeVideoId?: string;
  steamBroadcastId?: string;
  demoModeEnabled?: boolean;
  overlayFilePath?: string;
}

export interface CompositorTelemetry {
  active: boolean;
  fps: number;
  framesRendered: number;
  droppedFrames: number;
  canvasWidth: number;
  canvasHeight: number;
  aspectRatio: SceneAspectRatio;
  bufferPoolSizeMb: number;
}

export interface StreamDestination {
  id: string;
  platform: DestinationPlatform;
  name: string;
  rtmpUrl: string;
  streamKey: string;
  enabled: boolean;
  status: DestinationStatus;
  layoutProfileId?: string;
}

export type ScheduleRecurrence = 'once' | 'daily' | 'weekdays' | 'weekends' | 'weekly';

export type ScheduleEndAction = 'stop-stream' | 'switch-to-brb' | 'keep-streaming';

export interface ScheduledBroadcastSlot {
  id: string;
  title: string;
  enabled: boolean;
  startIsoTime: string;
  durationMinutes: number; // 0 = play until queue ends, >0 = auto-end after N minutes
  recurrence: ScheduleRecurrence;
  daysOfWeek?: number[]; // 0 (Sun) - 6 (Sat) when recurrence === 'weekly'
  playlistMode?: PlaylistMode;
  mediaSourceMode: 'active-queue' | 'selected-items';
  mediaItemIds?: string[];
  destinationIds?: string[]; // empty/undefined = use all enabled destinations, or specific destination IDs
  layoutProfileId?: string;
  metadataPresetId?: string;
  customStreamTitle?: string;
  syncMetadataBeforeStart?: boolean;
  startWithBrbWarmupSec?: number; // 0 = start program immediately, >0 = stream BRB slate for N seconds first
  endAction: ScheduleEndAction;
  lastTriggeredAt?: number | null;
  lastStatus?: 'scheduled' | 'running' | 'completed' | 'skipped' | 'conflict';
  notes?: string;
}

export interface ScheduleConflictWarning {
  slotAId: string;
  slotATitle: string;
  slotBId: string;
  slotBTitle: string;
  overlapMinutes: number;
  message: string;
}

export interface ScheduleExecutionLog {
  id: string;
  timestamp: number;
  slotId?: string;
  slotTitle: string;
  event:
    | 'armed'
    | 'triggered'
    | 'warmup-started'
    | 'auto-stopped'
    | 'recurrence-advanced'
    | 'skipped'
    | 'error';
  detail: string;
}

export interface ScheduleConfig {
  enabled: boolean;
  targetIsoTime: string | null;
  remainingSec: number | null;
  triggered: boolean;
  autoStopAfterMinutes?: number;
  endAction?: ScheduleEndAction;
  activeSlotId?: string | null;
  activeSlotTitle?: string | null;
  activeSlotEndMs?: number | null;
  activeSlotRemainingSec?: number | null;
  slots?: ScheduledBroadcastSlot[];
  executionLogs?: ScheduleExecutionLog[];
}

// --- Localization, Calendar, Media Library & Smart Queue (Buffer-style time-slot queue) ---

export type UiLocale = 'en' | 'fa';
export type CalendarSystemId = 'gregorian' | 'jalali';

export interface UiPreferences {
  locale: UiLocale;
  calendarSystem: CalendarSystemId;
  /** 0 = Sunday ... 6 = Saturday. Persian calendars conventionally start on Saturday (6). */
  weekStartsOn: 0 | 1 | 6;
}

export type LibraryAssetStatus = 'draft' | 'ready' | 'scheduled' | 'aired';

export interface LibraryAsset {
  id: string;
  path: string;
  name: string;
  status: LibraryAssetStatus;
  tags: string[];
  addedAt: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string;
  bitrateKbps: number;
  sizeBytes: number;
  format: string;
  audioStreamIndex?: number;
  timesAired: number;
  lastAiredAt?: number;
}

/** A weekly recurring wall-clock slot, e.g. "every day at 18:00". Times are local to the host machine. */
export interface QueueSlotTemplate {
  id: string;
  label: string;
  enabled: boolean;
  /** 24h "HH:MM" in host-local time. */
  timeLocal: string;
  /** 0 = Sunday ... 6 = Saturday. */
  days: number[];
  /** 0 = play until the media ends. */
  durationMinutes: number;
  destinationIds?: string[];
  layoutProfileId?: string;
  endAction: ScheduleEndAction;
}

export type QueueEntryStatus = 'queued' | 'running' | 'aired' | 'skipped' | 'missed';

export interface QueueEntry {
  id: string;
  assetId: string;
  slotTemplateId: string;
  /** UTC ISO timestamp of the exact slot occurrence this entry is bound to. */
  occurrenceIso: string;
  status: QueueEntryStatus;
  addedAt: number;
  startedAt?: number;
}

export interface SmartQueueState {
  slots: QueueSlotTemplate[];
  entries: QueueEntry[];
  /** When true, newly added videos land in the next free occurrence automatically. */
  autoFill: boolean;
  lookaheadDays: number;
  /** Seconds after an occurrence that it may still launch (e.g. app was busy/restarted). */
  graceSec: number;
}

// --- Hybrid Buffer + NovinHub/beeHUB Database Schema (Profiles, TimeSlots, Queue) ---

export interface PlatformEncodingProfile {
  id: string;
  platform: DestinationPlatform;
  aspectRatio: SceneAspectRatio;
  videoBitrate: number;
  overlayConfig: {
    layoutProfileId?: string;
    padded9x16?: boolean;
    blurPadding?: boolean;
    burnOverlays?: boolean;
    resolution?: string;
  };
}

export interface HybridTimeSlotRecord {
  id: string;
  dayOfWeek: number[];
  time: string;
  label?: string;
  enabled?: boolean;
  durationMinutes?: number;
  endAction?: ScheduleEndAction;
}

export interface HybridQueueRecord {
  id: string;
  mediaPath: string;
  mediaName?: string;
  assetId?: string;
  assignedDate: string;
  assignedSlotId: string;
  status: QueueEntryStatus;
  activeProfiles: string[];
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
  // Instagram & Steam Broadcast Specifics
  instagramStreamTitle?: string;
  steamBroadcastTitle?: string;
  steamAppId?: string;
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

export type PreFlightPlatformId = 'youtube' | 'twitch' | 'kick' | 'instagram' | 'steam';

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
  | 'instagram-vertical-9x16'
  | 'steam-1080p60'
  | 'multistream-safe'
  | 'custom';

export interface PostStreamCountdownPayload {
  active: boolean;
  action: PostStreamPowerAction;
  remainingSec: number;
  totalDelaySec: number;
  lastFile?: string;
}

export type BrbSlateSourceType = 'slate' | 'video' | 'image' | 'layout' | 'text';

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
  brbSlateSourceType?: BrbSlateSourceType;
  brbSlateTitle: string;
  brbSlateSubtitle: string;
  brbCustomVideoPath: string | null;
  brbCustomImagePath?: string | null;
  brbBackgroundColor?: string;
  brbAccentColor?: string;
  brbIncludeLiveOverlays?: boolean;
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
  layoutProfiles?: SceneLayoutProfile[];
  activeLayoutProfileId?: string;
  enableSceneCompositor?: boolean;
  uiPreferences?: UiPreferences;
  library?: LibraryAsset[];
  smartQueue?: SmartQueueState;
  profiles?: PlatformEncodingProfile[];
  timeSlots?: HybridTimeSlotRecord[];
  queue?: HybridQueueRecord[];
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
  layoutProfile?: SceneLayoutProfile;
  activeLayoutProfile?: SceneLayoutProfile;
  enableSceneCompositor?: boolean;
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
  selectBrbMediaFile?: (type: 'video' | 'image') => Promise<{ path: string; name: string } | null>;
  probeFiles: (filePaths: string[]) => Promise<MediaItem[]>;
  inspectRemoteUrl?: (url: string) => Promise<InspectRemoteUrlResult>;
  importRemoteMedia?: (payload: {
    entries: Array<{
      url: string;
      title?: string;
      youtubeVideoId?: string;
      youtubePlaylistId?: string;
      thumbnailUrl?: string;
      durationSec?: number;
    }>;
    mode?: 'cache' | 'direct';
  }) => Promise<{ ok: boolean; items: MediaItem[]; errors: string[] }>;
  clearRemoteMediaCache?: () => Promise<{ ok: boolean; removedFiles: number; freedBytes: number }>;
  ensureYtdlp?: () => Promise<{
    ok: boolean;
    available: boolean;
    path: string | null;
    version: string;
    error?: string;
  }>;
  onRemoteMediaProgress?: (callback: (progress: RemoteMediaImportProgress) => void) => () => void;
  startBroadcast: (payload: StartBroadcastPayload) => Promise<StartBroadcastResponse>;
  stopBroadcast: (force?: boolean) => Promise<{ ok: boolean }>;
  toggleBrbSlate: (active: boolean) => Promise<{ ok: boolean; brbActive: boolean }>;
  updateLiveSceneLayout?: (layoutProfile: SceneLayoutProfile) => Promise<{ ok: boolean; hotReloaded?: boolean }>;
  getCommandPreview: (payload: {
    filePath: string;
    destinations: StreamDestination[];
    settings?: GlobalEngineSettings;
    bufferGuard?: boolean;
    layoutProfile?: SceneLayoutProfile;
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
  // Multi-Platform Chat Aggregator Bus
  startChatAggregator?: (config?: {
    twitchChannel?: string;
    youtubeUrlOrId?: string;
    youtubeBroadcastId?: string;
    youtubeLiveChatId?: string;
    steamBroadcastId?: string;
    enableDemoPulse?: boolean;
  }) => Promise<ChatAggregatorStatus>;
  stopChatAggregator?: () => Promise<ChatAggregatorStatus>;
  getChatStatus?: () => Promise<ChatAggregatorStatus>;
  sendSimulatedChatMessage?: (payload: {
    platform: ChatPlatformOrigin;
    username?: string;
    message: string;
  }) => Promise<UnifiedChatMessage>;
  onChatMessage?: (callback: (msg: UnifiedChatMessage) => void) => () => void;
  onChatStatus?: (callback: (status: ChatAggregatorStatus) => void) => () => void;
  // Subscriptions
  onTelemetry: (callback: (snapshot: TelemetrySnapshot) => void) => () => void;
  onLog: (callback: (entry: LogEntry) => void) => () => void;
  onScheduleTick: (callback: (schedule: ScheduleConfig) => void) => () => void;
  onScheduleTriggered: (callback: () => void) => () => void;
  onQueueUpdated?: (
    callback: (payload: { smartQueue: SmartQueueState; library: LibraryAsset[] }) => void
  ) => () => void;
  onOAuthUpdated: (callback: (accounts: Record<OAuthProvider, ConnectedAccount>) => void) => () => void;
  onAuthStateUpdated?: (callback: (accounts: Record<OAuthProvider, ConnectedAccount>) => void) => () => void;
  onPreviewFrame: (callback: (payload: PreviewFramePayload) => void) => () => void;
  onAudioLevels: (callback: (payload: AudioLevelsPayload) => void) => () => void;
  onPostStreamPowerCountdown?: (callback: (payload: PostStreamCountdownPayload) => void) => () => void;
}
