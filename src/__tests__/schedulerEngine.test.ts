import { describe, expect, it } from 'vitest';
import {
  computeNextOccurrenceIso,
  detectScheduleConflicts,
  evaluateScheduleTick,
  normalizeScheduleConfig,
  resolveScheduledLaunchPayload,
  validateSlotReadiness,
} from '../../electron/schedulerEngine';
import {
  DEFAULT_ACCOUNTS,
  DEFAULT_DESTINATIONS,
  DEFAULT_LAYOUT_PROFILES,
  DEFAULT_METADATA,
  DEFAULT_METADATA_PRESETS,
  DEFAULT_OAUTH_CREDENTIALS,
  DEFAULT_SETTINGS,
} from '../../electron/storage';
import {
  MediaItem,
  PersistedAppState,
  ScheduleConfig,
  ScheduledBroadcastSlot,
  StreamDestination,
} from '../../electron/types';

const SAMPLE_PLAYLIST: MediaItem[] = [
  {
    id: 'vid-1',
    name: 'Episode_01.mp4',
    path: '/videos/Episode_01.mp4',
    sizeBytes: 100_000_000,
    format: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    width: 1920,
    height: 1080,
    fps: 60,
    durationSec: 1800,
    bitrateKbps: 6000,
    probed: true,
  },
  {
    id: 'vid-2',
    name: 'Vertical_Reel.mp4',
    path: '/videos/Vertical_Reel.mp4',
    sizeBytes: 50_000_000,
    format: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    width: 1080,
    height: 1920,
    fps: 30,
    durationSec: 600,
    bitrateKbps: 4500,
    probed: true,
  },
];

const CONFIGURED_DESTINATIONS: StreamDestination[] = DEFAULT_DESTINATIONS.map((d) =>
  d.platform === 'youtube' || d.platform === 'instagram'
    ? { ...d, enabled: true, streamKey: `${d.platform}-live-key-999` }
    : d
);

