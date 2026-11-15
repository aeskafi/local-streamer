import type {
  HybridQueueRecord,
  HybridTimeSlotRecord,
  LibraryAsset,
  PlatformEncodingProfile,
  QueueEntry,
  QueueSlotTemplate,
  SmartQueueState,
} from '../../electron/types';
import { DEFAULT_SMART_QUEUE } from '../../electron/queueEngine';

/**
 * Default Multi-Platform Encoding Profiles (`Profiles` schema):
 * { id, platform, aspectRatio, videoBitrate, overlayConfig }
 */
export const DEFAULT_PLATFORM_PROFILES: PlatformEncodingProfile[] = [
  {
    id: 'profile-youtube-4k',
    platform: 'youtube',
    aspectRatio: '16:9',
    videoBitrate: 35000,
    overlayConfig: {
      layoutProfileId: 'layout-horizontal-16x9',
      padded9x16: false,
      blurPadding: false,
      burnOverlays: true,
      resolution: '3840x2160',
    },
  },
  {
    id: 'profile-instagram-9x16',
    platform: 'instagram',
    aspectRatio: '9:16',
    videoBitrate: 4500,
    overlayConfig: {
      layoutProfileId: 'layout-vertical-9x16',
      padded9x16: true,
      blurPadding: true,
      burnOverlays: true,
      resolution: '1080x1920',
    },
  },
  {
    id: 'profile-twitch-1080p60',
    platform: 'twitch',
    aspectRatio: '16:9',
    videoBitrate: 6000,
    overlayConfig: {
      layoutProfileId: 'layout-horizontal-16x9',
      padded9x16: false,
      blurPadding: false,
      burnOverlays: true,
      resolution: '1920x1080',
    },
  },
  {
    id: 'profile-kick-1080p60',
    platform: 'kick',
    aspectRatio: '16:9',
    videoBitrate: 8000,
    overlayConfig: {
      layoutProfileId: 'layout-horizontal-16x9',
      padded9x16: false,
      blurPadding: false,
      burnOverlays: true,
      resolution: '1920x1080',
    },
  },
  {
    id: 'profile-steam-1080p60',
    platform: 'steam',
    aspectRatio: '16:9',
    videoBitrate: 7000,
    overlayConfig: {
      layoutProfileId: 'layout-horizontal-16x9',
      padded9x16: false,
      blurPadding: false,
      burnOverlays: true,
      resolution: '1920x1080',
    },
  },
];

/**
 * Default Weekly Recurring TimeSlots (`TimeSlots` schema):
 * { id, dayOfWeek[], time }
 */
export const DEFAULT_HYBRID_TIMESLOTS: HybridTimeSlotRecord[] = DEFAULT_SMART_QUEUE.slots.map(
  (s) => ({
    id: s.id,
    dayOfWeek: [...s.days],
    time: s.timeLocal,
    label: s.label,
    enabled: s.enabled,
    durationMinutes: s.durationMinutes,
    endAction: s.endAction,
  })
);

/** Converts `QueueSlotTemplate` <-> `HybridTimeSlotRecord`. */
export function slotTemplateToHybridSlot(slot: QueueSlotTemplate): HybridTimeSlotRecord {
  return {
    id: slot.id,
    dayOfWeek: [...slot.days],
    time: slot.timeLocal,
    label: slot.label,
    enabled: slot.enabled,
    durationMinutes: slot.durationMinutes,
    endAction: slot.endAction,
  };
}

export function hybridSlotToSlotTemplate(record: HybridTimeSlotRecord): QueueSlotTemplate {
  return {
    id: record.id,
    label: record.label || `Slot ${record.time}`,
    enabled: record.enabled ?? true,
    timeLocal: record.time,
    days: Array.isArray(record.dayOfWeek) ? [...record.dayOfWeek] : [0, 1, 2, 3, 4, 5, 6],
    durationMinutes: record.durationMinutes ?? 0,
    endAction: record.endAction || 'stop-stream',
  };
}

/**
 * Projects `SmartQueueState` + `LibraryAsset[]` into the exact `Queue` schema:
 * { id, mediaPath, assignedDate, assignedSlotId, status, activeProfiles }
 */
export function buildHybridQueueRecords(
  smartQueue: SmartQueueState,
  library: LibraryAsset[],
  profiles: PlatformEncodingProfile[] = DEFAULT_PLATFORM_PROFILES
): HybridQueueRecord[] {
  const assetById = new Map(library.map((a) => [a.id, a]));
  const defaultProfileIds = profiles.map((p) => p.id);

  return (smartQueue.entries || []).map((entry: QueueEntry) => {
    const asset = assetById.get(entry.assetId);
    return {
      id: entry.id,
      mediaPath: asset?.path || '',
      mediaName: asset?.name || entry.assetId,
      assetId: entry.assetId,
      assignedDate: entry.occurrenceIso,
      assignedSlotId: entry.slotTemplateId,
      status: entry.status,
      activeProfiles: defaultProfileIds,
    };
  });
}

export interface HybridDatabaseSchemaSnapshot {
  Profiles: PlatformEncodingProfile[];
  TimeSlots: HybridTimeSlotRecord[];
  Queue: HybridQueueRecord[];
}

export function createHybridSchemaSnapshot(
  smartQueue: SmartQueueState,
  library: LibraryAsset[],
  profiles: PlatformEncodingProfile[] = DEFAULT_PLATFORM_PROFILES
): HybridDatabaseSchemaSnapshot {
  return {
    Profiles: profiles,
    TimeSlots: (smartQueue.slots || []).map(slotTemplateToHybridSlot),
    Queue: buildHybridQueueRecords(smartQueue, library, profiles),
  };
}

const DB_NAME = 'LocalStreamerHybridSchedulerDB';
const DB_VERSION = 1;

/**
 * Dual-persistence IndexedDB + JSON LocalStorage mirror for renderer inspection and offline durability.
 */
export async function syncHybridSchemaToIndexedDB(
  snapshot: HybridDatabaseSchemaSnapshot
): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage?.setItem('localstreamer:hybrid-schema', JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }

  if (typeof indexedDB === 'undefined') return;

  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('Profiles')) {
          db.createObjectStore('Profiles', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('TimeSlots')) {
          db.createObjectStore('TimeSlots', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('Queue')) {
          db.createObjectStore('Queue', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction(['Profiles', 'TimeSlots', 'Queue'], 'readwrite');
          const pStore = tx.objectStore('Profiles');
          const tStore = tx.objectStore('TimeSlots');
          const qStore = tx.objectStore('Queue');

          pStore.clear();
          snapshot.Profiles.forEach((p) => pStore.put(p));

          tStore.clear();
          snapshot.TimeSlots.forEach((t) => tStore.put(t));

          qStore.clear();
          snapshot.Queue.forEach((q) => qStore.put(q));

          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          db.close();
          resolve();
        }
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
