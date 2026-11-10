import { useCallback, useEffect, useRef, useState } from 'react';
import { StudioToastItem } from '../components/StudioToast';
import { normalizeThumbnailDataUrl } from '../lib/thumbnail';
import {
  AudioLevelsPayload,
  BroadcastMetadata,
  BroadcastSessionRecord,
  ConnectedAccount,
  ControlRoomTab,
  DestinationStatus,
  GlobalEngineSettings,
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
  ScheduleConfig,
  StartBroadcastResponse,
  StreamDestination,
  StudioNavTab,
  SystemHealthInfo,
  TelemetrySnapshot,
  TwitchCategoryOption,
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
  },
  {
    id: 'dest-twitch',
    platform: 'twitch',
    name: 'Twitch',
    rtmpUrl: 'rtmp://live.twitch.tv/app',
    streamKey: '',
    enabled: false,
    status: 'idle',
  },
  {
    id: 'dest-kick',
    platform: 'kick',
    name: 'Kick',
    rtmpUrl: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app',
    streamKey: '',
    enabled: false,
    status: 'idle',
  },
  {
    id: 'dest-custom',
    platform: 'custom',
    name: 'Custom RTMP',
    rtmpUrl: 'rtmp://127.0.0.1:1935/live',
    streamKey: 'stream-key',
    enabled: false,
    status: 'idle',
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

      const healthTimer = setInterval(() => {
        api.getSystemHealth().then(setSystemHealth).catch(() => {});
      }, 2500);

      return () => {
        unsubTelemetry();
        unsubLog();
        unsubScheduleTick();
        unsubOAuth();
        unsubAuthState();
        unsubPreviewFrame();
        unsubAudioLevels();
        unsubPowerCountdown();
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
    const api = window.streamerAPI;
    if (api) {
      api
        .getCommandPreview({ filePath: primaryPath, destinations, settings, bufferGuard })
        .then(setCommandPreview)
        .catch(() => {
          setCommandPreview(buildLocalCommandPreview(primaryPath, destinations));
        });
    } else {
      fetch('/api/stream/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: primaryPath, destinations, settings, bufferGuard }),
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
  }, [playlist, destinations, settings, bufferGuard]);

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

  const addFileByPath = useCallback(
    async (rawPath: string) => {
      const clean = rawPath.trim();
      if (!clean) return;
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
    const api = window.streamerAPI;
    if (api) {
      const updated = await api.configureSchedule(nextSchedule);
      setSchedule(updated);
    } else {
      const resp = await fetch('/api/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextSchedule),
      });
      if (resp.ok) {
        setSchedule(await resp.json());
      } else {
        setSchedule(nextSchedule);
      }
    }
  }, []);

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

      const payload = {
        playlist,
        playlistMode,
        bufferGuard,
        destinations,
        metadata,
        settings,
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
    [playlist, playlistMode, bufferGuard, destinations, metadata, settings, pushToast]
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

  const clearLogs = useCallback(() => {
    setLogs([]);
  }, []);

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
            version: '1.0.0',
            exportedAt: new Date().toISOString(),
            playlistMode,
            bufferGuard,
            destinations,
            metadata,
            metadataPresets,
            settings,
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
  }, [playlistMode, bufferGuard, destinations, metadata, metadataPresets, settings, pushToast]);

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
    reorderPlaylist,
    removePlaylistItem,
    setPlaylistMode,
    setBufferGuard,
    updateDestination,
    addCustomDestination,
    removeDestination,
    configureSchedule,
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
    clearLogs,
    postStreamCountdown,
    cancelPostStreamPowerAction,
    executePowerActionNow,
    quitApplication,
    exportConfigBundle,
    importConfigBundle,
  };
}
