import { useCallback, useEffect, useRef, useState } from 'react';
import { StudioToastItem } from '../components/StudioToast';
import { normalizeThumbnailDataUrl } from '../lib/thumbnail';
import { createScheduleLog, normalizeScheduleConfig } from '../../electron/schedulerEngine';
import {
  DEFAULT_SMART_QUEUE,
  DEFAULT_UI_PREFERENCES,
  mediaItemToLibraryAsset,
} from '../../electron/queueEngine';
import {
  createHybridSchemaSnapshot,
  DEFAULT_PLATFORM_PROFILES,
  syncHybridSchemaToIndexedDB,
} from '../store/hybridSchedulerStore';
import {
  AudioLevelsPayload,
  BroadcastMetadata,
  BroadcastSessionRecord,
  ChatAggregatorStatus,
  ChatPlatformOrigin,
  ConnectedAccount,
  ControlRoomTab,
  DestinationStatus,
  GlobalEngineSettings,
  InspectRemoteUrlResult,
  LibraryAsset,
  LogEntry,
  MediaItem,
  MetadataPreset,
  OAuthClientCredentials,
  OAuthProvider,
  PersistedAppState,
  PlaylistMode,
  PostStreamCountdownPayload,
  PostStreamPowerAction,
  PreFlightSyncResult,
  PreviewFramePayload,
  RemoteMediaImportProgress,
  ScheduleConfig,
  ScheduledBroadcastSlot,
  SceneLayoutProfile,
  SmartQueueState,
  StartBroadcastResponse,
  StreamDestination,
  StudioNavTab,
  SystemHealthInfo,
  TelemetrySnapshot,
  TwitchCategoryOption,
  UiPreferences,
  UnifiedChatMessage,
} from '../types/ipc';

export type UiTheme = 'dark' | 'light';

const INITIAL_DESTINATIONS: StreamDestination[] = [
  {
    id: 'dest-youtube',
    platform: 'youtube',
    name: 'YouTube Live',
    rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
    streamKey: '',
    enabled: true,
    status: 'idle',
    layoutProfileId: 'layout-horizontal-16x9',
  },
  {
    id: 'dest-twitch',
    platform: 'twitch',
    name: 'Twitch',
    rtmpUrl: 'rtmp://live.twitch.tv/app',
    streamKey: '',
    enabled: false,
    status: 'idle',
    layoutProfileId: 'layout-horizontal-16x9',
  },
  {
    id: 'dest-kick',
    platform: 'kick',
    name: 'Kick',
    rtmpUrl: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app',
    streamKey: '',
    enabled: false,
    status: 'idle',
    layoutProfileId: 'layout-horizontal-16x9',
  },
  {
    id: 'dest-instagram',
    platform: 'instagram',
    name: 'Instagram Live (9:16)',
    rtmpUrl: 'rtmps://live-upload.instagram.com:443/rtmp',
    streamKey: '',
    enabled: false,
    status: 'idle',
    layoutProfileId: 'layout-vertical-9x16',
  },
  {
    id: 'dest-steam',
    platform: 'steam',
    name: 'Steam Store Broadcast',
    rtmpUrl: 'rtmp://ingest-rtmp.broadcast.steamcontent.com/app',
    streamKey: '',
    enabled: false,
    status: 'idle',
    layoutProfileId: 'layout-horizontal-16x9',
  },
  {
    id: 'dest-custom',
    platform: 'custom',
    name: 'Custom RTMP',
    rtmpUrl: 'rtmp://127.0.0.1:1935/live',
    streamKey: 'stream-key',
    enabled: false,
    status: 'idle',
    layoutProfileId: 'layout-horizontal-16x9',
  },
];

