import { describe, expect, it } from 'vitest';
import {
  gregorianToJalali,
  isJalaliLeapYear,
  jalaliMonthLength,
  jalaliToGregorian,
} from '../lib/calendar/jalali';
import {
  addMonths,
  formatMonthTitle,
  formatNumber,
  fromCivil,
  monthGrid,
  toCivil,
  weekdayLabels,
} from '../lib/calendar';
import {
  appendAssetToNextFree,
  assignAssetToOccurrence,
  buildQueueRows,
  DEFAULT_SMART_QUEUE,
  DEFAULT_UI_PREFERENCES,
  expandOccurrences,
  moveEntry,
  processQueueTick,
  removeEntry,
} from '../../electron/queueEngine';
import type { LibraryAsset, PersistedAppState, SmartQueueState } from '../types/ipc';
import {
  createHybridSchemaSnapshot,
  DEFAULT_PLATFORM_PROFILES,
} from '../store/hybridSchedulerStore';
import { SchedulerService } from '../../electron/schedulerService';
import { en } from '../i18n/en';
import { fa } from '../i18n/fa';

const mockAsset = (id: string, name: string): LibraryAsset => ({
  id,
  name,
  path: `/videos/${name}`,
  addedAt: 1700000000000,
  status: 'ready',
  tags: ['gaming'],
  durationSec: 1800,
  width: 1920,
  height: 1080,
  fps: 60,
  videoCodec: 'h264',
  audioCodec: 'aac',
  bitrateKbps: 6000,
  sizeBytes: 100_000_000,
  format: 'mp4',
  timesAired: 0,
});

describe('NovinHub / beeHUB Dual Calendar Engine (Gregorian & Jalali)', () => {
  it('accurately converts Nowruz and leap-year boundaries between Gregorian and Jalali', () => {
    // 2026-03-21 is 1 Farvardin 1405
    expect(gregorianToJalali(2026, 3, 21)).toEqual({ year: 1405, month: 1, day: 1 });
    expect(jalaliToGregorian(1405, 1, 1)).toEqual({ year: 2026, month: 3, day: 21 });

    // Round-trip 400 consecutive days across 2025-2026
    const base = new Date(2025, 0, 1, 12, 0, 0);
    for (let offset = 0; offset < 400; offset++) {
      const d = new Date(base.getTime() + offset * 86_400_000);
      const gy = d.getFullYear();
      const gm = d.getMonth() + 1;
      const gd = d.getDate();
      const j = gregorianToJalali(gy, gm, gd);
      const back = jalaliToGregorian(j.year, j.month, j.day);
      expect(back).toEqual({ year: gy, month: gm, day: gd });
    }
  });

  it('computes Jalali month lengths and leap years accurately', () => {
    expect(jalaliMonthLength(1403, 1)).toBe(31);
    expect(jalaliMonthLength(1403, 6)).toBe(31);
    expect(jalaliMonthLength(1403, 7)).toBe(30);
    expect(jalaliMonthLength(1403, 11)).toBe(30);
    const expected12 = isJalaliLeapYear(1403) ? 30 : 29;
    expect(jalaliMonthLength(1403, 12)).toBe(expected12);
  });

  it('builds a multi-week monthly calendar grid for both Gregorian and Jalali', () => {
    const rows = monthGrid('jalali', 1405, 1, 6); // Week starts on Saturday
    const cells = rows.flat();
    expect(cells.length % 7).toBe(0);
    const inMonthCells = cells.filter((c) => c.inMonth);
    expect(inMonthCells).toHaveLength(31); // Farvardin has 31 days
    expect(inMonthCells[0].civil.day).toBe(1);
    expect(inMonthCells[30].civil.day).toBe(31);

    const nextYm = addMonths('jalali', 1405, 1, 1);
    expect(nextYm).toEqual({ year: 1405, month: 2 }); // Ordibehesht

    const dateObj = fromCivil({ year: 1405, month: 1, day: 15 }, 'jalali');
    expect(toCivil(dateObj, 'jalali')).toEqual({ year: 1405, month: 1, day: 15 });
  });

  it('formats Persian digits and weekday headers properly', () => {
    expect(formatNumber(1405, 'fa')).toBe('۱۴۰۵');
    expect(formatNumber(1405, 'en')).toBe('1405');
    const faDays = weekdayLabels('fa', 6);
    expect(faDays).toHaveLength(7);
    expect(faDays[0]).toContain('ش'); // Saturday first in Persian calendar
    expect(formatMonthTitle('jalali', 1405, 1, 'fa')).toContain('فروردین');
  });
});

