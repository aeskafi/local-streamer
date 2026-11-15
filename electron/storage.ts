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
  SceneLayoutProfile,
  StreamDestination,
} from './types';
import { DEFAULT_SMART_QUEUE, DEFAULT_UI_PREFERENCES } from './queueEngine';

export const DEFAULT_DESTINATIONS: StreamDestination[] = [
  {
    id: 'dest-youtube',
    platform: 'youtube',
    name: 'YouTube Live',
    rtmpUrl: process.env.YOUTUBE_URL || 'rtmp://a.rtmp.youtube.com/live2',
    streamKey: process.env.YOUTUBE_KEY || '',
    enabled: true,
    status: 'idle',
    layoutProfileId: 'layout-horizontal-16x9',
  },
  {
    id: 'dest-twitch',
    platform: 'twitch',
    name: 'Twitch',
    rtmpUrl: process.env.TWITCH_URL || 'rtmp://live.twitch.tv/app',
    streamKey: process.env.TWITCH_KEY || '',
    enabled: false,
    status: 'idle',
    layoutProfileId: 'layout-horizontal-16x9',
  },
  {
    id: 'dest-kick',
    platform: 'kick',
    name: 'Kick',
    rtmpUrl: process.env.KICK_URL || 'rtmps://fa723fc1b171.global-contribute.live-video.net/app',
    streamKey: process.env.KICK_KEY || '',
    enabled: false,
    status: 'idle',
    layoutProfileId: 'layout-horizontal-16x9',
  },
  {
    id: 'dest-instagram',
    platform: 'instagram',
    name: 'Instagram Live (9:16)',
    rtmpUrl: process.env.INSTAGRAM_URL || 'rtmps://live-upload.instagram.com:443/rtmp',
    streamKey: process.env.INSTAGRAM_KEY || '',
    enabled: false,
    status: 'idle',
    layoutProfileId: 'layout-vertical-9x16',
  },
  {
    id: 'dest-steam',
    platform: 'steam',
    name: 'Steam Store Broadcast',
    rtmpUrl: process.env.STEAM_URL || 'rtmp://ingest-rtmp.broadcast.steamcontent.com/app',
    streamKey: process.env.STEAM_KEY || '',
    enabled: false,
    status: 'idle',
    layoutProfileId: 'layout-horizontal-16x9',
  },
  {
    id: 'dest-custom',
    platform: 'custom',
    name: 'Custom RTMP / RTMPS',
    rtmpUrl: 'rtmp://127.0.0.1:1935/live',
    streamKey: 'local-stream',
    enabled: false,
    status: 'idle',
    layoutProfileId: 'layout-horizontal-16x9',
  },
];

export { DEFAULT_SMART_QUEUE, DEFAULT_UI_PREFERENCES };

