import fs from 'fs';
import path from 'path';
import { PersistedAppState, StreamDestination } from './types';

export const DEFAULT_DESTINATIONS: StreamDestination[] = [
  {
    id: 'dest-youtube',
    platform: 'youtube',
    name: 'YouTube Live',
    rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
    streamKey: process.env.YOUTUBE_KEY || '',
    enabled: true,
    status: 'idle',
  },
  {
    id: 'dest-twitch',
    platform: 'twitch',
    name: 'Twitch',
    rtmpUrl: 'rtmp://live.twitch.tv/app',
    streamKey: process.env.TWITCH_KEY || '',
    enabled: false,
    status: 'idle',
  },
  {
    id: 'dest-kick',
    platform: 'kick',
    name: 'Kick',
    rtmpUrl: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app',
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

export const DEFAULT_STATE: PersistedAppState = {
  playlist: [],
  playlistMode: 'sequential',
  destinations: DEFAULT_DESTINATIONS,
  schedule: {
    enabled: false,
    targetIsoTime: null,
    remainingSec: null,
    triggered: false,
  },
};

export class LocalStateStore {
  private filePath: string;
  private electronStore: any = null;
  private cache: PersistedAppState;

  constructor(userDataPath: string) {
    this.filePath = path.join(userDataPath, 'local-streamer-config.json');

    try {
      // Attempt to initialize electron-store when available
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

    return {
      ...DEFAULT_STATE,
      destinations: DEFAULT_DESTINATIONS.map((d) => ({ ...d })),
    };
  }

  private mergeWithDefaults(partial: Partial<PersistedAppState>): PersistedAppState {
    return {
      playlist: Array.isArray(partial.playlist) ? partial.playlist : [],
      playlistMode: partial.playlistMode || 'sequential',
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
}
