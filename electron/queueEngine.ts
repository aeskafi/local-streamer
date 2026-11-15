import {
  LibraryAsset,
  MediaItem,
  PersistedAppState,
  QueueEntry,
  QueueEntryStatus,
  QueueSlotTemplate,
  ScheduledBroadcastSlot,
  SmartQueueState,
  UiPreferences,
} from './types';
import { resolveScheduledLaunchPayload } from './schedulerEngine';

/**
 * Smart Queue engine (Buffer-style): users define weekly recurring wall-clock slots and drop videos
 * into the next free occurrence instead of picking a date per video.
 *
 * Everything here is pure (no I/O, no Electron). Times are host-local wall-clock, stored as UTC ISO.
 * The Jalali calendar is a display-only concern and never reaches this module.
 */

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  locale: 'en',
  calendarSystem: 'gregorian',
  weekStartsOn: 0,
};

export const DEFAULT_SMART_QUEUE: SmartQueueState = {
  slots: [
    {
      id: 'slot-tpl-1800',
      label: 'Prime time',
      enabled: true,
      timeLocal: '18:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      durationMinutes: 0,
      endAction: 'stop-stream',
    },
    {
      id: 'slot-tpl-2100',
      label: 'Late evening',
      enabled: true,
      timeLocal: '21:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      durationMinutes: 0,
      endAction: 'stop-stream',
    },
  ],
  entries: [],
  autoFill: true,
  lookaheadDays: 30,
  graceSec: 120,
};

export interface QueueOccurrence {
  key: string;
  slotTemplateId: string;
  iso: string;
  ms: number;
}

export interface QueueRow {
  occurrence: QueueOccurrence;
  slot: QueueSlotTemplate;
  entry?: QueueEntry;
  asset?: LibraryAsset;
}

const ACTIVE_STATUSES: QueueEntryStatus[] = ['queued', 'running'];
const MAX_FINISHED_ENTRIES = 200;
/** Wait this long after a launch before deciding the stream is finished (FFmpeg takes time to go live). */
const SETTLE_AFTER_START_MS = 20_000;

export function occurrenceKey(slotTemplateId: string, iso: string): string {
  return `${slotTemplateId}@${iso}`;
}

export function parseTimeLocal(value: string): { hours: number; minutes: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || '').trim());
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes };
}

export function isActiveEntry(entry: QueueEntry): boolean {
  return ACTIVE_STATUSES.includes(entry.status);
}

/** Expands weekly slot templates into concrete upcoming occurrences, sorted by time. */
export function expandOccurrences(
  slots: QueueSlotTemplate[],
  fromMs: number,
  lookaheadDays: number
): QueueOccurrence[] {
  const out: QueueOccurrence[] = [];
  const base = new Date(fromMs);
  const y = base.getFullYear();
  const m = base.getMonth();
  const d0 = base.getDate();
  const days = Math.max(1, Math.min(366, Math.floor(lookaheadDays) || 1));

  for (let offset = 0; offset <= days; offset += 1) {
    for (const slot of slots) {
      if (!slot.enabled) continue;
      const time = parseTimeLocal(slot.timeLocal);
      if (!time) continue;
      const at = new Date(y, m, d0 + offset, time.hours, time.minutes, 0, 0);
      if (!slot.days.includes(at.getDay())) continue;
      const ms = at.getTime();
      if (ms < fromMs) continue;
      const iso = at.toISOString();
      out.push({ key: occurrenceKey(slot.id, iso), slotTemplateId: slot.id, iso, ms });
    }
  }

  return out.sort((a, b) => a.ms - b.ms || a.slotTemplateId.localeCompare(b.slotTemplateId));
}

export function findEntryForOccurrence(
  queue: SmartQueueState,
  slotTemplateId: string,
  iso: string
): QueueEntry | undefined {
  return queue.entries.find(
    (e) => isActiveEntry(e) && e.slotTemplateId === slotTemplateId && e.occurrenceIso === iso
  );
}

export function findNextFreeOccurrence(
  queue: SmartQueueState,
  nowMs: number
): QueueOccurrence | null {
  const occurrences = expandOccurrences(queue.slots, nowMs, queue.lookaheadDays);
  for (const occ of occurrences) {
    if (!findEntryForOccurrence(queue, occ.slotTemplateId, occ.iso)) return occ;
  }
  return null;
}