export const DEFAULT_LAYOUT_PROFILES: SceneLayoutProfile[] = [
  {
    id: 'layout-horizontal-16x9',
    name: 'Horizontal 16:9 Studio (YouTube / Twitch / Steam)',
    aspectRatio: '16:9',
    canvasWidth: 1920,
    canvasHeight: 1080,
    targetFps: 60,
    blurredBackgroundFill: false,
    burnOverlaysIntoStream: true,
    snapToGrid: true,
    gridSizePercent: 2,
    assignedPlatforms: ['youtube', 'twitch', 'kick', 'steam', 'custom'],
    elements: [
      {
        id: 'el-bg-16x9',
        type: 'background-fill',
        label: 'Ambient Studio Backdrop',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        zIndex: 1,
        opacity: 1,
        visible: true,
        blurStrengthPx: 24,
        accentColor: '#0f172a',
      },
      {
        id: 'el-video-16x9',
        type: 'video',
        label: 'Primary Video Player Layer',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        zIndex: 2,
        opacity: 1,
        visible: true,
        paddingPx: 0,
        borderRadiusPx: 0,
        cropMode: 'contain',
      },
      {
        id: 'el-chat-16x9',
        type: 'chat-overlay',
        label: 'Unified Multi-Platform Chat Box',
        x: 72,
        y: 12,
        width: 26,
        height: 72,
        zIndex: 4,
        opacity: 0.92,
        visible: true,
        paddingPx: 12,
        borderRadiusPx: 12,
        autoHideSec: 0,
        accentColor: '#3EA6FF',
      },
      {
        id: 'el-banner-16x9',
        type: 'banner',
        label: 'Lower-Third Broadcast Ticker',
        x: 3,
        y: 88,
        width: 65,
        height: 8,
        zIndex: 5,
        opacity: 0.95,
        visible: true,
        paddingPx: 10,
        borderRadiusPx: 8,
        autoHideSec: 0,
        textContent: 'LIVE MULTI-STREAM • YOUTUBE • TWITCH • STEAM • INSTAGRAM',
        accentColor: '#FF0000',
      },
    ],
  },
  {
    id: 'layout-vertical-9x16',
    name: 'Vertical 9:16 Mobile (Instagram Live / Shorts / TikTok)',
    aspectRatio: '9:16',
    canvasWidth: 1080,
    canvasHeight: 1920,
    targetFps: 30,
    blurredBackgroundFill: true,
    burnOverlaysIntoStream: true,
    snapToGrid: true,
    gridSizePercent: 2,
    assignedPlatforms: ['instagram'],
    elements: [
      {
        id: 'el-bg-9x16',
        type: 'background-fill',
        label: 'Blurred 9:16 Motion Backdrop',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        zIndex: 1,
        opacity: 1,
        visible: true,
        blurStrengthPx: 36,
        accentColor: '#1e1b4b',
      },
      {
        id: 'el-banner-9x16',
        type: 'banner',
        label: 'Top Mobile Channel Header',
        x: 6,
        y: 4,
        width: 88,
        height: 7,
        zIndex: 5,
        opacity: 0.95,
        visible: true,
        paddingPx: 8,
        borderRadiusPx: 999,
        autoHideSec: 0,
        textContent: '🔴 LIVE ON INSTAGRAM & YOUTUBE STUDIO',
        accentColor: '#E1306C',
      },
      {
        id: 'el-video-9x16',
        type: 'video',
        label: 'Centered Gameplay / Video Feed',
        x: 0,
        y: 16,
        width: 100,
        height: 44,
        zIndex: 3,
        opacity: 1,
        visible: true,
        paddingPx: 4,
        borderRadiusPx: 14,
        cropMode: 'center-crop',
      },
      {
        id: 'el-chat-9x16',
        type: 'chat-overlay',
        label: 'Dedicated Mobile Chat Zone',
        x: 5,
        y: 63,
        width: 90,
        height: 32,
        zIndex: 4,
        opacity: 0.94,
        visible: true,
        paddingPx: 14,
        borderRadiusPx: 16,
        autoHideSec: 0,
        accentColor: '#E1306C',
      },
    ],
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
  brbSlateSourceType: 'slate',
  brbSlateTitle: 'BE RIGHT BACK',
  brbSlateSubtitle: 'STREAM INTERMISSION • STAND BY',
  brbCustomVideoPath: null,
  brbCustomImagePath: null,
  brbBackgroundColor: '#0f172a',
  brbAccentColor: '#3EA6FF',
  brbIncludeLiveOverlays: true,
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
  layoutProfiles: DEFAULT_LAYOUT_PROFILES,
  activeLayoutProfileId: 'layout-horizontal-16x9',
  enableSceneCompositor: false,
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
    // Ensure new default platforms (Instagram Live & Steam Store Broadcast) are present in existing saved states
    const mergedDestinations: StreamDestination[] =
      Array.isArray(partial.destinations) && partial.destinations.length > 0
        ? partial.destinations.map((d) => ({ ...d, status: 'idle' as const }))
        : DEFAULT_DESTINATIONS.map((d) => ({ ...d }));

    for (const defDest of DEFAULT_DESTINATIONS) {
      if (!mergedDestinations.some((d) => d.id === defDest.id || d.platform === defDest.platform)) {
        mergedDestinations.push({ ...defDest });
      }
    }

    return {
      playlist: Array.isArray(partial.playlist) ? partial.playlist : [],
      playlistMode: partial.playlistMode || 'sequential',
      bufferGuard: partial.bufferGuard ?? false,
      destinations: mergedDestinations,
      schedule: {
        enabled: false,
        targetIsoTime: null,
        remainingSec: null,
        triggered: false,
        autoStopAfterMinutes: 0,
        endAction: 'stop-stream',
        activeSlotId: null,
        activeSlotTitle: null,
        activeSlotEndMs: null,
        activeSlotRemainingSec: null,
        slots: [],
        executionLogs: [],
        ...(partial.schedule || {}),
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
      layoutProfiles:
        Array.isArray(partial.layoutProfiles) && partial.layoutProfiles.length > 0
          ? partial.layoutProfiles.map((p) => ({
              ...p,
              burnOverlaysIntoStream: p.burnOverlaysIntoStream ?? true,
            }))
          : DEFAULT_LAYOUT_PROFILES,
      activeLayoutProfileId: partial.activeLayoutProfileId || 'layout-horizontal-16x9',
      enableSceneCompositor: partial.enableSceneCompositor ?? true,
      uiPreferences: {
        ...DEFAULT_UI_PREFERENCES,
        ...(partial.uiPreferences || {}),
      },
      library: Array.isArray(partial.library) ? partial.library : [],
      smartQueue: {
        ...DEFAULT_SMART_QUEUE,
        ...(partial.smartQueue || {}),
        slots: Array.isArray(partial.smartQueue?.slots)
          ? partial.smartQueue!.slots
          : DEFAULT_SMART_QUEUE.slots.map((s) => ({ ...s })),
        entries: Array.isArray(partial.smartQueue?.entries) ? partial.smartQueue!.entries : [],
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
