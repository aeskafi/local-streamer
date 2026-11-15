import {
  BroadcastMetadata,
  MediaItem,
  PersistedAppState,
  PlaylistMode,
  SceneLayoutProfile,
  ScheduleConfig,
  ScheduleConflictWarning,
  ScheduledBroadcastSlot,
  ScheduleEndAction,
  ScheduleExecutionLog,
  ScheduleRecurrence,
  StartBroadcastPayload,
  StreamDestination,
} from './types';

const MAX_EXECUTION_LOGS = 50;

export function createScheduleLog(
  slotTitle: string,
  event: ScheduleExecutionLog['event'],
  detail: string,
  slotId?: string,
  nowMs = Date.now()
): ScheduleExecutionLog {
  return {
    id: `sched-log-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: nowMs,
    slotId,
    slotTitle,
    event,
    detail,
  };
}

/**
 * Computes the next future ISO timestamp for a recurring broadcast slot after `fromNowMs`.
 * Returns `null` if `recurrence === 'once'`.
 */
export function computeNextOccurrenceIso(
  currentIso: string,
  recurrence: ScheduleRecurrence,
  daysOfWeek?: number[],
  fromNowMs = Date.now()
): string | null {
  if (recurrence === 'once') {
    return null;
  }

  const baseDate = new Date(currentIso);
  if (Number.isNaN(baseDate.getTime())) {
    return null;
  }

  const candidate = new Date(baseDate.getTime());
  // Ensure we advance at least 1 day forward from baseDate and beyond fromNowMs
  const minFutureMs = Math.max(fromNowMs + 1000, baseDate.getTime() + 60_000);

  for (let step = 0; step < 370; step += 1) {
    if (candidate.getTime() >= minFutureMs) {
      const day = candidate.getDay(); // 0 (Sun) .. 6 (Sat)
      if (recurrence === 'daily') {
        return candidate.toISOString();
      }
      if (recurrence === 'weekdays' && day >= 1 && day <= 5) {
        return candidate.toISOString();
      }
      if (recurrence === 'weekends' && (day === 0 || day === 6)) {
        return candidate.toISOString();
      }
      if (recurrence === 'weekly') {
        const validDays =
          Array.isArray(daysOfWeek) && daysOfWeek.length > 0 ? daysOfWeek : [baseDate.getDay()];
        if (validDays.includes(day)) {
          return candidate.toISOString();
        }
      }
    }
    candidate.setDate(candidate.getDate() + 1);
  }

  return null;
}

/**
 * Detects overlapping time windows across enabled scheduled broadcast slots.
 */
export function detectScheduleConflicts(
  slots: ScheduledBroadcastSlot[] = []
): ScheduleConflictWarning[] {
  const enabledSlots = slots
    .filter((s) => s.enabled && s.startIsoTime)
    .map((s) => {
      const startMs = new Date(s.startIsoTime).getTime();
      const effectiveDurationMin = s.durationMinutes > 0 ? s.durationMinutes : 60;
      const endMs = startMs + effectiveDurationMin * 60_000;
      return { slot: s, startMs, endMs };
    })
    .filter((item) => !Number.isNaN(item.startMs))
    .sort((a, b) => a.startMs - b.startMs);

  const warnings: ScheduleConflictWarning[] = [];

  for (let i = 0; i < enabledSlots.length; i += 1) {
    for (let j = i + 1; j < enabledSlots.length; j += 1) {
      const a = enabledSlots[i];
      const b = enabledSlots[j];
      if (b.startMs < a.endMs) {
        const overlapMs = Math.min(a.endMs, b.endMs) - b.startMs;
        const overlapMinutes = Math.max(1, Math.round(overlapMs / 60_000));
        warnings.push({
          slotAId: a.slot.id,
          slotATitle: a.slot.title,
          slotBId: b.slot.id,
          slotBTitle: b.slot.title,
          overlapMinutes,
          message: `"${a.slot.title}" overlaps with "${b.slot.title}" by ~${overlapMinutes} min.`,
        });
      }
    }
  }

  return warnings;
}

/**
 * Validates whether a scheduled slot has valid media items and target RTMP destinations ready.
 */
export function validateSlotReadiness(
  slot: ScheduledBroadcastSlot,
  playlist: MediaItem[],
  destinations: StreamDestination[]
): { ready: boolean; issues: string[]; totalMediaDurationSec: number } {
  const issues: string[] = [];

  const resolvedMedia =
    slot.mediaSourceMode === 'selected-items' &&
    Array.isArray(slot.mediaItemIds) &&
    slot.mediaItemIds.length > 0
      ? playlist.filter((m) => slot.mediaItemIds!.includes(m.id))
      : playlist;

  if (resolvedMedia.length === 0) {
    issues.push(
      slot.mediaSourceMode === 'selected-items'
        ? 'None of the selected media files for this slot are in the queue.'
        : 'Media queue is empty — add at least one video file.'
    );
  }

  const totalMediaDurationSec = resolvedMedia.reduce(
    (sum, item) => sum + (Number.isFinite(item.durationSec) ? item.durationSec : 0),
    0
  );

  const resolvedDestinations =
    Array.isArray(slot.destinationIds) && slot.destinationIds.length > 0
      ? destinations.filter((d) => slot.destinationIds!.includes(d.id))
      : destinations.filter((d) => d.enabled);

  const validTargets = resolvedDestinations.filter(
    (d) => d.rtmpUrl.trim().length > 0 && d.streamKey.trim().length > 0
  );

  if (validTargets.length === 0) {
    issues.push('No target destination with a configured RTMP URL and Stream Key.');
  }

  return {
    ready: issues.length === 0,
    issues,
    totalMediaDurationSec,
  };
}

/**
 * Normalizes a ScheduleConfig object when saved via IPC or HTTP API, computing the nearest
 * upcoming target and remaining seconds.
 */
export function normalizeScheduleConfig(
  incoming: ScheduleConfig,
  nowMs = Date.now()
): ScheduleConfig {
  const slots: ScheduledBroadcastSlot[] = Array.isArray(incoming.slots)
    ? incoming.slots.map((slot) => ({
        ...slot,
        durationMinutes: Math.max(0, Number(slot.durationMinutes) || 0),
        recurrence: slot.recurrence || 'once',
        mediaSourceMode: slot.mediaSourceMode || 'active-queue',
        endAction: slot.endAction || 'stop-stream',
        startWithBrbWarmupSec: Math.max(0, Number(slot.startWithBrbWarmupSec) || 0),
      }))
    : [];

  const executionLogs = Array.isArray(incoming.executionLogs)
    ? incoming.executionLogs.slice(0, MAX_EXECUTION_LOGS)
    : [];

  let remainingSec: number | null = null;
  let effectiveTargetIso: string | null = incoming.targetIsoTime || null;

  // Check explicit quick timer first if armed
  if (incoming.enabled && incoming.targetIsoTime) {
    const parsedMs = new Date(incoming.targetIsoTime).getTime();
    if (!Number.isNaN(parsedMs)) {
      remainingSec = Math.max(0, Math.ceil((parsedMs - nowMs) / 1000));
    }
  }

  // Check enabled slots for an even earlier upcoming slot (or if quick timer has no targetIsoTime)
  const upcomingSlots = slots
    .filter((s) => s.enabled && s.startIsoTime)
    .map((s) => ({ slot: s, startMs: new Date(s.startIsoTime).getTime() }))
    .filter((x) => !Number.isNaN(x.startMs))
    .sort((a, b) => a.startMs - b.startMs);

  if (upcomingSlots.length > 0) {
    const earliest = upcomingSlots[0];
    const slotRemSec = Math.max(0, Math.ceil((earliest.startMs - nowMs) / 1000));
    if (remainingSec === null || slotRemSec < remainingSec) {
      remainingSec = slotRemSec;
      effectiveTargetIso = earliest.slot.startIsoTime;
    }
  }

  let activeSlotRemainingSec: number | null = null;
  if (incoming.activeSlotEndMs && incoming.activeSlotEndMs > nowMs) {
    activeSlotRemainingSec = Math.max(0, Math.ceil((incoming.activeSlotEndMs - nowMs) / 1000));
  }

  return {
    enabled: Boolean(incoming.enabled),
    targetIsoTime: effectiveTargetIso,
    remainingSec: incoming.enabled || upcomingSlots.length > 0 ? remainingSec : null,
    triggered: Boolean(incoming.triggered),
    autoStopAfterMinutes: Math.max(0, Number(incoming.autoStopAfterMinutes) || 0),
    endAction: incoming.endAction || 'stop-stream',
    activeSlotId: incoming.activeSlotId ?? null,
    activeSlotTitle: incoming.activeSlotTitle ?? null,
    activeSlotEndMs: incoming.activeSlotEndMs ?? null,
    activeSlotRemainingSec,
    slots,
    executionLogs,
  };
}

export interface ScheduleTickEvaluation {
  changed: boolean;
  updatedSchedule: ScheduleConfig;
  triggerSlot?: ScheduledBroadcastSlot | null;
  triggerQuickTimer?: boolean;
  autoEndAction?: ScheduleEndAction | null;
  autoEndSlotTitle?: string | null;
}

/**
 * Evaluates a 1-second tick against both the quick countdown timer and the multi-slot schedule queue,
 * as well as any active broadcast slot's auto-stop timer.
 */
export function evaluateScheduleTick(
  current: ScheduleConfig,
  nowMs = Date.now()
): ScheduleTickEvaluation {
  const slots: ScheduledBroadcastSlot[] = Array.isArray(current.slots)
    ? current.slots.map((s) => ({ ...s }))
    : [];
  const logs: ScheduleExecutionLog[] = Array.isArray(current.executionLogs)
    ? [...current.executionLogs]
    : [];

  let changed = false;
  let triggerSlot: ScheduledBroadcastSlot | null = null;
  let triggerQuickTimer = false;
  let autoEndAction: ScheduleEndAction | null = null;
  let autoEndSlotTitle: string | null = null;

  let enabled = current.enabled;
  let targetIsoTime = current.targetIsoTime;
  let triggered = current.triggered;
  let activeSlotId = current.activeSlotId ?? null;
  let activeSlotTitle = current.activeSlotTitle ?? null;
  let activeSlotEndMs = current.activeSlotEndMs ?? null;
  let activeSlotRemainingSec: number | null = null;

  // 1. Evaluate active slot auto-stop duration timer if running
  if (activeSlotEndMs !== null) {
    const endDiffSec = Math.max(0, Math.ceil((activeSlotEndMs - nowMs) / 1000));
    if (endDiffSec <= 0) {
      const slotRecord = slots.find((s) => s.id === activeSlotId);
      autoEndAction = slotRecord?.endAction || current.endAction || 'stop-stream';
      autoEndSlotTitle = activeSlotTitle || slotRecord?.title || 'Scheduled Broadcast';
      if (slotRecord && slotRecord.recurrence === 'once') {
        slotRecord.lastStatus = 'completed';
      }
      logs.unshift(
        createScheduleLog(
          autoEndSlotTitle,
          'auto-stopped',
          `Slot duration elapsed — executing end action (${autoEndAction}).`,
          activeSlotId || undefined,
          nowMs
        )
      );
      activeSlotId = null;
      activeSlotTitle = null;
      activeSlotEndMs = null;
      activeSlotRemainingSec = null;
      changed = true;
    } else {
      activeSlotRemainingSec = endDiffSec;
      if (activeSlotRemainingSec !== current.activeSlotRemainingSec) {
        changed = true;
      }
    }
  }

  // 2. Evaluate enabled multi-slot broadcast items
  for (const slot of slots) {
    if (!slot.enabled || !slot.startIsoTime) continue;
    const slotMs = new Date(slot.startIsoTime).getTime();
    if (Number.isNaN(slotMs)) continue;

    const diffSec = Math.max(0, Math.ceil((slotMs - nowMs) / 1000));
    if (diffSec <= 0 && !triggerSlot) {
      // Trigger this slot!
      triggerSlot = { ...slot };
      slot.lastTriggeredAt = nowMs;

      if (slot.durationMinutes > 0) {
        activeSlotId = slot.id;
        activeSlotTitle = slot.title;
        activeSlotEndMs = nowMs + slot.durationMinutes * 60_000;
        activeSlotRemainingSec = slot.durationMinutes * 60;
      } else {
        activeSlotId = slot.id;
        activeSlotTitle = slot.title;
        activeSlotEndMs = null;
        activeSlotRemainingSec = null;
      }

      const nextIso = computeNextOccurrenceIso(
        slot.startIsoTime,
        slot.recurrence,
        slot.daysOfWeek,
        nowMs
      );
      if (nextIso) {
        slot.startIsoTime = nextIso;
        slot.lastStatus = 'scheduled';
        logs.unshift(
          createScheduleLog(
            slot.title,
            'recurrence-advanced',
            `Triggered "${slot.title}" and advanced next recurring run to ${new Date(nextIso).toLocaleString()}.`,
            slot.id,
            nowMs
          )
        );
      } else {
        slot.enabled = false;
        slot.lastStatus = 'running';
        logs.unshift(
          createScheduleLog(
            slot.title,
            'triggered',
            `Triggered one-time scheduled broadcast "${slot.title}".`,
            slot.id,
            nowMs
          )
        );
      }
      changed = true;
    }
  }

  // 3. Evaluate explicit quick countdown timer if not already triggered by a slot
  if (!triggerSlot && enabled && targetIsoTime) {
    const targetMs = new Date(targetIsoTime).getTime();
    if (!Number.isNaN(targetMs)) {
      const diffSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
      if (diffSec <= 0 && !triggered) {
        triggerQuickTimer = true;
        enabled = false;
        triggered = true;
        if ((current.autoStopAfterMinutes || 0) > 0) {
          const mins = current.autoStopAfterMinutes!;
          activeSlotId = 'quick-timer';
          activeSlotTitle = 'Quick Scheduled Broadcast';
          activeSlotEndMs = nowMs + mins * 60_000;
          activeSlotRemainingSec = mins * 60;
        }
        logs.unshift(
          createScheduleLog(
            'Quick Countdown Timer',
            'triggered',
            'Quick countdown timer reached 00:00:00 — launching broadcast pipeline.',
            'quick-timer',
            nowMs
          )
        );
        changed = true;
      }
    }
  }

  // 4. Recompute nearest remainingSec across quick timer and enabled slots
  let nearestRemainingSec: number | null = null;
  let nearestTargetIso: string | null = targetIsoTime;

  if (enabled && targetIsoTime) {
    const ms = new Date(targetIsoTime).getTime();
    if (!Number.isNaN(ms)) {
      nearestRemainingSec = Math.max(0, Math.ceil((ms - nowMs) / 1000));
    }
  }

  const upcomingSlots = slots
    .filter((s) => s.enabled && s.startIsoTime)
    .map((s) => ({ slot: s, startMs: new Date(s.startIsoTime).getTime() }))
    .filter((x) => !Number.isNaN(x.startMs))
    .sort((a, b) => a.startMs - b.startMs);

  if (upcomingSlots.length > 0) {
    const earliest = upcomingSlots[0];
    const slotRemSec = Math.max(0, Math.ceil((earliest.startMs - nowMs) / 1000));
    if (nearestRemainingSec === null || slotRemSec < nearestRemainingSec) {
      nearestRemainingSec = slotRemSec;
      nearestTargetIso = earliest.slot.startIsoTime;
    }
  }

  if (triggerQuickTimer && upcomingSlots.length === 0) {
    nearestRemainingSec = 0;
  }

  if (
    nearestRemainingSec !== current.remainingSec ||
    nearestTargetIso !== current.targetIsoTime
  ) {
    changed = true;
  }

  const updatedSchedule: ScheduleConfig = {
    ...current,
    enabled,
    targetIsoTime: nearestTargetIso,
    remainingSec: nearestRemainingSec,
    triggered: triggerQuickTimer ? true : triggered,
    activeSlotId,
    activeSlotTitle,
    activeSlotEndMs,
    activeSlotRemainingSec,
    slots,
    executionLogs: logs.slice(0, MAX_EXECUTION_LOGS),
  };

  return {
    changed,
    updatedSchedule,
    triggerSlot,
    triggerQuickTimer,
    autoEndAction,
    autoEndSlotTitle,
  };
}

/**
 * Builds the `StartBroadcastPayload` for a triggered `ScheduledBroadcastSlot` or quick timer,
 * applying any slot-specific media subset, destination overrides, layout profile, and metadata preset.
 */
export function resolveScheduledLaunchPayload(
  state: PersistedAppState,
  slot?: ScheduledBroadcastSlot | null
): {
  payload: StartBroadcastPayload;
  metadataToSync: BroadcastMetadata | null;
  warmupSec: number;
} {
  let playlist: MediaItem[] = state.playlist;
  let playlistMode: PlaylistMode = state.playlistMode;
  let destinations: StreamDestination[] = state.destinations;
  let metadata: BroadcastMetadata = { ...state.metadata };
  let activeLayout: SceneLayoutProfile | undefined =
    state.layoutProfiles?.find((p) => p.id === state.activeLayoutProfileId) ||
    state.layoutProfiles?.[0];

  if (slot) {
    if (
      slot.mediaSourceMode === 'selected-items' &&
      Array.isArray(slot.mediaItemIds) &&
      slot.mediaItemIds.length > 0
    ) {
      const subset = state.playlist.filter((m) => slot.mediaItemIds!.includes(m.id));
      if (subset.length > 0) {
        playlist = subset;
      }
    }

    if (slot.playlistMode) {
      playlistMode = slot.playlistMode;
    }

    if (Array.isArray(slot.destinationIds) && slot.destinationIds.length > 0) {
      destinations = state.destinations.map((d) => ({
        ...d,
        enabled: slot.destinationIds!.includes(d.id),
      }));
    }

    if (slot.layoutProfileId && Array.isArray(state.layoutProfiles)) {
      const foundLayout = state.layoutProfiles.find((p) => p.id === slot.layoutProfileId);
      if (foundLayout) {
        activeLayout = foundLayout;
      }
    }

    if (slot.metadataPresetId && Array.isArray(state.metadataPresets)) {
      const preset = state.metadataPresets.find((p) => p.id === slot.metadataPresetId);
      if (preset) {
        metadata = { ...preset.metadata };
      }
    }

    if (slot.customStreamTitle && slot.customStreamTitle.trim()) {
      metadata = {
        ...metadata,
        title: slot.customStreamTitle.trim(),
      };
    }
  }

  const warmupSec = Math.max(0, Number(slot?.startWithBrbWarmupSec) || 0);
  const shouldSyncMeta = Boolean(slot?.syncMetadataBeforeStart);

  return {
    payload: {
      playlist,
      playlistMode,
      bufferGuard: state.bufferGuard,
      destinations,
      metadata,
      settings: state.settings,
      layoutProfile: activeLayout,
      startIndex: 0,
    },
    metadataToSync: shouldSyncMeta ? metadata : null,
    warmupSec,
  };
}
