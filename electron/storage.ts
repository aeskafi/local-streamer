import fs from 'fs';
import path from 'path';
import {
  BroadcastMetadata,
  BroadcastSessionRecord,
  ConnectedAccount,
  GlobalEngineSettings,
  MetadataPreset,
  OAuthClientCredentials,
  OAuthProvider,
  PersistedAppState,
  StreamDestination,
} from './types';

export const DEFAULT_DESTINATIONS: StreamDestination[] = [
  {
    id: 'dest-youtube',
    platform: 'youtube',
    name: 'YouTube Live',
    rtmpUrl: process.env.YOUTUBE_URL || 'rtmp://a.rtmp.youtube.com/live2',
    streamKey: process.env.YOUTUBE_KEY || '',
    enabled: true,
    status: 'idle',
  },
  {
    id: 'dest-twitch',
    platform: 'twitch',
    name: 'Twitch',
    rtmpUrl: process.env.TWITCH_URL || 'rtmp://live.twitch.tv/app',
    streamKey: process.env.TWITCH_KEY || '',
    enabled: false,
    status: 'idle',
  },
  {
    id: 'dest-kick',
    platform: 'kick',
    name: 'Kick',
    rtmpUrl: process.env.KICK_URL || 'rtmps://fa723fc1b171.global-contribute.live-video.net/app',
    streamKey: process.env.KICK_KEY || '',
    enabled: false,
    status: 'idle',
  },
  {
    id: 'dest-custom',
    platform: 'custom',
    name: 'Custom RTMP / RTMPS',
    rtmpUrl: 'rtmp://127.0.0.1:1935/live',
    streamKey: 'local-stream',
    enabled: false,
    status: 'idle',
  },
];

export const DEFAULT_METADATA: BroadcastMetadata = {
  title: 'Live Broadcast — LocalStreamer Multi-Target Studio',
  description:
    '### Welcome to the Live Broadcast\n\nStreaming pre-recorded high-bitrate media directly from **LocalStreamer Studio** via local FFmpeg pipelines.\n\n- **Zero Cloud Relay:** 100% local hardware execution\n- **Codec:** H.264 High Profile + AAC 160kbps',
  visibility: 'public',
  thumbnailPath: null,
  thumbnailDataUrl: null,
  youtubeCategoryId: '28',
  youtubeMadeForKids: false,
  youtubeAutoStart: true,
  youtubeAutoStop: true,
  youtubeLatencyPreference: 'normal',
  twitchCategoryId: '509670',
  twitchCategoryName: 'Science & Technology',
  twitchTags: ['LocalStreamer', 'FFmpeg', 'LiveCoding', '1080p60'],
  kickCategoryName: 'Games',
  kickLanguage: 'English',
  kickMatureContent: false,
  enablePreFlightSync: true,
};

export const DEFAULT_METADATA_PRESETS: MetadataPreset[] = [
  {
    id: 'preset-tech-dev',
    name: 'Tech & Systems Engineering Stream',
    createdAt: '2026-10-20T12:00:00.000Z',
    metadata: {
      ...DEFAULT_METADATA,
      title: 'Systems Architecture & Live Deep Dive [1080p60]',
      description:
        '### Systems Engineering Live Session\n\nExploring high-performance desktop engineering, FFmpeg pipelines, and real-time telemetry.\n\n- **Q&A:** Drop questions in chat!',
      youtubeCategoryId: '28',
      twitchCategoryId: '1469308723',
      twitchCategoryName: 'Software and Game Development',
      twitchTags: ['Programming', 'TypeScript', 'Rust', 'Linux', 'Architecture'],
    },
  },
  {
    id: 'preset-247-radio',
    name: '24/7 Lo-Fi & Synthwave Radio Loop',
    createdAt: '2026-10-22T15:30:00.000Z',
    metadata: {
      ...DEFAULT_METADATA,
      title: '24/7 Synthwave & Lo-Fi Coding Beats — Study / Focus / Chill',
      description:
        '### 24/7 Continuous Broadcast\n\nNon-stop curated instrumental synthwave and lo-fi beats for coding, reading, and late-night focus.',
      youtubeCategoryId: '10',
      twitchCategoryId: '26936',
      twitchCategoryName: 'Music',
      twitchTags: ['Lofi', 'Synthwave', '247', 'StudyMusic', 'Chill'],
    },
  },
  {
    id: 'preset-keynote',
    name: 'Product Keynote & Premiere Broadcast',
    createdAt: '2026-10-25T18:00:00.000Z',
    metadata: {
      ...DEFAULT_METADATA,
      title: 'Official Product Keynote & Live Demo Premiere',
      description:
        '### Official Keynote Broadcast\n\nWatch our pre-recorded master keynote streamed in lossless CBR quality across YouTube, Twitch, and Kick simultaneously.',
      youtubeCategoryId: '28',
      twitchCategoryId: '509663',
      twitchCategoryName: 'Special Events',
      twitchTags: ['Keynote', 'Premiere', 'TechLaunch', 'LiveEvent'],
    },
  },
];