describe('Buffer-Inspired Smart Time-Slot Queue Engine', () => {
  it('expands recurring weekly time slots into sorted future occurrences', () => {
    const nowMs = new Date(2026, 4, 10, 10, 0, 0).getTime(); // 10:00 local
    const occurrences = expandOccurrences(DEFAULT_SMART_QUEUE.slots, nowMs, 3);
    // 2 daily slots (18:00 and 21:00) over 3 days => at least 6 occurrences
    expect(occurrences.length).toBeGreaterThanOrEqual(6);
    expect(occurrences[0].ms).toBeLessThan(occurrences[1].ms);
  });

  it('appends dropped assets to the next free slot and supports swapping/moving entries', () => {
    const nowMs = new Date(2026, 4, 10, 10, 0, 0).getTime();
    const assetA = mockAsset('asset-a', 'Episode-1.mp4');
    const assetB = mockAsset('asset-b', 'Episode-2.mp4');

    const res1 = appendAssetToNextFree(DEFAULT_SMART_QUEUE, assetA.id, nowMs);
    expect(res1.entry).not.toBeNull();
    expect(res1.queue.entries).toHaveLength(1);

    const res2 = appendAssetToNextFree(res1.queue, assetB.id, nowMs);
    expect(res2.entry).not.toBeNull();
    expect(res2.queue.entries).toHaveLength(2);
    expect(res2.entry!.occurrenceIso).not.toBe(res1.entry!.occurrenceIso);

    // Move first entry onto second entry's occurrence (swap)
    const occs = expandOccurrences(res2.queue.slots, nowMs, 2);
    const swapped = moveEntry(
      res2.queue,
      res1.entry!.id,
      occs[1].slotTemplateId,
      occs[1].iso
    );
    const entryA = swapped.entries.find((e) => e.id === res1.entry!.id)!;
    const entryB = swapped.entries.find((e) => e.id === res2.entry!.id)!;
    expect(entryA.occurrenceIso).toBe(occs[1].iso);
    expect(entryB.occurrenceIso).toBe(occs[0].iso);

    // Remove entryA
    const afterRemove = removeEntry(swapped, entryA.id);
    expect(afterRemove.entries).toHaveLength(1);
  });

  it('triggers due queue entries on processQueueTick when stream is idle', () => {
    const nowMs = new Date(2026, 4, 10, 17, 55, 0).getTime();
    const assetA = mockAsset('asset-a', 'PrimeShow.mp4');
    const occs = expandOccurrences(DEFAULT_SMART_QUEUE.slots, nowMs, 1);
    const firstOcc = occs[0]; // 18:00 today

    const assigned = assignAssetToOccurrence(
      DEFAULT_SMART_QUEUE,
      assetA.id,
      firstOcc.slotTemplateId,
      firstOcc.iso,
      nowMs
    );

    const mockState: PersistedAppState = {
      playlist: [],
      playlistMode: 'sequential',
      bufferGuard: false,
      destinations: [],
      schedule: { enabled: false, targetIsoTime: null, remainingSec: null, triggered: false },
      metadata: {
        title: 'Test',
        description: '',
        visibility: 'public',
        thumbnailPath: null,
        thumbnailDataUrl: null,
        youtubeCategoryId: '20',
        youtubeMadeForKids: false,
        youtubeAutoStart: true,
        youtubeAutoStop: true,
        twitchCategoryId: '',
        twitchCategoryName: '',
        twitchTags: [],
        enablePreFlightSync: false,
      },
      metadataPresets: [],
      accounts: {} as any,
      oauthCredentials: {
        youtubeClientId: '',
        youtubeClientSecret: '',
        twitchClientId: '',
        twitchClientSecret: '',
        loopbackPort: 44555,
      },
      sessionHistory: [],
      settings: {
        hardwareAccel: 'software',
        videoBitrateKbps: 6000,
        audioBitrateKbps: 160,
        x264Preset: 'veryfast',
        keyframeIntervalSec: 2,
        audioNormalization: 'off',
        enableLivePreviewThumbnails: true,
        previewIntervalSec: 2,
        customFfmpegFlags: '',
        brbSlateTitle: 'BRB',
        brbSlateSubtitle: 'Stand by',
        brbCustomVideoPath: null,
      },
      layoutProfiles: [],
      activeLayoutProfileId: 'layout-horizontal-16x9',
      uiPreferences: DEFAULT_UI_PREFERENCES,
      library: [assetA],
      smartQueue: assigned.queue,
    };

    // Tick at 18:00:05 (within grace window) while stream is idle
    const tickRes = processQueueTick(mockState, firstOcc.ms + 5000, true);
    expect(tickRes.changed).toBe(true);
    expect(tickRes.launch).toBeDefined();
    expect(tickRes.launch?.asset.id).toBe('asset-a');
    expect(tickRes.smartQueue.entries[0].status).toBe('running');

    // Settle after stream returns to idle 30 seconds later (> SETTLE_AFTER_START_MS)
    const settledRes = processQueueTick(
      { ...mockState, smartQueue: tickRes.smartQueue, library: tickRes.library },
      firstOcc.ms + 30000,
      true
    );
    expect(settledRes.smartQueue.entries[0].status).toBe('aired');
    expect(settledRes.library[0].timesAired).toBe(1);
  });

  it('builds upcoming queue rows matching occurrences with queued entries', () => {
    const nowMs = new Date(2026, 4, 10, 10, 0, 0).getTime();
    const assetA = mockAsset('asset-a', 'PrimeShow.mp4');
    const assigned = appendAssetToNextFree(
      DEFAULT_SMART_QUEUE as SmartQueueState,
      assetA.id,
      nowMs
    );
    const rows = buildQueueRows(assigned.queue, [assetA], nowMs);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].entry?.assetId).toBe('asset-a');
    expect(rows[0].asset?.name).toBe('PrimeShow.mp4');
  });

  it('projects Profiles, TimeSlots, and Queue database schemas and triggers SchedulerService', () => {
    const nowMs = new Date(2026, 4, 10, 17, 55, 0).getTime();
    const assetA = mockAsset('asset-a', 'PrimeShow.mp4');
    const assigned = appendAssetToNextFree(DEFAULT_SMART_QUEUE, assetA.id, nowMs);
    const snapshot = createHybridSchemaSnapshot(
      assigned.queue,
      [assetA],
      DEFAULT_PLATFORM_PROFILES
    );

    expect(snapshot.Profiles.length).toBeGreaterThanOrEqual(2);
    expect(snapshot.Profiles[0]).toHaveProperty('aspectRatio');
    expect(snapshot.Profiles[0]).toHaveProperty('videoBitrate');
    expect(snapshot.Profiles[0]).toHaveProperty('overlayConfig');

    expect(snapshot.TimeSlots.length).toBeGreaterThanOrEqual(2);
    expect(snapshot.TimeSlots[0]).toHaveProperty('dayOfWeek');
    expect(snapshot.TimeSlots[0]).toHaveProperty('time');

    expect(snapshot.Queue).toHaveLength(1);
    expect(snapshot.Queue[0]).toMatchObject({
      mediaPath: '/videos/PrimeShow.mp4',
      assignedSlotId: assigned.entry!.slotTemplateId,
      assignedDate: assigned.entry!.occurrenceIso,
      status: 'queued',
    });
    expect(snapshot.Queue[0].activeProfiles.length).toBeGreaterThan(0);

    let launchedPayload: unknown = null;
    let currentState: PersistedAppState = {
      playlist: [],
      playlistMode: 'sequential',
      bufferGuard: false,
      destinations: [],
      schedule: { enabled: false, targetIsoTime: null, remainingSec: null, triggered: false },
      metadata: {
        title: 'Test',
        description: '',
        visibility: 'public',
        thumbnailPath: null,
        thumbnailDataUrl: null,
        youtubeCategoryId: '20',
        youtubeMadeForKids: false,
        youtubeAutoStart: true,
        youtubeAutoStop: true,
        twitchCategoryId: '',
        twitchCategoryName: '',
        twitchTags: [],
        enablePreFlightSync: false,
      },
      metadataPresets: [],
      accounts: {} as any,
      oauthCredentials: {
        youtubeClientId: '',
        youtubeClientSecret: '',
        twitchClientId: '',
        twitchClientSecret: '',
        loopbackPort: 44555,
      },
      sessionHistory: [],
      settings: {
        hardwareAccel: 'software',
        videoBitrateKbps: 6000,
        audioBitrateKbps: 160,
        x264Preset: 'veryfast',
        keyframeIntervalSec: 2,
        audioNormalization: 'off',
        enableLivePreviewThumbnails: true,
        previewIntervalSec: 2,
        customFfmpegFlags: '',
        brbSlateTitle: 'BRB',
        brbSlateSubtitle: 'Stand by',
        brbCustomVideoPath: null,
      },
      layoutProfiles: [],
      activeLayoutProfileId: 'layout-horizontal-16x9',
      uiPreferences: DEFAULT_UI_PREFERENCES,
      library: [assetA],
      smartQueue: assigned.queue,
    };

    const service = new SchedulerService({
      getState: () => currentState,
      updateState: (partial) => {
        currentState = { ...currentState, ...partial };
        return currentState;
      },
      getTelemetrySnapshot: () =>
        ({
          state: 'idle',
        }) as any,
      startBroadcast: (payload) => {
        launchedPayload = payload;
        return { ok: true };
      },
    });

    const dueMs = Date.parse(assigned.entry!.occurrenceIso) + 5000;
    const launch = service.tick(dueMs);
    expect(launch).toBeDefined();
    expect(launchedPayload).not.toBeNull();
  });
});

describe('i18n Dictionary Parity (English LTR & Persian RTL)', () => {
  it('ensures every English translation key has a non-empty Persian translation', () => {
    const enKeys = Object.keys(en) as Array<keyof typeof en>;
    const faKeys = Object.keys(fa);
    expect(faKeys.sort()).toEqual([...enKeys].sort());
    for (const key of enKeys) {
      expect(typeof fa[key]).toBe('string');
      expect(fa[key].trim().length).toBeGreaterThan(0);
    }
  });
});