const INITIAL_LAYOUT_PROFILES: SceneLayoutProfile[] = [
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

const INITIAL_METADATA: BroadcastMetadata = {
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

const INITIAL_ACCOUNTS: Record<OAuthProvider, ConnectedAccount> = {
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

const INITIAL_OAUTH_CREDENTIALS: OAuthClientCredentials = {
  youtubeClientId: '',
  youtubeClientSecret: '',
  twitchClientId: '',
  twitchClientSecret: '',
  loopbackPort: 8989,
};

const INITIAL_SETTINGS: GlobalEngineSettings = {
  hardwareAccel: 'software',
  videoBitrateKbps: 6000,
  bitrateProfile: 'multistream-safe',
  enforcePlatformBitrateCap: true,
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

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  state: 'idle',
  currentFileIndex: 0,
  currentFileName: null,
  currentFilePath: null,
  outTimeMs: 0,
  outTimeFormatted: '00:00:00.00',
  totalDurationSec: 0,
  progressPercent: 0,
  fps: 0,
  bitrateKbps: 0,
  speed: 0,
  frame: 0,
  droppedFrames: 0,
  startedAt: null,
  activeCommand: null,
  destinations: {},
  previewFrameBase64: null,
  audioVu: { leftDb: -60, rightDb: -60, peakDb: -60 },
  networkHealth: { rttMs: 0, packetLossPercent: 0, jitterMs: 0, stability: 'offline' },
  brbActive: false,
};

const INITIAL_HEALTH: SystemHealthInfo = {
  ffmpegAvailable: true,
  ffmpegPath: '/usr/bin/ffmpeg',
  ffmpegSource: 'system',
  ffmpegVersion: 'ffmpeg version 8.1.1',
  ffprobeAvailable: true,
  ffprobePath: '/usr/bin/ffprobe',
  ffprobeSource: 'system',
  cpuUsagePercent: 4.2,
  memoryUsedMb: 3420,
  memoryTotalMb: 16384,
  platform: 'linux',
  arch: 'x64',
};

function buildLocalCommandPreview(filePath: string, destinations: StreamDestination[]): string {
  const active = destinations.filter((d) => d.enabled && d.rtmpUrl.trim().length > 0);
  const tee = active
    .map((d) => {
      const url = d.rtmpUrl.trim().replace(/\/+$/, '');
      const key = d.streamKey.trim().replace(/^\/+/, '');
      const masked =
        key.length > 6 ? `${key.slice(0, 3)}••••${key.slice(-3)}` : key.length > 0 ? '••••••' : '<stream_key>';
      return `[f=flv:flvflags=no_duration_filesize:onfail=ignore]${url}/${masked}`;
    })
    .join('|');
  return `ffmpeg -re -i "${filePath || '/path/to/video.mp4'}" -re -i "${filePath || '/path/to/video.mp4'}" -map 0:v:0 -map 1:a:0? -c:v copy -tag:v 7 -c:a aac -b:a 160k -af aresample=async=1 -flags +global_header -f tee "${tee || '[f=flv:flvflags=no_duration_filesize:onfail=ignore]rtmp://...'}"`;
}

export function useStreamerTelemetry() {
  const [theme, setTheme] = useState<UiTheme>(() => {
    try {
      const saved = localStorage.getItem('local-streamer-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore
    }
    return 'dark';
  });

  const [activeTab, setActiveTab] = useState<StudioNavTab>('studio');
  const [controlRoomTab, setControlRoomTab] = useState<ControlRoomTab>('stream-details');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);

  const [systemHealth, setSystemHealth] = useState<SystemHealthInfo>(INITIAL_HEALTH);
  const [playlist, setPlaylist] = useState<MediaItem[]>([]);
  const [remoteImportProgress, setRemoteImportProgress] =
    useState<RemoteMediaImportProgress | null>(null);
  const [playlistMode, setPlaylistModeState] = useState<PlaylistMode>('sequential');
  const [bufferGuard, setBufferGuardState] = useState<boolean>(false);
  const [destinations, setDestinations] = useState<StreamDestination[]>(INITIAL_DESTINATIONS);
  const [schedule, setSchedule] = useState<ScheduleConfig>({
    enabled: false,
    targetIsoTime: null,
    remainingSec: null,
    triggered: false,
  });
  const [metadata, setMetadataState] = useState<BroadcastMetadata>(INITIAL_METADATA);
  const [metadataPresets, setMetadataPresetsState] = useState<MetadataPreset[]>([]);
  const [accounts, setAccountsState] = useState<Record<OAuthProvider, ConnectedAccount>>(INITIAL_ACCOUNTS);
  const [oauthCredentials, setOauthCredentialsState] =
    useState<OAuthClientCredentials>(INITIAL_OAUTH_CREDENTIALS);
  const [sessionHistory, setSessionHistoryState] = useState<BroadcastSessionRecord[]>([]);
  const [settings, setSettingsState] = useState<GlobalEngineSettings>(INITIAL_SETTINGS);

  const [uiPreferences, setUiPreferencesState] = useState<UiPreferences>(DEFAULT_UI_PREFERENCES);
  const [library, setLibraryState] = useState<LibraryAsset[]>([]);
  const [smartQueue, setSmartQueueState] = useState<SmartQueueState>(DEFAULT_SMART_QUEUE);
  const libraryRef = useRef<LibraryAsset[]>([]);
  useEffect(() => {
    libraryRef.current = library;
  }, [library]);

  useEffect(() => {
    const snapshot = createHybridSchemaSnapshot(smartQueue, library, DEFAULT_PLATFORM_PROFILES);
    void syncHybridSchemaToIndexedDB(snapshot);
  }, [smartQueue, library]);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);
  const [previewFrame, setPreviewFrame] = useState<PreviewFramePayload | null>(null);
  const [audioLevels, setAudioLevels] = useState<AudioLevelsPayload | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [commandPreview, setCommandPreview] = useState<string>('');
  const [lastError, setLastError] = useState<string | null>(null);
  const [preFlightWarningPrompt, setPreFlightWarningPrompt] = useState<string | null>(null);
  const [preFlightResult, setPreFlightResult] = useState<PreFlightSyncResult | null>(null);
  const [isProbing, setIsProbing] = useState<boolean>(false);
  const [toasts, setToasts] = useState<StudioToastItem[]>([]);
  const [postStreamCountdown, setPostStreamCountdown] =
    useState<PostStreamCountdownPayload | null>(null);
  const [layoutProfiles, setLayoutProfiles] =
    useState<SceneLayoutProfile[]>(INITIAL_LAYOUT_PROFILES);
  const [activeLayoutProfileId, setActiveLayoutProfileId] = useState<string>(
    'layout-horizontal-16x9'
  );
  const [chatMessages, setChatMessages] = useState<UnifiedChatMessage[]>([
    {
      id: 'seed-chat-1',
      platform: 'youtube',
      username: 'alex_tech',
      displayName: 'Alex Systems',
      color: '#FF0000',
      message: '1080p60 CBR stream is super smooth! Ready for multi-platform broadcast.',
      badges: [{ id: 'member', label: 'MEMBER', color: '#2BA640' }],
      timestamp: Date.now() - 12000,
    },
    {
      id: 'seed-chat-2',
      platform: 'twitch',
      username: 'deck_wizard',
      displayName: 'DeckWizard',
      color: '#9146FF',
      message: 'Watching live from Steam Deck OLED — audio loudnorm sounds great!',
      badges: [{ id: 'sub', label: 'SUB', color: '#9146FF' }],
      timestamp: Date.now() - 6000,
    },
    {
      id: 'seed-chat-3',
      platform: 'steam',
      username: 'gordon_freeman',
      displayName: 'GordonFreeman_98',
      color: '#1A9FFF',
      message: 'Steam Store Broadcast feed is live with zero buffering.',
      badges: [{ id: 'steam', label: 'STEAM', color: '#1A9FFF' }],
      timestamp: Date.now() - 2000,
    },
  ]);
  const [chatStatus, setChatStatus] = useState<ChatAggregatorStatus>({
    running: false,
    connectedPlatforms: [],
    totalMessagesReceived: 3,
  });

  const hydratedRef = useRef(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (
      title: string,
      description?: string,
      variant: StudioToastItem['variant'] = 'info',
      durationMs = 4200
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    []
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('local-streamer-theme', theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const applyHydratedState = useCallback((state: PersistedAppState) => {
    setPlaylist(state.playlist || []);
    setPlaylistModeState(state.playlistMode || 'sequential');
    if (state.bufferGuard !== undefined) setBufferGuardState(state.bufferGuard);
    if (state.destinations && state.destinations.length > 0) setDestinations(state.destinations);
    if (state.schedule) setSchedule(state.schedule);
    if (state.metadata) setMetadataState(state.metadata);
    if (state.metadataPresets) setMetadataPresetsState(state.metadataPresets);
    if (state.accounts) setAccountsState(state.accounts);
    if (state.oauthCredentials) setOauthCredentialsState(state.oauthCredentials);
    if (state.sessionHistory) setSessionHistoryState(state.sessionHistory);
    if (state.settings) setSettingsState(state.settings);
    if (state.layoutProfiles && state.layoutProfiles.length > 0) {
      setLayoutProfiles(
        state.layoutProfiles.map((p) => ({
          ...p,
          burnOverlaysIntoStream: p.burnOverlaysIntoStream ?? true,
        }))
      );
    }
    if (state.activeLayoutProfileId) {
      setActiveLayoutProfileId(state.activeLayoutProfileId);
    }
    if (state.uiPreferences) setUiPreferencesState(state.uiPreferences);
    if (state.library) setLibraryState(state.library);
    if (state.smartQueue) setSmartQueueState(state.smartQueue);
    hydratedRef.current = true;
  }, []);

  useEffect(() => {
    const api = window.streamerAPI;
    if (api) {
      api.getSystemHealth().then(setSystemHealth).catch(() => {});
      api.getPersistedState().then(applyHydratedState).catch(() => {
        hydratedRef.current = true;
      });

      const unsubTelemetry = api.onTelemetry((snap) => {
        setTelemetry(snap);
        if (snap.state === 'idle' || snap.state === 'error') {
          setPreviewFrame(null);
          setAudioLevels(null);
        }
      });
      const unsubLog = api.onLog((entry) => {
        setLogs((prev) => {
          const next = [...prev, entry];
          return next.length > 1000 ? next.slice(next.length - 1000) : next;
        });
      });
      const unsubScheduleTick = api.onScheduleTick((sched) => setSchedule(sched));
      const unsubQueue = api.onQueueUpdated
        ? api.onQueueUpdated((payload) => {
            setSmartQueueState(payload.smartQueue);
            setLibraryState(payload.library);
          })
        : () => {};
      const handleAccountUpdate = (updatedAccs: Record<OAuthProvider, ConnectedAccount>) => {
        setAccountsState(updatedAccs);
        const yt = updatedAccs.youtube;
        const tw = updatedAccs.twitch;
        if (yt?.connected || tw?.connected) {
          const activeAcc = yt?.connected ? yt : tw;
          pushToast(
            'Token Cached',
            `Connected ${activeAcc.displayName} (${activeAcc.handle}) via encrypted OS vault.`,
            'success'
          );
        }
      };

      const unsubOAuth = api.onOAuthUpdated
        ? api.onOAuthUpdated(handleAccountUpdate)
        : () => {};
      const unsubAuthState = api.onAuthStateUpdated
        ? api.onAuthStateUpdated(handleAccountUpdate)
        : () => {};
      const unsubPreviewFrame = api.onPreviewFrame
        ? api.onPreviewFrame((payload) => setPreviewFrame(payload))
        : () => {};
      const unsubAudioLevels = api.onAudioLevels
        ? api.onAudioLevels((payload) => setAudioLevels(payload))
        : () => {};
      const unsubPowerCountdown = api.onPostStreamPowerCountdown
        ? api.onPostStreamPowerCountdown((payload) => {
            setPostStreamCountdown(payload.active ? payload : null);
          })
        : () => {};
      const unsubChatMsg = api.onChatMessage
        ? api.onChatMessage((msg) => {
            setChatMessages((prev) => [...prev.slice(-150), msg]);
          })
        : () => {};
      const unsubChatStatus = api.onChatStatus
        ? api.onChatStatus((st) => setChatStatus(st))
        : () => {};
      const unsubRemoteProgress = api.onRemoteMediaProgress
        ? api.onRemoteMediaProgress((progress) => {
            setRemoteImportProgress(
              progress.status === 'ready' || progress.status === 'error' ? null : progress
            );
          })
        : () => {};
      api.getChatStatus?.().then((st) => st && setChatStatus(st)).catch(() => {});

      const healthTimer = setInterval(() => {
        api.getSystemHealth().then(setSystemHealth).catch(() => {});
      }, 2500);

      return () => {
        unsubTelemetry();
        unsubLog();
        unsubScheduleTick();
        unsubQueue();
        unsubOAuth();
        unsubAuthState();
        unsubPreviewFrame();
        unsubAudioLevels();
        unsubPowerCountdown();
        unsubChatMsg();
        unsubChatStatus();
        unsubRemoteProgress();
        clearInterval(healthTimer);
      };
    }

    // Local Node/Vite Server Mode
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => h && setSystemHealth(h))
      .catch(() => {});

    fetch('/api/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((state: PersistedAppState | null) => {
        if (state) applyHydratedState(state);
        else hydratedRef.current = true;
      })
      .catch(() => {
        hydratedRef.current = true;
      });

    const sse = new EventSource('/api/events');
    sse.addEventListener('telemetry', (e: MessageEvent) => {
      try {
        const snap: TelemetrySnapshot = JSON.parse(e.data);
        setTelemetry(snap);
        if (snap.state === 'idle' || snap.state === 'error') {
          setPreviewFrame(null);
          setAudioLevels(null);
        }
      } catch {
        // Ignore
      }
    });
    sse.addEventListener('ffmpeg:preview-frame', (e: MessageEvent) => {
      try {
        setPreviewFrame(JSON.parse(e.data));
      } catch {
        // Ignore
      }
    });
    sse.addEventListener('ffmpeg:audio-levels', (e: MessageEvent) => {
      try {
        setAudioLevels(JSON.parse(e.data));
      } catch {
        // Ignore
      }
    });
    sse.addEventListener('log', (e: MessageEvent) => {
      try {
        const entry: LogEntry = JSON.parse(e.data);
        setLogs((prev) => {
          const next = [...prev, entry];
          return next.length > 1000 ? next.slice(next.length - 1000) : next;
        });
      } catch {
        // Ignore
      }
    });
    sse.addEventListener('schedule', (e: MessageEvent) => {
      try {
        setSchedule(JSON.parse(e.data));
      } catch {
        // Ignore
      }
    });
    sse.addEventListener('queue', (e: MessageEvent) => {
      try {
        const payload = JSON.parse(e.data) as { smartQueue: SmartQueueState; library: LibraryAsset[] };
        setSmartQueueState(payload.smartQueue);
        setLibraryState(payload.library);
      } catch {
        // Ignore
      }
    });
    sse.addEventListener('oauthUpdated', (e: MessageEvent) => {
      try {
        const updatedAccs: Record<OAuthProvider, ConnectedAccount> = JSON.parse(e.data);
        setAccountsState(updatedAccs);
        const activeAcc = updatedAccs.youtube?.connected
          ? updatedAccs.youtube
          : updatedAccs.twitch?.connected
            ? updatedAccs.twitch
            : null;
        if (activeAcc) {
          pushToast(
            'Token Cached',
            `Connected ${activeAcc.displayName} (${activeAcc.handle}) via encrypted OS vault.`,
            'success'
          );
        }
      } catch {
        // Ignore
      }
    });
    sse.addEventListener('auth:state-updated', (e: MessageEvent) => {
      try {
        setAccountsState(JSON.parse(e.data));
      } catch {
        // Ignore
      }
    });
    sse.addEventListener('stateUpdated', (e: MessageEvent) => {
      try {
        const updated: PersistedAppState = JSON.parse(e.data);
        if (updated.sessionHistory) setSessionHistoryState(updated.sessionHistory);
      } catch {
        // Ignore
      }
    });
    sse.addEventListener('remote-progress', (e: MessageEvent) => {
      try {
        const progress: RemoteMediaImportProgress = JSON.parse(e.data);
        setRemoteImportProgress(
          progress.status === 'ready' || progress.status === 'error' ? null : progress
        );
      } catch {
        // Ignore
      }
    });

    const healthTimer = setInterval(() => {
      fetch('/api/health')
        .then((r) => (r.ok ? r.json() : null))
        .then((h) => h && setSystemHealth(h))
        .catch(() => {});
    }, 2500);

    return () => {
      sse.close();
      clearInterval(healthTimer);
    };
  }, [applyHydratedState]);

  useEffect(() => {
    const primaryPath = playlist[0]?.path || '/path/to/video.mp4';
    const enabledDestWithLayout = destinations.find(
      (d) => d.enabled && d.rtmpUrl.trim().length > 0 && d.layoutProfileId
    );
    const activeLayoutProfile =
      layoutProfiles.find((p) => p.id === activeLayoutProfileId) ||
      (enabledDestWithLayout
        ? layoutProfiles.find((p) => p.id === enabledDestWithLayout.layoutProfileId)
        : undefined) ||
      layoutProfiles[0];
    const api = window.streamerAPI;
    if (api) {
      api
        .getCommandPreview({
          filePath: primaryPath,
          destinations,
          settings,
          bufferGuard,
          layoutProfile: activeLayoutProfile,
        })
        .then(setCommandPreview)
        .catch(() => {
          setCommandPreview(buildLocalCommandPreview(primaryPath, destinations));
        });
    } else {
      fetch('/api/stream/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filePath: primaryPath,
          destinations,
          settings,
          bufferGuard,
          layoutProfile: activeLayoutProfile,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((res) => {
          if (res?.command) setCommandPreview(res.command);
          else setCommandPreview(buildLocalCommandPreview(primaryPath, destinations));
        })
        .catch(() => {
          setCommandPreview(buildLocalCommandPreview(primaryPath, destinations));
        });
    }
  }, [playlist, destinations, settings, bufferGuard, layoutProfiles, activeLayoutProfileId]);

  const persistState = useCallback((partial: Partial<PersistedAppState>) => {
    if (!hydratedRef.current) return;
    if (window.streamerAPI) {
      window.streamerAPI.savePersistedState(partial).catch(() => {});
    } else {
      fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(partial),
      }).catch(() => {});
    }
  }, []);

  const addFilesViaDialog = useCallback(async () => {
    setLastError(null);
    const api = window.streamerAPI;
    if (api) {
      setIsProbing(true);
      try {
        const newItems = await api.selectVideoFiles();
        if (newItems.length > 0) {
          setPlaylist((prev) => {
            const next = [...prev, ...newItems];
            persistState({ playlist: next });
            return next;
          });
        }
      } finally {
        setIsProbing(false);
      }
      return;
    }

    setIsProbing(true);
    try {
      const resp = await fetch('/api/dialog/select-videos', { method: 'POST' });
      if (resp.ok) {
        const newItems: MediaItem[] = await resp.json();
        if (newItems.length > 0) {
          setPlaylist((prev) => {
            const next = [...prev, ...newItems];
            persistState({ playlist: next });
            return next;
          });
        }
      }
    } catch {
      // Ignore
    } finally {
      setIsProbing(false);
    }
  }, [persistState]);

  const addDroppedFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setLastError(null);
      setIsProbing(true);

      try {
        const api = window.streamerAPI;
        if (api) {
          const paths: string[] = [];
          for (const file of files) {
            const resolved = api.getFilePathForDroppedFile
              ? api.getFilePathForDroppedFile(file)
              : (file as any).path || '';
            if (resolved) paths.push(resolved);
          }

          if (paths.length > 0) {
            const probed = await api.probeFiles(paths);
            if (probed.length > 0) {
              setPlaylist((prev) => {
                const next = [...prev, ...probed];
                persistState({ playlist: next });
                return next;
              });
              return;
            }
          }
        }

        const addedItems: MediaItem[] = [];
        for (const file of files) {
          const explicitPath = (file as any).path || '';
          const query = new URLSearchParams({
            name: file.name,
            size: String(file.size || 0),
            path: explicitPath,
          });

          const resp = await fetch(`/api/media/upload?${query.toString()}`, {
            method: 'POST',
            body: file,
          });

          if (resp.ok) {
            const item: MediaItem = await resp.json();
            addedItems.push(item);
          }
        }

        if (addedItems.length > 0) {
          setPlaylist((prev) => {
            const next = [...prev, ...addedItems];
            persistState({ playlist: next });
            return next;
          });
        }
      } catch (err: any) {
        setLastError(err?.message || 'Failed to inspect selected video file(s).');
      } finally {
        setIsProbing(false);
      }
    },
    [persistState]
  );

  const inspectRemoteUrl = useCallback(async (rawUrl: string): Promise<InspectRemoteUrlResult> => {
    const clean = rawUrl.trim();
    const api = window.streamerAPI;
    if (api?.inspectRemoteUrl) {
      return api.inspectRemoteUrl(clean);
    }
    const resp = await fetch('/api/media/inspect-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: clean }),
    });
    if (!resp.ok) {
      return {
        ok: false,
        kind: 'direct-url',
        url: clean,
        entries: [],
        ytdlpAvailable: false,
        error: `Failed to inspect URL (HTTP ${resp.status})`,
      };
    }
    return resp.json();
  }, []);

  const importRemoteMedia = useCallback(
    async (
      entries: Array<{
        url: string;
        title?: string;
        youtubeVideoId?: string;
        youtubePlaylistId?: string;
        thumbnailUrl?: string;
        durationSec?: number;
      }>,
      mode: 'cache' | 'direct' = 'cache'
    ): Promise<{ ok: boolean; items: MediaItem[]; errors: string[] }> => {
      setLastError(null);
      setIsProbing(true);
      try {
        const api = window.streamerAPI;
        let result: { ok: boolean; items: MediaItem[]; errors: string[] };
        if (api?.importRemoteMedia) {
          result = await api.importRemoteMedia({ entries, mode });
        } else {
          const resp = await fetch('/api/media/import-remote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ entries, mode }),
          });
          result = resp.ok
            ? await resp.json()
            : { ok: false, items: [], errors: [`HTTP ${resp.status}`] };
        }

        if (result.items.length > 0) {
          setPlaylist((prev) => {
            const next = [...prev, ...result.items];
            persistState({ playlist: next });
            return next;
          });
          pushToast(
            'Remote Media Added',
            `Added ${result.items.length} remote video${result.items.length > 1 ? 's' : ''} to queue.`,
            'success'
          );
        }
        if (result.errors.length > 0) {
          setLastError(result.errors[0]);
          pushToast('Remote Import Error', result.errors[0], 'warning');
        }
        return result;
      } catch (err: any) {
        const msg = err?.message || 'Failed to import remote media.';
        setLastError(msg);
        return { ok: false, items: [], errors: [msg] };
      } finally {
        setIsProbing(false);
        setRemoteImportProgress(null);
      }
    },
    [persistState, pushToast]
  );

  const clearRemoteMediaCache = useCallback(async () => {
    const api = window.streamerAPI;
    let res: { ok: boolean; removedFiles: number; freedBytes: number };
    if (api?.clearRemoteMediaCache) {
      res = await api.clearRemoteMediaCache();
    } else {
      const resp = await fetch('/api/media/clear-cache', { method: 'POST' });
      res = resp.ok ? await resp.json() : { ok: false, removedFiles: 0, freedBytes: 0 };
    }
    if (res.ok) {
      pushToast(
        'Remote Cache Cleared',
        `Cleared ${res.removedFiles} cached file(s) (${(res.freedBytes / (1024 * 1024)).toFixed(1)} MB freed).`,
        'info'
      );
      if (api?.getSystemHealth) {
        api.getSystemHealth().then(setSystemHealth).catch(() => {});
      }
    }
    return res;
  }, [pushToast]);

  const ensureYtdlp = useCallback(async () => {
    const api = window.streamerAPI;
    let res: {
      ok: boolean;
      available: boolean;
      path: string | null;
      version: string;
      error?: string;
    };
    if (api?.ensureYtdlp) {
      res = await api.ensureYtdlp();
    } else {
      const resp = await fetch('/api/media/ensure-ytdlp', { method: 'POST' });
      res = resp.ok
        ? await resp.json()
        : { ok: false, available: false, path: null, version: 'missing', error: `HTTP ${resp.status}` };
    }
    if (res.ok) {
      pushToast('yt-dlp Ready', `Installed yt-dlp (${res.version}).`, 'success');
      if (api?.getSystemHealth) {
        api.getSystemHealth().then(setSystemHealth).catch(() => {});
      }
    } else if (res.error) {
      pushToast('yt-dlp Setup Failed', res.error, 'warning');
    }
    return res;
  }, [pushToast]);

  const addFileByPath = useCallback(
    async (rawPath: string) => {
      const clean = rawPath.trim();
      if (!clean) return;
      if (/^https?:\/\//i.test(clean)) {
        const inspected = await inspectRemoteUrl(clean);
        if (!inspected.ok) {
          setLastError(inspected.error || `Could not inspect "${clean}"`);
          return;
        }
        await importRemoteMedia(inspected.entries, 'cache');
        return;
      }
      setLastError(null);
      setIsProbing(true);

      try {
        const api = window.streamerAPI;
        let items: MediaItem[] = [];
        if (api) {
          items = await api.probeFiles([clean]);
        } else {
          const resp = await fetch('/api/media/probe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filePaths: [clean] }),
          });
          if (resp.ok) {
            items = await resp.json();
          }
        }

        const valid = items.filter((item) => !item.error);
        if (valid.length === 0 && items[0]?.error) {
          setLastError(`Could not load "${clean}": ${items[0].error}`);
          return;
        }

        if (valid.length > 0) {
          setPlaylist((prev) => {
            const next = [...prev, ...valid];
            persistState({ playlist: next });
            return next;
          });
        }
      } finally {
        setIsProbing(false);
      }
    },
    [persistState]
  );

  const reorderPlaylist = useCallback(
    (fromIndex: number, toIndex: number) => {
      setPlaylist((prev) => {
        if (toIndex < 0 || toIndex >= prev.length || fromIndex === toIndex) return prev;
        const copy = [...prev];
        const [moved] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, moved);
        persistState({ playlist: copy });
        return copy;
      });
    },
    [persistState]
  );

  const removePlaylistItem = useCallback(
    (id: string) => {
      setPlaylist((prev) => {
        const next = prev.filter((item) => item.id !== id);
        persistState({ playlist: next });
        return next;
      });
    },
    [persistState]
  );

  const setPlaylistMode = useCallback(
    (mode: PlaylistMode) => {
      setPlaylistModeState(mode);
      persistState({ playlistMode: mode });
    },
    [persistState]
  );

  const setBufferGuard = useCallback(
    (enabled: boolean) => {
      setBufferGuardState(enabled);
      persistState({ bufferGuard: enabled });
      pushToast(
        enabled ? 'Transcode + Pad (+3s Guard) Enabled' : 'Pure Stream Copy (-c:v copy) Active',
        enabled
          ? 'Applies +3s pre-roll/post-roll video frame padding via H.264 re-encoding (uses CPU/GPU).'
          : 'Zero video re-encoding on the primary broadcast stream.',
        enabled ? 'warning' : 'success'
      );
    },
    [persistState, pushToast]
  );

  const updateDestination = useCallback(
    (id: string, patch: Partial<StreamDestination>) => {
      setDestinations((prev) => {
        const next = prev.map((d) => (d.id === id ? { ...d, ...patch } : d));
        persistState({ destinations: next });
        return next;
      });
    },
    [persistState]
  );

  const addCustomDestination = useCallback(() => {
    setDestinations((prev) => {
      const customCount = prev.filter((d) => d.platform === 'custom').length + 1;
      const newDest: StreamDestination = {
        id: `dest-custom-${Date.now()}`,
        platform: 'custom',
        name: `Custom RTMP #${customCount}`,
        rtmpUrl: 'rtmp://127.0.0.1:1935/live',
        streamKey: '',
        enabled: true,
        status: 'idle',
      };
      const next = [...prev, newDest];
      persistState({ destinations: next });
      return next;
    });
  }, [persistState]);

  const removeDestination = useCallback(
    (id: string) => {
      setDestinations((prev) => {
        const next = prev.filter((d) => d.id !== id);
        persistState({ destinations: next });
        return next;
      });
    },
    [persistState]
  );

  const configureSchedule = useCallback(async (nextSchedule: ScheduleConfig) => {
    const normalized = normalizeScheduleConfig(nextSchedule, Date.now());
    const api = window.streamerAPI;
    if (api) {
      const updated = await api.configureSchedule(normalized);
      setSchedule(updated);
    } else {
      try {
        const resp = await fetch('/api/schedule', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(normalized),
        });
        if (resp.ok) {
          setSchedule(await resp.json());
        } else {
          setSchedule(normalized);
        }
      } catch {
        setSchedule(normalized);
      }
    }
  }, []);

  // --- Localization, Media Library & Smart Queue ---
  const updateUiPreferences = useCallback(
    (patch: Partial<UiPreferences>) => {
      setUiPreferencesState((prev) => {
        const next = { ...prev, ...patch };
        persistState({ uiPreferences: next });
        return next;
      });
    },
    [persistState]
  );

  const updateSmartQueue = useCallback(
    (next: SmartQueueState) => {
      setSmartQueueState(next);
      persistState({ smartQueue: next });
    },
    [persistState]
  );

  const updateLibrary = useCallback(
    (next: LibraryAsset[]) => {
      setLibraryState(next);
      persistState({ library: next });
    },
    [persistState]
  );

  /** Probes dropped/selected files and adds them to the persistent media library. Returns the new assets. */
  const ingestFilesToLibrary = useCallback(
    async (fileList: FileList | File[]): Promise<LibraryAsset[]> => {
      const files = Array.from(fileList);
      if (files.length === 0) return [];
      setIsProbing(true);
      try {
        const api = window.streamerAPI;
        let probed: MediaItem[] = [];

        if (api) {
          const paths: string[] = [];
          for (const file of files) {
            const resolved = api.getFilePathForDroppedFile
              ? api.getFilePathForDroppedFile(file)
              : (file as any).path || '';
            if (resolved) paths.push(resolved);
          }
          if (paths.length > 0) probed = await api.probeFiles(paths);
        } else {
          for (const file of files) {
            const query = new URLSearchParams({
              name: file.name,
              size: String(file.size || 0),
              path: (file as any).path || '',
            });
            const resp = await fetch(`/api/media/upload?${query.toString()}`, {
              method: 'POST',
              body: file,
            });
            if (resp.ok) probed.push(await resp.json());
          }
        }

        const valid = probed.filter((m) => !m.error);
        if (valid.length === 0) {
          if (probed[0]?.error) setLastError(`Could not read "${probed[0].name}": ${probed[0].error}`);
          return [];
        }

        const known = new Set(libraryRef.current.map((a) => a.path));
        const created: LibraryAsset[] = valid
          .filter((m) => !known.has(m.path))
          .map((item) => mediaItemToLibraryAsset(item));
        if (created.length > 0) {
          const next = [...libraryRef.current, ...created];
          libraryRef.current = next;
          setLibraryState(next);
          persistState({ library: next });
        }
        return created;
      } catch (err: any) {
        setLastError(err?.message || 'Failed to add video(s) to the media library.');
        return [];
      } finally {
        setIsProbing(false);
      }
    },
    [persistState]
  );

  // --- Metadata & Preset Actions ---
  const updateMetadata = useCallback(
    (patch: Partial<BroadcastMetadata>) => {
      setMetadataState((prev) => {
        const next = { ...prev, ...patch };
        persistState({ metadata: next });
        return next;
      });
    },
    [persistState]
  );

  const saveMetadataPreset = useCallback(
    (name: string) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      setMetadataPresetsState((prev) => {
        const newPreset: MetadataPreset = {
          id: `preset-${Date.now()}`,
          name: cleanName,
          createdAt: new Date().toISOString(),
          metadata: { ...metadata },
        };
        const next = [newPreset, ...prev];
        persistState({ metadataPresets: next });
        return next;
      });
    },
    [metadata, persistState]
  );

  const loadMetadataPreset = useCallback(
    (presetId: string) => {
      const found = metadataPresets.find((p) => p.id === presetId);
      if (!found) return;
      setMetadataState((prev) => {
        // Presets without their own thumbnail keep the currently selected custom thumbnail
        const presetHasThumb = Boolean(found.metadata.thumbnailDataUrl || found.metadata.thumbnailPath);
        const next: BroadcastMetadata = presetHasThumb
          ? { ...found.metadata }
          : {
              ...found.metadata,
              thumbnailPath: prev.thumbnailPath,
              thumbnailDataUrl: prev.thumbnailDataUrl,
              thumbnailWidth: prev.thumbnailWidth,
              thumbnailHeight: prev.thumbnailHeight,
            };
        persistState({ metadata: next });
        return next;
      });
    },
    [metadataPresets, persistState]
  );

  const deleteMetadataPreset = useCallback(
    (presetId: string) => {
      setMetadataPresetsState((prev) => {
        const next = prev.filter((p) => p.id !== presetId);
        persistState({ metadataPresets: next });
        return next;
      });
    },
    [persistState]
  );

  const selectThumbnailImage = useCallback(async () => {
    const api = window.streamerAPI;
    if (api && api.selectImageFile) {
      const res = await api.selectImageFile();
      if (res) {
        try {
          const norm = await normalizeThumbnailDataUrl(res.dataUrl);
          updateMetadata({
            thumbnailPath: res.path,
            thumbnailDataUrl: norm.dataUrl,
            thumbnailWidth: norm.width,
            thumbnailHeight: norm.height,
          });
        } catch {
          pushToast(
            'Thumbnail Not Supported',
            'This image could not be decoded. Please choose a JPG or PNG file.',
            'warning'
          );
        }
      }
    }
  }, [updateMetadata, pushToast]);

  const syncMetadataNow = useCallback(async (): Promise<PreFlightSyncResult> => {
    pushToast(
      'Pushing Broadcast Metadata...',
      'Syncing live title, description, category, and thumbnail to connected APIs.',
      'loading',
      2200
    );
    const api = window.streamerAPI;
    if (api && api.syncBroadcastMetadata) {
      const res = await api.syncBroadcastMetadata(metadata);
      if (res.updatedDestinations) {
        setDestinations(res.updatedDestinations);
      }
      pushToast(
        res.ok ? 'Live Title Pushed' : 'Pre-Flight Sync Warning',
        res.ok
          ? `Updated broadcast metadata for "${metadata.title.slice(0, 44)}".`
          : res.warningMessage || 'Check account connection status.',
        res.ok ? 'success' : 'warning'
      );
      return res;
    }
    const resp = await fetch('/api/metadata/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    });
    const res: PreFlightSyncResult = await resp.json();
    if (res.updatedDestinations) {
      setDestinations(res.updatedDestinations);
    }
    pushToast(
      res.ok ? 'Live Title Pushed' : 'Pre-Flight Sync Warning',
      res.ok
        ? `Updated broadcast metadata for "${metadata.title.slice(0, 44)}".`
        : res.warningMessage || 'Check account connection status.',
      res.ok ? 'success' : 'warning'
    );
    return res;
  }, [metadata, pushToast]);

  const searchTwitchCategories = useCallback(
    async (query: string): Promise<TwitchCategoryOption[]> => {
      const api = window.streamerAPI;
      if (api && api.searchTwitchCategories) {
        return api.searchTwitchCategories(query);
      }
      const resp = await fetch(`/api/twitch/categories?q=${encodeURIComponent(query)}`);
      if (resp.ok) return resp.json();
      return [];
    },
    []
  );

  // --- OAuth 2.0 & Accounts Actions ---
  const startOAuthHandshake = useCallback(
    async (provider: OAuthProvider) => {
      pushToast(
        provider === 'youtube' ? 'Connecting to Google...' : 'Connecting to Twitch...',
        'Listening on local loopback 127.0.0.1:8989 for OAuth 2.0 callback.',
        'loading',
        3500
      );
      const api = window.streamerAPI;
      if (api && api.startOAuthFlow) {
        return api.startOAuthFlow(provider);
      }
      const resp = await fetch('/api/oauth/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      const data = await resp.json();
      if (data?.authUrl) {
        window.open(data.authUrl, '_blank', 'noopener,noreferrer');
      }
      return data;
    },
    [pushToast]
  );

  const connectWithAccessToken = useCallback(
    async (payload: {
      provider: OAuthProvider;
      accessToken: string;
      refreshToken?: string;
      clientId?: string;
    }) => {
      pushToast(
        payload.provider === 'youtube'
          ? 'Verifying YouTube Access Token...'
          : 'Verifying Twitch Access Token...',
        'Querying live channel profile and stream key endpoints.',
        'loading',
        2500
      );

      const api = window.streamerAPI;
      if (api && api.connectWithAccessToken) {
        const res = await api.connectWithAccessToken(payload);
        if (res.ok && res.account) {
          setAccountsState((prev) => ({ ...prev, [payload.provider]: res.account! }));
          if (res.discoveredStreamKey) {
            setDestinations((prev) =>
              prev.map((d) =>
                d.platform === payload.provider
                  ? {
                      ...d,
                      rtmpUrl: res.discoveredRtmpUrl || d.rtmpUrl,
                      streamKey: res.discoveredStreamKey || d.streamKey,
                    }
                  : d
              )
            );
          }
          pushToast(
            'Channel Connected & Verified',
            `Linked ${res.account.displayName} (${res.account.handle}) • ${res.account.subscriberOrFollowerCount}`,
            'success'
          );
        } else if (res.error) {
          pushToast('Token Verification Failed', res.error, 'warning', 5500);
        }
        return res;
      }

      const resp = await fetch('/api/oauth/connect-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const res = await resp.json();
      if (res.ok && res.account) {
        setAccountsState((prev) => ({ ...prev, [payload.provider]: res.account }));
        if (res.discoveredStreamKey) {
          setDestinations((prev) =>
            prev.map((d) =>
              d.platform === payload.provider
                ? {
                    ...d,
                    rtmpUrl: res.discoveredRtmpUrl || d.rtmpUrl,
                    streamKey: res.discoveredStreamKey || d.streamKey,
                  }
                : d
            )
          );
        }
        pushToast(
          'Channel Connected & Verified',
          `Linked ${res.account.displayName} (${res.account.handle}) • ${res.account.subscriberOrFollowerCount}`,
          'success'
        );
      } else if (res.error) {
        pushToast('Token Verification Failed', res.error, 'warning', 5500);
      }
      return res;
    },
    [pushToast]
  );

  const disconnectOAuthAccount = useCallback(
    async (provider: OAuthProvider) => {
      const api = window.streamerAPI;
      if (api && api.disconnectOAuthAccount) {
        const updated = await api.disconnectOAuthAccount(provider);
        setAccountsState(updated);
        pushToast(
          'Account Disconnected',
          `Cleared cached ${provider === 'youtube' ? 'YouTube' : 'Twitch'} OAuth token from vault.`,
          'info'
        );
        return;
      }
      const resp = await fetch('/api/oauth/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      if (resp.ok) {
        setAccountsState(await resp.json());
        pushToast(
          'Account Disconnected',
          `Cleared cached ${provider === 'youtube' ? 'YouTube' : 'Twitch'} OAuth token from vault.`,
          'info'
        );
      }
    },
    [pushToast]
  );

  const refreshOAuthToken = useCallback(
    async (provider: OAuthProvider) => {
      const api = window.streamerAPI;
      if (api && api.refreshOAuthToken) {
        const res = await api.refreshOAuthToken(provider);
        if (res.account) {
          setAccountsState((prev) => ({ ...prev, [provider]: res.account! }));
          pushToast('Token Cached', `Refreshed ${res.account.displayName} OAuth token.`, 'success');
        }
        return res;
      }
      const resp = await fetch('/api/oauth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      const res = await resp.json();
      if (res.account) {
        setAccountsState((prev) => ({ ...prev, [provider]: res.account }));
        pushToast('Token Cached', `Refreshed ${res.account.displayName} OAuth token.`, 'success');
      }
      return res;
    },
    [pushToast]
  );

  const updateOAuthCredentials = useCallback(
    (patch: Partial<OAuthClientCredentials>) => {
      setOauthCredentialsState((prev) => {
        const next = { ...prev, ...patch };
        persistState({ oauthCredentials: next });
        return next;
      });
    },
    [persistState]
  );

  // --- Global Engine Settings ---
  const updateSettings = useCallback(
    (patch: Partial<GlobalEngineSettings>) => {
      setSettingsState((prev) => {
        const next = { ...prev, ...patch };
        persistState({ settings: next });
        return next;
      });
    },
    [persistState]
  );

  const clearSessionHistory = useCallback(() => {
    setSessionHistoryState([]);
    persistState({ sessionHistory: [] });
  }, [persistState]);

  // --- Broadcast Start / Stop / Emergency BRB Controls ---
  const startBroadcast = useCallback(
    async (skipPreFlight = false): Promise<StartBroadcastResponse> => {
      setLastError(null);
      setPreFlightWarningPrompt(null);
      setPreFlightResult(null);

      const enabledDestWithLayout = destinations.find(
        (d) => d.enabled && d.rtmpUrl.trim().length > 0 && d.layoutProfileId
      );
      const activeLayoutProfile =
        layoutProfiles.find((p) => p.id === activeLayoutProfileId) ||
        (enabledDestWithLayout
          ? layoutProfiles.find((p) => p.id === enabledDestWithLayout.layoutProfileId)
          : undefined) ||
        layoutProfiles[0];

      const payload = {
        playlist,
        playlistMode,
        bufferGuard,
        destinations,
        metadata,
        settings,
        layoutProfile: activeLayoutProfile,
        skipPreFlight,
        startIndex: 0,
      };

      const api = window.streamerAPI;
      if (api) {
        const res = await api.startBroadcast(payload);
        if (res.preFlightResult) {
          setPreFlightResult(res.preFlightResult);
          if (res.preFlightResult.updatedDestinations) {
            setDestinations(res.preFlightResult.updatedDestinations);
          }
          const thumbWarn = res.preFlightResult.platformResults.find((r) => r.thumbnailWarning);
          if (thumbWarn?.thumbnailWarning) {
            pushToast('Custom Thumbnail Not Applied', thumbWarn.thumbnailWarning, 'warning', 9000);
          }
        }
        if (res.preFlightFailedPrompt && res.preFlightWarning) {
          setPreFlightWarningPrompt(res.preFlightWarning);
          return res;
        }
        if (!res.ok && res.error) setLastError(res.error);
        return res;
      }

      const resp = await fetch('/api/stream/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const res: StartBroadcastResponse = await resp.json();
      if (res.preFlightResult) {
        setPreFlightResult(res.preFlightResult);
        if (res.preFlightResult.updatedDestinations) {
          setDestinations(res.preFlightResult.updatedDestinations);
        }
      }
      if (res.preFlightFailedPrompt && res.preFlightWarning) {
        setPreFlightWarningPrompt(res.preFlightWarning);
        return res;
      }
      if (!res.ok && res.error) setLastError(res.error);
      return res;
    },
    [
      playlist,
      playlistMode,
      bufferGuard,
      destinations,
      metadata,
      settings,
      layoutProfiles,
      activeLayoutProfileId,
      pushToast,
    ]
  );

  const stopBroadcast = useCallback(async (force = false) => {
    const api = window.streamerAPI;
    if (api) {
      return api.stopBroadcast(force);
    }
    const resp = await fetch('/api/stream/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force }),
    });
    return resp.json();
  }, []);

  const toggleBrbSlate = useCallback(async (active: boolean) => {
    const api = window.streamerAPI;
    if (api && api.toggleBrbSlate) {
      return api.toggleBrbSlate(active);
    }
    const resp = await fetch('/api/stream/brb', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active }),
    });
    return resp.json();
  }, []);

  const runScheduledSlotNow = useCallback(
    async (slot: ScheduledBroadcastSlot) => {
      if (slot.layoutProfileId) {
        setActiveLayoutProfileId(slot.layoutProfileId);
        persistState({ activeLayoutProfileId: slot.layoutProfileId });
      }
      if (slot.playlistMode) {
        setPlaylistModeState(slot.playlistMode);
        persistState({ playlistMode: slot.playlistMode });
      }
      if (slot.customStreamTitle && slot.customStreamTitle.trim()) {
        setMetadataState((prev) => {
          const next = { ...prev, title: slot.customStreamTitle!.trim() };
          persistState({ metadata: next });
          return next;
        });
      }

      const nowMs = Date.now();
      const logEntry = createScheduleLog(
        slot.title,
        'triggered',
        `Manually launched scheduled slot "${slot.title}".`,
        slot.id,
        nowMs
      );

      await configureSchedule({
        ...schedule,
        activeSlotId: slot.id,
        activeSlotTitle: slot.title,
        activeSlotEndMs: slot.durationMinutes > 0 ? nowMs + slot.durationMinutes * 60_000 : null,
        activeSlotRemainingSec: slot.durationMinutes > 0 ? slot.durationMinutes * 60 : null,
        endAction: slot.endAction || 'stop-stream',
        executionLogs: [logEntry, ...(schedule.executionLogs || [])],
      });

      pushToast('Launching Scheduled Slot', `Starting "${slot.title}" now...`, 'info');
      await startBroadcast(false);
    },
    [configureSchedule, persistState, pushToast, schedule, startBroadcast]
  );

  const clearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  // --- Dynamic Scene & Layout Designer Actions ---
  const selectLayoutProfile = useCallback(
    (profileId: string) => {
      setActiveLayoutProfileId(profileId);
      persistState({ activeLayoutProfileId: profileId });
      const target = layoutProfiles.find((p) => p.id === profileId);
      if (target) {
        const api = window.streamerAPI;
        if (api?.updateLiveSceneLayout) {
          api.updateLiveSceneLayout(target);
        } else {
          fetch('/api/stream/layout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(target),
          }).catch(() => {});
        }
      }
    },
    [layoutProfiles, persistState]
  );

  const updateLayoutProfile = useCallback(
    (updated: SceneLayoutProfile) => {
      setLayoutProfiles((prev) => {
        const next = prev.map((p) => (p.id === updated.id ? updated : p));
        persistState({ layoutProfiles: next });
        return next;
      });
      if (updated.id === activeLayoutProfileId) {
        const api = window.streamerAPI;
        if (api?.updateLiveSceneLayout) {
          api.updateLiveSceneLayout(updated);
        } else {
          fetch('/api/stream/layout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updated),
          }).catch(() => {});
        }
      }
    },
    [activeLayoutProfileId, persistState]
  );

  const selectBrbMediaFile = useCallback(
    async (type: 'video' | 'image') => {
      const api = window.streamerAPI;
      if (api?.selectBrbMediaFile) {
        const res = await api.selectBrbMediaFile(type);
        if (res?.path) {
          if (type === 'video') {
            updateSettings({
              brbSlateSourceType: 'video',
              brbCustomVideoPath: res.path,
            });
            pushToast('BRB Video Selected', `Set loop video: ${res.name}`, 'success');
          } else {
            updateSettings({
              brbSlateSourceType: 'image',
              brbCustomImagePath: res.path,
            });
            pushToast('BRB Image Selected', `Set card image: ${res.name}`, 'success');
          }
          return res;
        }
      }
      return null;
    },
    [updateSettings, pushToast]
  );

  const assignDestinationLayout = useCallback(
    (destinationId: string, layoutProfileId: string) => {
      setDestinations((prev) => {
        const next = prev.map((d) =>
          d.id === destinationId ? { ...d, layoutProfileId } : d
        );
        persistState({ destinations: next });
        return next;
      });
    },
    [persistState]
  );

  // --- Multi-Platform Chat Aggregator Actions ---
  const startChatAggregator = useCallback(
    async (opts?: {
      twitchChannel?: string;
      youtubeUrlOrId?: string;
      youtubeBroadcastId?: string;
      youtubeLiveChatId?: string;
      steamBroadcastId?: string;
      enableDemoPulse?: boolean;
    }) => {
      const api = window.streamerAPI;
      if (api && api.startChatAggregator) {
        const status = await api.startChatAggregator(opts);
        setChatStatus(status);
        pushToast(
          'Live Chat Bus Connected',
          `Aggregating real-time messages across Twitch${status.twitchChannel ? ` (#${status.twitchChannel})` : ''}, YouTube Live${status.youtubeVideoId ? ` (${status.youtubeVideoId})` : ''}, and Steam Broadcast.`,
          'success'
        );
        return;
      }
      setChatStatus((prev) => ({
        ...prev,
        running: true,
        twitchChannel: opts?.twitchChannel || 'localstreamer',
      }));
    },
    [pushToast]
  );

  const stopChatAggregator = useCallback(async () => {
    const api = window.streamerAPI;
    if (api && api.stopChatAggregator) {
      const status = await api.stopChatAggregator();
      setChatStatus(status);
      pushToast('Live Chat Bus Stopped', 'Paused multi-platform chat ingestion.', 'info');
      return;
    }
    setChatStatus((prev) => ({ ...prev, running: false }));
  }, [pushToast]);

  const sendSimulatedChat = useCallback(
    async (payload: { platform: ChatPlatformOrigin; username?: string; message: string }) => {
      const api = window.streamerAPI;
      if (api && api.sendSimulatedChatMessage) {
        await api.sendSimulatedChatMessage(payload);
        return;
      }
      const display = (payload.username || 'StudioHost').trim();
      const fallbackMsg: UnifiedChatMessage = {
        id: `sim-${Date.now()}`,
        platform: payload.platform,
        username: display.toLowerCase(),
        displayName: display,
        avatarUrl: '',
        color:
          payload.platform === 'twitch'
            ? '#9146FF'
            : payload.platform === 'youtube'
              ? '#FF0000'
              : '#3EA6FF',
        message: payload.message,
        badges: [{ id: 'host', label: 'STUDIO', color: '#3EA6FF' }],
        timestamp: Date.now(),
      };
      setChatMessages((prev) => [...prev.slice(-79), fallbackMsg]);
    },
    []
  );

  const cancelPostStreamPowerAction = useCallback(async () => {
    setPostStreamCountdown(null);
    const api = window.streamerAPI;
    if (api && api.cancelPostStreamPowerAction) {
      await api.cancelPostStreamPowerAction();
    }
    pushToast(
      'Auto Power Action Cancelled',
      'Your system will remain awake and running.',
      'info'
    );
  }, [pushToast]);

  const executePowerActionNow = useCallback(async (action: PostStreamPowerAction) => {
    setPostStreamCountdown(null);
    const api = window.streamerAPI;
    if (api && api.executePowerActionNow) {
      return api.executePowerActionNow(action);
    }
    return { ok: true };
  }, []);

  const quitApplication = useCallback(async () => {
    const api = window.streamerAPI;
    if (api && api.quitApplication) {
      return api.quitApplication();
    }
    if (api && api.executePowerActionNow) {
      return api.executePowerActionNow('quit-app');
    }
    window.close();
    return { ok: true };
  }, []);

  const exportConfigBundle = useCallback(async () => {
    const api = window.streamerAPI;
    if (api && api.exportConfigBundle) {
      const res = await api.exportConfigBundle();
      if (res.ok && res.path) {
        pushToast('Configuration Exported', `Saved studio backup to ${res.path}`, 'success');
      } else if (res.error) {
        pushToast('Export Failed', res.error, 'warning');
      }
      return res;
    }
    // Browser / Fallback JSON download
    const blob = new Blob(
      [
        JSON.stringify(
          {
            version: '1.1.0',
            exportedAt: new Date().toISOString(),
            playlistMode,
            bufferGuard,
            destinations,
            metadata,
            metadataPresets,
            settings,
            layoutProfiles,
            activeLayoutProfileId,
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `localstreamer-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Configuration Exported', 'Downloaded studio configuration JSON.', 'success');
    return { ok: true };
  }, [
    playlistMode,
    bufferGuard,
    destinations,
    metadata,
    metadataPresets,
    settings,
    layoutProfiles,
    activeLayoutProfileId,
    pushToast,
  ]);

  const importConfigBundle = useCallback(async () => {
    const api = window.streamerAPI;
    if (api && api.importConfigBundle) {
      const res = await api.importConfigBundle();
      if (res.ok && res.state) {
        applyHydratedState(res.state);
        pushToast(
          'Configuration Restored',
          'Imported destinations, metadata presets, and studio settings.',
          'success'
        );
      } else if (res.error) {
        pushToast('Import Failed', res.error, 'warning');
      }
      return res;
    }
    return { ok: false };
  }, [applyHydratedState, pushToast]);

  const destinationsWithLiveStatus: StreamDestination[] = destinations.map((d) => {
    const liveStatus: DestinationStatus | undefined = telemetry.destinations[d.id];
    return {
      ...d,
      status: telemetry.state === 'idle' ? 'idle' : liveStatus || (d.enabled ? 'connecting' : 'idle'),
    };
  });

  return {
    theme,
    toggleTheme,
    activeTab,
    setActiveTab,
    controlRoomTab,
    setControlRoomTab,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    isProbing,
    systemHealth,
    playlist,
    playlistMode,
    bufferGuard,
    destinations: destinationsWithLiveStatus,
    schedule,
    metadata,
    metadataPresets,
    accounts,
    oauthCredentials,
    sessionHistory,
    settings,
    telemetry,
    previewFrame,
    audioLevels,
    logs,
    commandPreview,
    lastError,
    setLastError,
    preFlightWarningPrompt,
    setPreFlightWarningPrompt,
    preFlightResult,
    setPreFlightResult,
    toasts,
    pushToast,
    dismissToast,
    addFilesViaDialog,
    addDroppedFiles,
    addFileByPath,
    inspectRemoteUrl,
    importRemoteMedia,
    clearRemoteMediaCache,
    ensureYtdlp,
    remoteImportProgress,
    reorderPlaylist,
    removePlaylistItem,
    setPlaylistMode,
    setBufferGuard,
    updateDestination,
    addCustomDestination,
    removeDestination,
    configureSchedule,
    runScheduledSlotNow,
    uiPreferences,
    updateUiPreferences,
    library,
    updateLibrary,
    ingestFilesToLibrary,
    smartQueue,
    updateSmartQueue,
    updateMetadata,
    saveMetadataPreset,
    loadMetadataPreset,
    deleteMetadataPreset,
    selectThumbnailImage,
    syncMetadataNow,
    searchTwitchCategories,
    startOAuthHandshake,
    connectWithAccessToken,
    disconnectOAuthAccount,
    refreshOAuthToken,
    updateOAuthCredentials,
    updateSettings,
    clearSessionHistory,
    startBroadcast,
    stopBroadcast,
    toggleBrbSlate,
    selectBrbMediaFile,
    clearLogs,
    postStreamCountdown,
    cancelPostStreamPowerAction,
    executePowerActionNow,
    quitApplication,
    exportConfigBundle,
    importConfigBundle,
    layoutProfiles,
    activeLayoutProfileId,
    selectLayoutProfile,
    updateLayoutProfile,
    assignDestinationLayout,
    chatMessages,
    chatStatus,
    startChatAggregator,
    stopChatAggregator,
    sendSimulatedChat,
  };
}