export const DEFAULT_ACCOUNTS: Record<OAuthProvider, ConnectedAccount> = {
  youtube: {
    provider: 'youtube',
    connected: false,
    accountId: '',
    displayName: 'Not Connected',
    handle: '@youtube',
    avatarUrl: '',
    subscriberOrFollowerCount: '0 subscribers',
    isLive: false,
    scopes: [],
    connectedAt: null,
    expiresAt: null,
    encryptionBackend: 'safeStorage',
  },
  twitch: {
    provider: 'twitch',
    connected: false,
    accountId: '',
    displayName: 'Not Connected',
    handle: 'twitch.tv/',
    avatarUrl: '',
    subscriberOrFollowerCount: '0 followers',
    isLive: false,
    scopes: [],
    connectedAt: null,
    expiresAt: null,
    encryptionBackend: 'safeStorage',
  },
};

export const DEFAULT_OAUTH_CREDENTIALS: OAuthClientCredentials = {
  youtubeClientId: process.env.YOUTUBE_CLIENT_ID || '',
  youtubeClientSecret: process.env.YOUTUBE_CLIENT_SECRET || '',
  twitchClientId: process.env.TWITCH_CLIENT_ID || '',
  twitchClientSecret: process.env.TWITCH_CLIENT_SECRET || '',
  loopbackPort: 8989,
};

export const DEFAULT_SETTINGS: GlobalEngineSettings = {
  hardwareAccel: 'software',
  bitrateProfile: 'multistream-safe',
  enforcePlatformBitrateCap: true,
  videoBitrateKbps: 6000,
  audioBitrateKbps: 160,
  x264Preset: 'veryfast',
  keyframeIntervalSec: 2,
  audioNormalization: 'off',
  customFfmpegFlags: '',
  brbSlateTitle: 'BE RIGHT BACK',
  brbSlateSubtitle: 'STREAM INTERMISSION • STAND BY',
  brbCustomVideoPath: null,
  enableLivePreviewThumbnails: true,
  previewIntervalSec: 3,
  postStreamAction: 'none',
  postStreamDelaySec: 60,
};

export const SEEDED_SESSION_HISTORY: BroadcastSessionRecord[] = [
  {
    id: 'sess-seed-1',
    startedAtIso: new Date(Date.now() - 86400000 * 2).toISOString(),
    endedAtIso: new Date(Date.now() - 86400000 * 2 + 3900 * 1000).toISOString(),
    durationSec: 3900,
    filesStreamed: ['keynote-master-1080p.mp4', 'demo-walkthrough.mp4'],
    platforms: ['youtube', 'twitch'],
    avgBitrateKbps: 4512.4,
    avgFps: 60.0,
    droppedFrames: 0,
    totalBytesTransferred: Math.round((4512.4 * 1000 * 3900) / 8),
    status: 'completed',
    streamTitle: 'Systems Architecture & Live Deep Dive [1080p60]',
  },
  {
    id: 'sess-seed-2',
    startedAtIso: new Date(Date.now() - 86400000).toISOString(),
    endedAtIso: new Date(Date.now() - 86400000 + 1840 * 1000).toISOString(),
    durationSec: 1840,
    filesStreamed: ['synthwave-session-01.mp4'],
    platforms: ['youtube', 'kick'],
    avgBitrateKbps: 4490.8,
    avgFps: 30.0,
    droppedFrames: 0,
    totalBytesTransferred: Math.round((4490.8 * 1000 * 1840) / 8),
    status: 'completed',
    streamTitle: '24/7 Synthwave & Lo-Fi Coding Beats — Study / Focus / Chill',
  },
];