function newEntryId(nowMs: number): string {
  return `qe-${nowMs}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Binds an asset to a specific occurrence, replacing any active entry already there. */
export function assignAssetToOccurrence(
  queue: SmartQueueState,
  assetId: string,
  slotTemplateId: string,
  iso: string,
  nowMs = Date.now()
): { queue: SmartQueueState; entry: QueueEntry } {
  const entry: QueueEntry = {
    id: newEntryId(nowMs),
    assetId,
    slotTemplateId,
    occurrenceIso: iso,
    status: 'queued',
    addedAt: nowMs,
  };
  const kept = queue.entries.filter(
    (e) => !(isActiveEntry(e) && e.slotTemplateId === slotTemplateId && e.occurrenceIso === iso)
  );
  return { queue: { ...queue, entries: [...kept, entry] }, entry };
}

/** Drops an asset into the next free occurrence ("Add to next free slot"). */
export function appendAssetToNextFree(
  queue: SmartQueueState,
  assetId: string,
  nowMs = Date.now()
): { queue: SmartQueueState; entry: QueueEntry | null } {
  const next = findNextFreeOccurrence(queue, nowMs);
  if (!next) return { queue, entry: null };
  return assignAssetToOccurrence(queue, assetId, next.slotTemplateId, next.iso, nowMs);
}

/** Moves an entry to another occurrence; if the target is occupied the two entries swap places. */
export function moveEntry(
  queue: SmartQueueState,
  entryId: string,
  targetSlotTemplateId: string,
  targetIso: string
): SmartQueueState {
  const source = queue.entries.find((e) => e.id === entryId);
  if (!source || !isActiveEntry(source) || source.status === 'running') return queue;
  if (source.slotTemplateId === targetSlotTemplateId && source.occurrenceIso === targetIso) {
    return queue;
  }
  const occupant = findEntryForOccurrence(queue, targetSlotTemplateId, targetIso);
  if (occupant?.status === 'running') return queue;

  return {
    ...queue,
    entries: queue.entries.map((e) => {
      if (e.id === source.id) {
        return { ...e, slotTemplateId: targetSlotTemplateId, occurrenceIso: targetIso };
      }
      if (occupant && e.id === occupant.id) {
        return {
          ...e,
          slotTemplateId: source.slotTemplateId,
          occurrenceIso: source.occurrenceIso,
        };
      }
      return e;
    }),
  };
}

export function removeEntry(queue: SmartQueueState, entryId: string): SmartQueueState {
  return { ...queue, entries: queue.entries.filter((e) => e.id !== entryId) };
}

/** Rows (occurrence + optional entry/asset) for rendering the upcoming queue. */
export function buildQueueRows(
  queue: SmartQueueState,
  library: LibraryAsset[],
  nowMs: number,
  limit = 60
): QueueRow[] {
  const slotById = new Map(queue.slots.map((s) => [s.id, s]));
  const assetById = new Map(library.map((a) => [a.id, a]));
  return expandOccurrences(queue.slots, nowMs, queue.lookaheadDays)
    .slice(0, limit)
    .map((occurrence) => {
      const entry = findEntryForOccurrence(queue, occurrence.slotTemplateId, occurrence.iso);
      return {
        occurrence,
        slot: slotById.get(occurrence.slotTemplateId)!,
        entry,
        asset: entry ? assetById.get(entry.assetId) : undefined,
      };
    });
}

export function assetToMediaItem(asset: LibraryAsset): MediaItem {
  return {
    id: asset.id,
    name: asset.name,
    path: asset.path,
    sizeBytes: asset.sizeBytes,
    format: asset.format,
    videoCodec: asset.videoCodec,
    audioCodec: asset.audioCodec,
    audioStreamIndex: asset.audioStreamIndex,
    width: asset.width,
    height: asset.height,
    fps: asset.fps,
    durationSec: asset.durationSec,
    bitrateKbps: asset.bitrateKbps,
    probed: true,
  };
}

export function mediaItemToLibraryAsset(item: MediaItem, nowMs = Date.now()): LibraryAsset {
  return {
    id: `asset-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    path: item.path,
    name: item.name,
    status: 'ready',
    tags: [],
    addedAt: nowMs,
    durationSec: item.durationSec,
    width: item.width,
    height: item.height,
    fps: item.fps,
    videoCodec: item.videoCodec,
    audioCodec: item.audioCodec,
    bitrateKbps: item.bitrateKbps,
    sizeBytes: item.sizeBytes,
    format: item.format,
    audioStreamIndex: item.audioStreamIndex,
    timesAired: 0,
  };
}