describe('Broadcast Playout Scheduler & 24/7 Automation Engine', () => {
  it('computes accurate next occurrence ISO timestamps across once, daily, weekdays, weekends, and weekly schedules', () => {
    // Friday, Nov 13, 2026 18:00:00 UTC
    const baseFridayIso = '2026-11-13T18:00:00.000Z';
    const baseFridayMs = new Date(baseFridayIso).getTime();

    // 1. One-time returns null after trigger
    expect(computeNextOccurrenceIso(baseFridayIso, 'once', undefined, baseFridayMs)).toBeNull();

    // 2. Daily advances by 1 day (Saturday Nov 14)
    const nextDaily = computeNextOccurrenceIso(baseFridayIso, 'daily', undefined, baseFridayMs);
    expect(nextDaily).toBe('2026-11-14T18:00:00.000Z');

    // 3. Weekdays from Friday advances to Monday Nov 16 (skipping Sat Nov 14 & Sun Nov 15)
    const nextWeekday = computeNextOccurrenceIso(
      baseFridayIso,
      'weekdays',
      undefined,
      baseFridayMs
    );
    expect(new Date(nextWeekday!).getUTCDay()).toBe(1); // Monday

    // 4. Weekends from Friday advances to Saturday Nov 14
    const nextWeekend = computeNextOccurrenceIso(
      baseFridayIso,
      'weekends',
      undefined,
      baseFridayMs
    );
    expect(new Date(nextWeekend!).getUTCDay()).toBe(6); // Saturday

    // 5. Weekly on Wednesday (3) advances to next Wednesday
    const nextWeekly = computeNextOccurrenceIso(baseFridayIso, 'weekly', [3], baseFridayMs);
    expect(new Date(nextWeekly!).getDay()).toBe(3);
  });

  it('detects overlapping broadcast slots and ignores non-overlapping or disabled slots', () => {
    const slotA: ScheduledBroadcastSlot = {
      id: 'slot-a',
      title: 'Morning Show',
      enabled: true,
      startIsoTime: '2026-11-15T10:00:00.000Z',
      durationMinutes: 60, // 10:00 -> 11:00
      recurrence: 'daily',
      mediaSourceMode: 'active-queue',
      endAction: 'stop-stream',
    };

    const slotB: ScheduledBroadcastSlot = {
      id: 'slot-b',
      title: 'Midday Special',
      enabled: true,
      startIsoTime: '2026-11-15T10:30:00.000Z',
      durationMinutes: 60, // 10:30 -> 11:30 (Overlaps slotA by 30 mins!)
      recurrence: 'once',
      mediaSourceMode: 'active-queue',
      endAction: 'stop-stream',
    };

    const slotC: ScheduledBroadcastSlot = {
      id: 'slot-c',
      title: 'Evening Show',
      enabled: true,
      startIsoTime: '2026-11-15T18:00:00.000Z',
      durationMinutes: 90,
      recurrence: 'daily',
      mediaSourceMode: 'active-queue',
      endAction: 'stop-stream',
    };

    const conflicts = detectScheduleConflicts([slotA, slotB, slotC]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].slotAId).toBe('slot-a');
    expect(conflicts[0].slotBId).toBe('slot-b');
    expect(conflicts[0].overlapMinutes).toBe(30);
  });

  it('validates slot readiness for media queue items and configured RTMP stream keys', () => {
    const slot: ScheduledBroadcastSlot = {
      id: 'slot-ready',
      title: 'Instagram Vertical Stream',
      enabled: true,
      startIsoTime: '2026-11-15T20:00:00.000Z',
      durationMinutes: 30,
      recurrence: 'once',
      mediaSourceMode: 'selected-items',
      mediaItemIds: ['vid-2'],
      destinationIds: ['dest-instagram'],
      endAction: 'stop-stream',
    };

    const readyCheck = validateSlotReadiness(slot, SAMPLE_PLAYLIST, CONFIGURED_DESTINATIONS);
    expect(readyCheck.ready).toBe(true);
    expect(readyCheck.issues).toHaveLength(0);
    expect(readyCheck.totalMediaDurationSec).toBe(600);

    // Check when playlist is empty
    const emptyCheck = validateSlotReadiness(slot, [], CONFIGURED_DESTINATIONS);
    expect(emptyCheck.ready).toBe(false);
    expect(emptyCheck.issues.length).toBeGreaterThan(0);
  });

  it('evaluates ticks, triggers recurring slots, advances next occurrence, and enforces auto-stop duration', () => {
    const startMs = new Date('2026-11-15T14:00:00.000Z').getTime();

    const recurringSlot: ScheduledBroadcastSlot = {
      id: 'slot-daily',
      title: 'Daily Tech Stream',
      enabled: true,
      startIsoTime: '2026-11-15T14:00:00.000Z',
      durationMinutes: 45,
      recurrence: 'daily',
      mediaSourceMode: 'active-queue',
      endAction: 'switch-to-brb',
    };

    const initialSchedule: ScheduleConfig = normalizeScheduleConfig(
      {
        enabled: false,
        targetIsoTime: null,
        remainingSec: null,
        triggered: false,
        slots: [recurringSlot],
      },
      startMs - 10_000 // 10 seconds before launch
    );

    expect(initialSchedule.remainingSec).toBe(10);
    expect(initialSchedule.targetIsoTime).toBe('2026-11-15T14:00:00.000Z');

    // Tick at exact launch time (startMs)
    const triggerEval = evaluateScheduleTick(initialSchedule, startMs);
    expect(triggerEval.triggerSlot).not.toBeNull();
    expect(triggerEval.triggerSlot?.id).toBe('slot-daily');
    // Slot should remain enabled and advance by +1 day to Nov 16
    const updatedSlot = triggerEval.updatedSchedule.slots?.[0]!;
    expect(updatedSlot.enabled).toBe(true);
    expect(updatedSlot.startIsoTime).toBe('2026-11-16T14:00:00.000Z');
    // Active slot auto-stop timer should be armed for 45 minutes
    expect(triggerEval.updatedSchedule.activeSlotId).toBe('slot-daily');
    expect(triggerEval.updatedSchedule.activeSlotRemainingSec).toBe(45 * 60);

    // Tick 45 minutes later when slot duration expires
    const endEval = evaluateScheduleTick(
      triggerEval.updatedSchedule,
      startMs + 45 * 60_000
    );
    expect(endEval.autoEndAction).toBe('switch-to-brb');
    expect(endEval.updatedSchedule.activeSlotEndMs).toBeNull();
  });

  it('resolves slot-specific media subset, 9:16 layout profile, destination overrides, and BRB warmup', () => {
    const state: PersistedAppState = {
      playlist: SAMPLE_PLAYLIST,
      playlistMode: 'sequential',
      bufferGuard: true,
      destinations: CONFIGURED_DESTINATIONS,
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
      sessionHistory: [],
      settings: DEFAULT_SETTINGS,
      layoutProfiles: DEFAULT_LAYOUT_PROFILES,
      activeLayoutProfileId: 'layout-horizontal-16x9',
      enableSceneCompositor: true,
    };

    const igSlot: ScheduledBroadcastSlot = {
      id: 'slot-ig',
      title: 'Instagram 9:16 Drop',
      enabled: true,
      startIsoTime: '2026-11-15T21:00:00.000Z',
      durationMinutes: 30,
      recurrence: 'once',
      playlistMode: 'loop',
      mediaSourceMode: 'selected-items',
      mediaItemIds: ['vid-2'],
      destinationIds: ['dest-instagram'],
      layoutProfileId: 'layout-vertical-9x16',
      customStreamTitle: 'Exclusive 9:16 Mobile Stream!',
      syncMetadataBeforeStart: true,
      startWithBrbWarmupSec: 60,
      endAction: 'stop-stream',
    };

    const resolved = resolveScheduledLaunchPayload(state, igSlot);
    expect(resolved.payload.playlist).toHaveLength(1);
    expect(resolved.payload.playlist[0].id).toBe('vid-2');
    expect(resolved.payload.playlistMode).toBe('loop');
    expect(resolved.payload.layoutProfile?.id).toBe('layout-vertical-9x16');
    expect(resolved.payload.destinations.filter((d) => d.enabled).map((d) => d.id)).toEqual([
      'dest-instagram',
    ]);
    expect(resolved.metadataToSync?.title).toBe('Exclusive 9:16 Mobile Stream!');
    expect(resolved.warmupSec).toBe(60);
  });
});
