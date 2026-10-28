export type BinarySource = 'system' | 'bundled' | 'missing';

export interface SystemHealthInfo {
  ffmpegAvailable: boolean;
  ffmpegPath: string | null;
  ffmpegSource: BinarySource;
  ffmpegVersion: string;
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

export type StreamState = 'idle' | 'starting' | 'live' | 'stopping' | 'error';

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
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'stderr' | 'warn' | 'error' | 'cmd';
  message: string;
}

export interface PersistedAppState {
  playlist: MediaItem[];
  playlistMode: PlaylistMode;
  bufferGuard?: boolean;
  destinations: StreamDestination[];
  schedule: ScheduleConfig;
}

export interface StartBroadcastPayload {
  playlist: MediaItem[];
  playlistMode: PlaylistMode;
  bufferGuard?: boolean;
  destinations: StreamDestination[];
  startIndex?: number;
}

export interface ElectronBridgeAPI {
  getSystemHealth: () => Promise<SystemHealthInfo>;
  getPersistedState: () => Promise<PersistedAppState>;
  savePersistedState: (partial: Partial<PersistedAppState>) => Promise<PersistedAppState>;
  selectVideoFiles: () => Promise<MediaItem[]>;
  probeFiles: (filePaths: string[]) => Promise<MediaItem[]>;
  startBroadcast: (payload: StartBroadcastPayload) => Promise<{ ok: boolean; error?: string; command?: string }>;
  stopBroadcast: (force?: boolean) => Promise<{ ok: boolean }>;
  getCommandPreview: (payload: { filePath: string; destinations: StreamDestination[] }) => Promise<string>;
  configureSchedule: (schedule: ScheduleConfig) => Promise<ScheduleConfig>;
  onTelemetry: (callback: (snapshot: TelemetrySnapshot) => void) => () => void;
  onLog: (callback: (entry: LogEntry) => void) => () => void;
  onScheduleTick: (callback: (schedule: ScheduleConfig) => void) => () => void;
  onScheduleTriggered: (callback: () => void) => () => void;
}