export interface QueueLaunch {
  entry: QueueEntry;
  asset: LibraryAsset;
  slot: QueueSlotTemplate;
  payload: ReturnType<typeof resolveScheduledLaunchPayload>['payload'];
  metadataToSync: ReturnType<typeof resolveScheduledLaunchPayload>['metadataToSync'];
  warmupSec: number;
}

export interface QueueTickResult {
  changed: boolean;
  smartQueue: SmartQueueState;
  library: LibraryAsset[];
  launch?: QueueLaunch;
}

/**
 * One scheduler tick for the Smart Queue.
 * - Marks launched entries as `aired` once the stream has gone idle again.
 * - Launches the earliest due entry (within `graceSec`) when the stream is idle.
 * - Marks stale entries `missed`, and entries whose slot/asset vanished `skipped`.
 */
export function processQueueTick(
  state: PersistedAppState,
  nowMs: number,
  streamIdle: boolean
): QueueTickResult {
  const queue = state.smartQueue;
  const library = state.library || [];
  if (!queue) return { changed: false, smartQueue: queue as any, library };

  let changed = false;
  const slotById = new Map(queue.slots.map((s) => [s.id, s]));
  let nextLibrary = library;
  const entries = queue.entries.map((e) => ({ ...e }));
  let launch: QueueLaunch | undefined;

  // 1. Settle running entries
  for (const e of entries) {
    if (e.status !== 'running') continue;
    if (streamIdle && nowMs - (e.startedAt || 0) > SETTLE_AFTER_START_MS) {
      e.status = 'aired';
      nextLibrary = nextLibrary.map((a) =>
        a.id === e.assetId
          ? { ...a, status: 'aired' as const, timesAired: a.timesAired + 1, lastAiredAt: nowMs }
          : a
      );
      changed = true;
    }
  }

  const hasRunning = entries.some((e) => e.status === 'running');
  const graceMs = Math.max(0, queue.graceSec) * 1000;

  // 2. Launch / expire due entries, earliest first
  const queued = entries
    .filter((e) => e.status === 'queued')
    .sort((a, b) => Date.parse(a.occurrenceIso) - Date.parse(b.occurrenceIso));

  for (const e of queued) {
    const ms = Date.parse(e.occurrenceIso);
    if (Number.isNaN(ms) || ms > nowMs) continue;

    const slot = slotById.get(e.slotTemplateId);
    const asset = nextLibrary.find((a) => a.id === e.assetId);

    if (!slot || !asset) {
      e.status = 'skipped';
      changed = true;
      continue;
    }

    if (nowMs - ms > graceMs) {
      e.status = 'missed';
      changed = true;
      continue;
    }

    if (!launch && !hasRunning && streamIdle) {
      e.status = 'running';
      e.startedAt = nowMs;
      changed = true;

      const slotLike: ScheduledBroadcastSlot = {
        id: e.id,
        title: asset.name,
        enabled: true,
        startIsoTime: e.occurrenceIso,
        durationMinutes: slot.durationMinutes,
        recurrence: 'once',
        mediaSourceMode: 'active-queue',
        playlistMode: 'single',
        destinationIds: slot.destinationIds,
        layoutProfileId: slot.layoutProfileId,
        endAction: slot.endAction,
        syncMetadataBeforeStart: false,
      };
      const resolved = resolveScheduledLaunchPayload(
        { ...state, playlist: [assetToMediaItem(asset)], playlistMode: 'single' },
        slotLike
      );
      launch = {
        entry: { ...e },
        asset,
        slot,
        payload: resolved.payload,
        metadataToSync: resolved.metadataToSync,
        warmupSec: resolved.warmupSec,
      };
    }
  }

  // 3. Cap finished history
  const finished = entries.filter((e) => !isActiveEntry(e));
  let trimmed = entries;
  if (finished.length > MAX_FINISHED_ENTRIES) {
    const drop = new Set(
      finished
        .sort((a, b) => Date.parse(a.occurrenceIso) - Date.parse(b.occurrenceIso))
        .slice(0, finished.length - MAX_FINISHED_ENTRIES)
        .map((e) => e.id)
    );
    trimmed = entries.filter((e) => !drop.has(e.id));
    changed = true;
  }

  return {
    changed,
    smartQueue: changed ? { ...queue, entries: trimmed } : queue,
    library: nextLibrary,
    launch,
  };
}