export const DEFAULT_STATE: PersistedAppState = {
  playlist: [],
  playlistMode: 'sequential',
  bufferGuard: false,
  destinations: DEFAULT_DESTINATIONS,
  schedule: {
    enabled: false,
    targetIsoTime: null,
    remainingSec: null,
    triggered: false,
  },
  metadata: DEFAULT_METADATA,
  metadataPresets: DEFAULT_METADATA_PRESETS,
  accounts: DEFAULT_ACCOUNTS,
  oauthCredentials: DEFAULT_OAUTH_CREDENTIALS,
  sessionHistory: SEEDED_SESSION_HISTORY,
  settings: DEFAULT_SETTINGS,
};

export class LocalStateStore {
  private filePath: string;
  private electronStore: any = null;
  private cache: PersistedAppState;

  constructor(userDataPath: string) {
    this.filePath = path.join(userDataPath, 'local-streamer-config.json');

    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const Store = require('electron-store');
      const StoreClass = Store.default || Store;
      this.electronStore = new StoreClass({
        name: 'local-streamer-state',
        cwd: userDataPath,
        defaults: DEFAULT_STATE,
      });
    } catch {
      this.electronStore = null;
    }

    this.cache = this.loadFromDisk();
  }

  private loadFromDisk(): PersistedAppState {
    if (this.electronStore) {
      try {
        const stored = this.electronStore.store as Partial<PersistedAppState>;
        return this.mergeWithDefaults(stored);
      } catch {
        // Fallback to JSON file
      }
    }

    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
        return this.mergeWithDefaults(parsed);
      }
    } catch {
      // Return defaults
    }

    return this.mergeWithDefaults({});
  }

  private mergeWithDefaults(partial: Partial<PersistedAppState>): PersistedAppState {
    return {
      playlist: Array.isArray(partial.playlist) ? partial.playlist : [],
      playlistMode: partial.playlistMode || 'sequential',
      bufferGuard: partial.bufferGuard ?? false,
      destinations:
        Array.isArray(partial.destinations) && partial.destinations.length > 0
          ? partial.destinations.map((d) => ({ ...d, status: 'idle' }))
          : DEFAULT_DESTINATIONS.map((d) => ({ ...d })),
      schedule: partial.schedule || {
        enabled: false,
        targetIsoTime: null,
        remainingSec: null,
        triggered: false,
      },
      metadata: {
        ...DEFAULT_METADATA,
        ...(partial.metadata || {}),
      },
      metadataPresets:
        Array.isArray(partial.metadataPresets) && partial.metadataPresets.length > 0
          ? partial.metadataPresets
          : DEFAULT_METADATA_PRESETS,
      accounts: {
        youtube: {
          ...DEFAULT_ACCOUNTS.youtube,
          ...(partial.accounts?.youtube || {}),
        },
        twitch: {
          ...DEFAULT_ACCOUNTS.twitch,
          ...(partial.accounts?.twitch || {}),
        },
      },
      oauthCredentials: {
        ...DEFAULT_OAUTH_CREDENTIALS,
        ...(partial.oauthCredentials || {}),
      },
      sessionHistory:
        Array.isArray(partial.sessionHistory) && partial.sessionHistory.length > 0
          ? partial.sessionHistory
          : SEEDED_SESSION_HISTORY,
      settings: {
        ...DEFAULT_SETTINGS,
        ...(partial.settings || {}),
      },
    };
  }

  public getState(): PersistedAppState {
    return this.cache;
  }

  public updateState(partial: Partial<PersistedAppState>): PersistedAppState {
    this.cache = {
      ...this.cache,
      ...partial,
    };

    if (this.electronStore) {
      try {
        this.electronStore.set(this.cache);
      } catch {
        // Ignore
      }
    }

    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.cache, null, 2), 'utf8');
    } catch {
      // Ignore write error
    }

    return this.cache;
  }

  public appendSessionRecord(record: BroadcastSessionRecord): PersistedAppState {
    const updatedHistory = [record, ...(this.cache.sessionHistory || [])].slice(0, 100);
    return this.updateState({ sessionHistory: updatedHistory });
  }
}
