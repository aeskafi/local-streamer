import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DestinationStatus,
  LogEntry,
  MediaItem,
  PersistedAppState,
  PlaylistMode,
  ScheduleConfig,
  StreamDestination,
  SystemHealthInfo,
  TelemetrySnapshot,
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

  const [systemHealth, setSystemHealth] = useState<SystemHealthInfo>(INITIAL_HEALTH);
  const [playlist, setPlaylist] = useState<MediaItem[]>([]);
  const [playlistMode, setPlaylistModeState] = useState<PlaylistMode>('sequential');
  const [bufferGuard, setBufferGuardState] = useState<boolean>(true);
  const [destinations, setDestinations] = useState<StreamDestination[]>(INITIAL_DESTINATIONS);
  const [schedule, setSchedule] = useState<ScheduleConfig>({
    enabled: false,
    targetIsoTime: null,
    remainingSec: null,
    triggered: false,
  });
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [commandPreview, setCommandPreview] = useState<string>('');
  const [lastError, setLastError] = useState<string | null>(null);
  const [isProbing, setIsProbing] = useState<boolean>(false);

  const hydratedRef = useRef(false);

  // Sync theme to document root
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

  // Hydrate initial persisted state and subscribe to Electron IPC or Local Server SSE
  useEffect(() => {
    const api = window.streamerAPI;
    if (api) {
      api.getSystemHealth().then(setSystemHealth).catch(() => {});
      api.getPersistedState().then((state) => {
        setPlaylist(state.playlist || []);
        setPlaylistModeState(state.playlistMode || 'sequential');
        if (state.destinations && state.destinations.length > 0) {
          setDestinations(state.destinations);
        }
        if (state.schedule) {
          setSchedule(state.schedule);
        }
        hydratedRef.current = true;
      });

      const unsubTelemetry = api.onTelemetry((snap) => setTelemetry(snap));
      const unsubLog = api.onLog((entry) => {
        setLogs((prev) => {
          const next = [...prev, entry];
          return next.length > 1000 ? next.slice(next.length - 1000) : next;
        });
      });
      const unsubScheduleTick = api.onScheduleTick((sched) => setSchedule(sched));

      const healthTimer = setInterval(() => {
        api.getSystemHealth().then(setSystemHealth).catch(() => {});
      }, 2500);

      return () => {
        unsubTelemetry();
        unsubLog();
        unsubScheduleTick();
        clearInterval(healthTimer);
      };
    }

    // Local Node/Vite Server Mode (when opened in browser at http://localhost:5173)
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => h && setSystemHealth(h))
      .catch(() => {});

    fetch('/api/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((state: PersistedAppState | null) => {
        if (state) {
          setPlaylist(state.playlist || []);
          setPlaylistModeState(state.playlistMode || 'sequential');
          if (state.destinations && state.destinations.length > 0) {
            setDestinations(state.destinations);
          }
          if (state.schedule) {
            setSchedule(state.schedule);
          }
        }
        hydratedRef.current = true;
      })
      .catch(() => {
        hydratedRef.current = true;
      });

    const sse = new EventSource('/api/events');
    sse.addEventListener('telemetry', (e: MessageEvent) => {
      try {
        setTelemetry(JSON.parse(e.data));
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
  }, []);

  // Update command preview whenever playlist or destinations change
  useEffect(() => {
    const primaryPath = playlist[0]?.path || '/path/to/video.mp4';
    const api = window.streamerAPI;
    if (api) {
      api
        .getCommandPreview({ filePath: primaryPath, destinations })
        .then(setCommandPreview)
        .catch(() => {
          setCommandPreview(buildLocalCommandPreview(primaryPath, destinations));
        });
    } else {
      fetch('/api/stream/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: primaryPath, destinations }),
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
  }, [playlist, destinations]);

  const persistState = useCallback(
    (partial: {
      playlist?: MediaItem[];
      playlistMode?: PlaylistMode;
      destinations?: StreamDestination[];
      schedule?: ScheduleConfig;
    }) => {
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
    },
    []
  );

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

    // Local Server Native OS Dialog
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
            if (resolved) {
              paths.push(resolved);
            }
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

        // Browser / Local Server resolution & FFprobe inspection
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
    },
    []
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

  const startBroadcast = useCallback(async () => {
    setLastError(null);
    const payload = {
      playlist,
      playlistMode,
      bufferGuard,
      destinations,
      startIndex: 0,
    };

    const api = window.streamerAPI;
    if (api) {
      const res = await api.startBroadcast(payload);
      if (!res.ok && res.error) setLastError(res.error);
      return res;
    }

    const resp = await fetch('/api/stream/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const res = await resp.json();
    if (!res.ok && res.error) setLastError(res.error);
    return res;
  }, [playlist, playlistMode, bufferGuard, destinations]);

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

  const clearLogs = useCallback(() => {
    setLogs([]);
  }, []);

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
    isProbing,
    systemHealth,
    playlist,
    playlistMode,
    bufferGuard,
    destinations: destinationsWithLiveStatus,
    schedule,
    telemetry,
    logs,
    commandPreview,
    lastError,
    setLastError,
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
    startBroadcast,
    stopBroadcast,
    clearLogs,
  };
}
