import type {
  BroadcastMetadata,
  LibraryAsset,
  PersistedAppState,
  ScheduleConfig,
  SmartQueueState,
  StartBroadcastPayload,
  StartBroadcastResponse,
  TelemetrySnapshot,
} from './types';
import { processQueueTick, type QueueLaunch } from './queueEngine';

export interface SchedulerServiceDeps {
  getState: () => PersistedAppState;
  updateState: (partial: Partial<PersistedAppState>) => PersistedAppState;
  getTelemetrySnapshot: () => TelemetrySnapshot;
  startBroadcast: (payload: StartBroadcastPayload) => Promise<StartBroadcastResponse> | StartBroadcastResponse;
  onQueueUpdated?: (payload: { smartQueue: SmartQueueState; library: LibraryAsset[] }) => void;
  onScheduleTick?: (schedule: ScheduleConfig) => void;
  onSlotTriggered?: (launch: QueueLaunch) => void;
  onMetadataUpdated?: (metadata: BroadcastMetadata) => void;
}

/**
 * Non-destructive Scheduler Service wrapper around the existing FFmpeg/RTMP engine.
 * Periodically inspects `SmartQueueState` (`TimeSlots` + `Queue`) and `Profiles`,
 * and triggers `ffmpegEngine.startBroadcast(payload)` when a scheduled slot arrives.
 */
export class SchedulerService {
  private timer: NodeJS.Timeout | null = null;
  private readonly deps: SchedulerServiceDeps;

  constructor(deps: SchedulerServiceDeps) {
    this.deps = deps;
  }

  public start(intervalMs = 1000): void {
    this.stop();
    this.timer = setInterval(() => {
      this.tick();
    }, intervalMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public tick(nowMs = Date.now()): QueueLaunch | undefined {
    const state = this.deps.getState();
    if (!state.smartQueue) return undefined;

    const snap = this.deps.getTelemetrySnapshot();
    const streamIdle = snap.state === 'idle' || snap.state === 'error';
    const result = processQueueTick(state, nowMs, streamIdle);

    if (result.changed) {
      this.deps.updateState({
        smartQueue: result.smartQueue,
        library: result.library,
      });
      this.deps.onQueueUpdated?.({
        smartQueue: result.smartQueue,
        library: result.library,
      });
    }

    const launch = result.launch;
    if (!launch) return undefined;

    this.deps.onSlotTriggered?.(launch);

    if (launch.metadataToSync) {
      this.deps.updateState({ metadata: launch.metadataToSync });
      this.deps.onMetadataUpdated?.(launch.metadataToSync);
    }

    // Feed the resolved payload directly into the black-box FFmpeg/RTMP engine
    void this.deps.startBroadcast(launch.payload);

    // Arm slot duration auto-stop timer if configured on the TimeSlot
    if (launch.slot.durationMinutes > 0) {
      const sched = this.deps.getState().schedule;
      const endMs = nowMs + launch.slot.durationMinutes * 60_000;
      const updatedSchedule: ScheduleConfig = {
        ...sched,
        activeSlotId: launch.entry.id,
        activeSlotTitle: launch.asset.name,
        activeSlotEndMs: endMs,
        activeSlotRemainingSec: launch.slot.durationMinutes * 60,
        endAction: launch.slot.endAction,
      };
      this.deps.updateState({ schedule: updatedSchedule });
      this.deps.onScheduleTick?.(updatedSchedule);
    }

    return launch;
  }
}
