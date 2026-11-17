import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Film,
  Layers,
  ListOrdered,
  Play,
  Plus,
  Power,
  Radio,
  Repeat,
  ShieldCheck,
  Sparkles,
  Trash2,
  Tv,
  X,
  Zap,
} from 'lucide-react';
import {
  BroadcastMetadata,
  LibraryAsset,
  MediaItem,
  MetadataPreset,
  PlaylistMode,
  SceneLayoutProfile,
  ScheduleConfig,
  ScheduledBroadcastSlot,
  ScheduleEndAction,
  ScheduleRecurrence,
  SmartQueueState,
  StreamDestination,
  TelemetrySnapshot,
  UiPreferences,
} from '../types/ipc';
import {
  computeNextOccurrenceIso,
  createScheduleLog,
  detectScheduleConflicts,
  validateSlotReadiness,
} from '../../electron/schedulerEngine';
import { useI18n } from '../i18n';
import { SmartQueuePanel } from '../components/scheduler/SmartQueuePanel';
import { ContentCalendarPanel } from '../components/scheduler/ContentCalendarPanel';

interface SchedulerViewProps {
  schedule: ScheduleConfig;
  playlist: MediaItem[];
  playlistMode: PlaylistMode;
  destinations: StreamDestination[];
  layoutProfiles: SceneLayoutProfile[];
  activeLayoutProfileId: string;
  metadata: BroadcastMetadata;
  metadataPresets: MetadataPreset[];
  telemetry: TelemetrySnapshot;
  smartQueue: SmartQueueState;
  library: LibraryAsset[];
  uiPreferences: UiPreferences;
  initialSubTab?: 'smart-queue' | 'calendar' | 'advanced';
  onConfigureSchedule: (schedule: ScheduleConfig) => void;
  onRunSlotNow: (slot: ScheduledBroadcastSlot) => void;
  onUpdateSmartQueue: (next: SmartQueueState) => void;
  onUpdateLibrary: (next: LibraryAsset[]) => void;
  onIngestFilesToLibrary: (files: FileList | File[]) => Promise<LibraryAsset[]>;
  onUpdateUiPreferences: (patch: Partial<UiPreferences>) => void;
  onOpenMediaQueue?: () => void;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const RECURRENCE_LABELS: Record<ScheduleRecurrence, string> = {
  once: 'One-Time Broadcast',
  daily: 'Every Day (24/7 Daily)',
  weekdays: 'Weekdays (Mon – Fri)',
  weekends: 'Weekends (Sat – Sun)',
  weekly: 'Weekly (Selected Days)',
};

const END_ACTION_LABELS: Record<ScheduleEndAction, string> = {
  'stop-stream': 'Stop Broadcast Cleanly',
  'switch-to-brb': 'Switch to BRB Intermission Slate',
  'keep-streaming': 'Keep Streaming Queue',
};

function formatCountdownHms(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || seconds < 0) return '00:00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

function formatDurationSec(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0m';
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.round(totalSec % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function toLocalDateTimeInputValue(isoString?: string | null): string {
  const base = isoString ? new Date(isoString) : new Date(Date.now() + 15 * 60 * 1000);
  const valid = Number.isNaN(base.getTime()) ? new Date(Date.now() + 15 * 60 * 1000) : base;
  const tzOffset = valid.getTimezoneOffset() * 60000;
  return new Date(valid.getTime() - tzOffset).toISOString().slice(0, 16);
}

export const SchedulerView: React.FC<SchedulerViewProps> = ({
  schedule,
  playlist,
  playlistMode,
  destinations,
  layoutProfiles,
  activeLayoutProfileId,
  metadata,
  metadataPresets,
  telemetry,
  smartQueue,
  library,
  uiPreferences,
  initialSubTab = 'smart-queue',
  onConfigureSchedule,
  onRunSlotNow,
  onUpdateSmartQueue,
  onUpdateLibrary,
  onIngestFilesToLibrary,
  onUpdateUiPreferences,
  onOpenMediaQueue,
}) => {
  const { t } = useI18n();
  const [schedulerTab, setSchedulerTab] = useState<'smart-queue' | 'calendar' | 'advanced'>(initialSubTab);
  React.useEffect(() => {
    setSchedulerTab(initialSubTab);
  }, [initialSubTab]);
  const slots: ScheduledBroadcastSlot[] = useMemo(
    () => (Array.isArray(schedule.slots) ? schedule.slots : []),
    [schedule.slots]
  );

  const executionLogs = useMemo(
    () => (Array.isArray(schedule.executionLogs) ? schedule.executionLogs : []),
    [schedule.executionLogs]
  );

  const conflicts = useMemo(() => detectScheduleConflicts(slots), [slots]);

  const [filterMode, setFilterMode] = useState<'all' | 'armed' | 'recurring' | 'conflicts'>('all');
  const [quickDateTime, setQuickDateTime] = useState<string>(() =>
    toLocalDateTimeInputValue(schedule.targetIsoTime)
  );
  const [quickAutoStopMin, setQuickAutoStopMin] = useState<number>(
    schedule.autoStopAfterMinutes ?? 0
  );
  const [quickEndAction, setQuickEndAction] = useState<ScheduleEndAction>(
    schedule.endAction || 'stop-stream'
  );

  // Composer Modal / Drawer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [slotTitle, setSlotTitle] = useState('Prime Time Live Broadcast');
  const [slotStartLocal, setSlotStartLocal] = useState<string>(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 30 * 60 * 1000).toISOString())
  );
  const [slotDurationMin, setSlotDurationMin] = useState<number>(60);
  const [slotRecurrence, setSlotRecurrence] = useState<ScheduleRecurrence>('once');
  const [slotDaysOfWeek, setSlotDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [slotPlaylistMode, setSlotPlaylistMode] = useState<PlaylistMode>(playlistMode);
  const [slotMediaSourceMode, setSlotMediaSourceMode] = useState<
    'active-queue' | 'selected-items'
  >('active-queue');
  const [slotMediaIds, setSlotMediaIds] = useState<string[]>([]);
  const [slotDestinationIds, setSlotDestinationIds] = useState<string[]>([]);
  const [slotLayoutId, setSlotLayoutId] = useState<string>(activeLayoutProfileId);
  const [slotMetadataPresetId, setSlotMetadataPresetId] = useState<string>('');
  const [slotCustomStreamTitle, setSlotCustomStreamTitle] = useState<string>('');
  const [slotSyncMetadata, setSlotSyncMetadata] = useState<boolean>(true);
  const [slotWarmupSec, setSlotWarmupSec] = useState<number>(0);
  const [slotEndAction, setSlotEndAction] = useState<ScheduleEndAction>('stop-stream');
  const [slotNotes, setSlotNotes] = useState<string>('');

  const isStreamingLive = telemetry.state === 'live' || telemetry.state === 'starting';

  // Find earliest upcoming enabled slot
  const nextUpcomingSlot = useMemo(() => {
    const enabled = slots
      .filter((s) => s.enabled && s.startIsoTime)
      .map((s) => ({ slot: s, ms: new Date(s.startIsoTime).getTime() }))
      .filter((item) => !Number.isNaN(item.ms))
      .sort((a, b) => a.ms - b.ms);
    return enabled[0]?.slot || null;
  }, [slots]);

  const filteredSlots = useMemo(() => {
    const conflictIds = new Set<string>();
    conflicts.forEach((c) => {
      conflictIds.add(c.slotAId);
      conflictIds.add(c.slotBId);
    });

    return [...slots]
      .sort((a, b) => new Date(a.startIsoTime).getTime() - new Date(b.startIsoTime).getTime())
      .filter((slot) => {
        if (filterMode === 'armed') return slot.enabled;
        if (filterMode === 'recurring') return slot.recurrence !== 'once';
        if (filterMode === 'conflicts') return conflictIds.has(slot.id);
        return true;
      });
  }, [slots, filterMode, conflicts]);

  const applyQuickOffsetMinutes = (minutesFromNow: number) => {
    const target = new Date(Date.now() + minutesFromNow * 60_000);
    setQuickDateTime(toLocalDateTimeInputValue(target.toISOString()));
    const logEntry = createScheduleLog(
      'Quick Countdown Timer',
      'armed',
      `Armed quick launch timer for +${minutesFromNow} min (${target.toLocaleTimeString()}).`,
      'quick-timer'
    );
    onConfigureSchedule({
      ...schedule,
      enabled: true,
      targetIsoTime: target.toISOString(),
      remainingSec: minutesFromNow * 60,
      triggered: false,
      autoStopAfterMinutes: quickAutoStopMin,
      endAction: quickEndAction,
      slots,
      executionLogs: [logEntry, ...executionLogs],
    });
  };

  const handleToggleQuickTimer = () => {
    if (schedule.enabled) {
      onConfigureSchedule({
        ...schedule,
        enabled: false,
        remainingSec: null,
        triggered: false,
        slots,
      });
      return;
    }

    const parsed = new Date(quickDateTime);
    if (Number.isNaN(parsed.getTime())) return;
    const remSec = Math.max(0, Math.ceil((parsed.getTime() - Date.now()) / 1000));
    const logEntry = createScheduleLog(
      'Quick Countdown Timer',
      'armed',
      `Armed countdown for ${parsed.toLocaleString()}.`,
      'quick-timer'
    );
    onConfigureSchedule({
      ...schedule,
      enabled: true,
      targetIsoTime: parsed.toISOString(),
      remainingSec: remSec,
      triggered: false,
      autoStopAfterMinutes: quickAutoStopMin,
      endAction: quickEndAction,
      slots,
      executionLogs: [logEntry, ...executionLogs],
    });
  };

  const openNewSlotComposer = (presetTemplate?: 'daily-show' | 'vertical-drop' | 'marathon') => {
    setEditingSlotId(null);
    const defaultStart = new Date(Date.now() + 60 * 60 * 1000);
    defaultStart.setSeconds(0, 0);

    if (presetTemplate === 'daily-show') {
      setSlotTitle('Daily Broadcast Show (16:9)');
      setSlotRecurrence('daily');
      setSlotDurationMin(60);
      setSlotLayoutId('layout-horizontal-16x9');
      setSlotPlaylistMode('sequential');
      setSlotWarmupSec(60);
      setSlotEndAction('stop-stream');
    } else if (presetTemplate === 'vertical-drop') {
      setSlotTitle('Instagram Live Vertical 9:16 Drop');
      setSlotRecurrence('weekdays');
      setSlotDurationMin(45);
      setSlotLayoutId('layout-vertical-9x16');
      setSlotPlaylistMode('sequential');
      const igDest = destinations.find((d) => d.platform === 'instagram');
      setSlotDestinationIds(igDest ? [igDest.id] : []);
      setSlotWarmupSec(0);
      setSlotEndAction('stop-stream');
    } else if (presetTemplate === 'marathon') {
      setSlotTitle('24/7 Weekend Continuous Loop');
      setSlotRecurrence('weekends');
      setSlotDurationMin(240);
      setSlotLayoutId(activeLayoutProfileId);
      setSlotPlaylistMode('loop');
      setSlotWarmupSec(0);
      setSlotEndAction('switch-to-brb');
    } else {
      setSlotTitle(metadata.title || 'Scheduled Live Broadcast');
      setSlotRecurrence('once');
      setSlotDurationMin(60);
      setSlotLayoutId(activeLayoutProfileId);
      setSlotPlaylistMode(playlistMode);
      setSlotDestinationIds([]);
      setSlotWarmupSec(0);
      setSlotEndAction('stop-stream');
    }

    setSlotStartLocal(toLocalDateTimeInputValue(defaultStart.toISOString()));
    setSlotMediaSourceMode('active-queue');
    setSlotMediaIds(playlist.map((m) => m.id));
    setSlotMetadataPresetId('');
    setSlotCustomStreamTitle('');
    setSlotSyncMetadata(true);
    setSlotNotes('');
    setComposerOpen(true);
  };

  const openEditSlotComposer = (slot: ScheduledBroadcastSlot) => {
    setEditingSlotId(slot.id);
    setSlotTitle(slot.title);
    setSlotStartLocal(toLocalDateTimeInputValue(slot.startIsoTime));
    setSlotDurationMin(slot.durationMinutes);
    setSlotRecurrence(slot.recurrence);
    setSlotDaysOfWeek(slot.daysOfWeek || [1, 3, 5]);
    setSlotPlaylistMode(slot.playlistMode || playlistMode);
    setSlotMediaSourceMode(slot.mediaSourceMode || 'active-queue');
    setSlotMediaIds(slot.mediaItemIds || []);
    setSlotDestinationIds(slot.destinationIds || []);
    setSlotLayoutId(slot.layoutProfileId || activeLayoutProfileId);
    setSlotMetadataPresetId(slot.metadataPresetId || '');
    setSlotCustomStreamTitle(slot.customStreamTitle || '');
    setSlotSyncMetadata(slot.syncMetadataBeforeStart ?? true);
    setSlotWarmupSec(slot.startWithBrbWarmupSec || 0);
    setSlotEndAction(slot.endAction || 'stop-stream');
    setSlotNotes(slot.notes || '');
    setComposerOpen(true);
  };

  const handleSaveSlot = () => {
    const parsedDate = new Date(slotStartLocal);
    if (Number.isNaN(parsedDate.getTime())) return;

    const cleanTitle = slotTitle.trim() || 'Scheduled Broadcast';
    const newSlot: ScheduledBroadcastSlot = {
      id: editingSlotId || `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      enabled: true,
      startIsoTime: parsedDate.toISOString(),
      durationMinutes: Math.max(0, Number(slotDurationMin) || 0),
      recurrence: slotRecurrence,
      daysOfWeek: slotRecurrence === 'weekly' ? slotDaysOfWeek : undefined,
      playlistMode: slotPlaylistMode,
      mediaSourceMode: slotMediaSourceMode,
      mediaItemIds: slotMediaSourceMode === 'selected-items' ? slotMediaIds : undefined,
      destinationIds: slotDestinationIds.length > 0 ? slotDestinationIds : undefined,
      layoutProfileId: slotLayoutId || undefined,
      metadataPresetId: slotMetadataPresetId || undefined,
      customStreamTitle: slotCustomStreamTitle.trim() || undefined,
      syncMetadataBeforeStart: slotSyncMetadata,
      startWithBrbWarmupSec: Math.max(0, Number(slotWarmupSec) || 0),
      endAction: slotEndAction,
      lastStatus: 'scheduled',
      notes: slotNotes.trim() || undefined,
    };

    const nextSlots = editingSlotId
      ? slots.map((s) => (s.id === editingSlotId ? newSlot : s))
      : [...slots, newSlot];

    const logEntry = createScheduleLog(
      newSlot.title,
      'armed',
      `${editingSlotId ? 'Updated' : 'Created & armed'} slot for ${parsedDate.toLocaleString()} (${RECURRENCE_LABELS[newSlot.recurrence]}).`,
      newSlot.id
    );

    onConfigureSchedule({
      ...schedule,
      slots: nextSlots,
      executionLogs: [logEntry, ...executionLogs],
    });
    setComposerOpen(false);
  };

  const handleToggleSlotEnabled = (slotId: string) => {
    const nextSlots = slots.map((s) => {
      if (s.id !== slotId) return s;
      const nextEnabled = !s.enabled;
      // If re-enabling a slot whose startIsoTime is in the past and recurrence !== 'once', advance it
      let nextIso = s.startIsoTime;
      if (nextEnabled && new Date(s.startIsoTime).getTime() <= Date.now()) {
        if (s.recurrence !== 'once') {
          nextIso =
            computeNextOccurrenceIso(s.startIsoTime, s.recurrence, s.daysOfWeek) || s.startIsoTime;
        } else {
          // Bump 15 minutes into the future so it doesn't fire accidentally on past timestamp
          nextIso = new Date(Date.now() + 15 * 60_000).toISOString();
        }
      }
      return {
        ...s,
        enabled: nextEnabled,
        startIsoTime: nextIso,
        lastStatus: nextEnabled ? ('scheduled' as const) : ('skipped' as const),
      };
    });

    onConfigureSchedule({
      ...schedule,
      slots: nextSlots,
    });
  };

  const handleDuplicateSlot = (slot: ScheduledBroadcastSlot) => {
    const nextDayIso = new Date(
      new Date(slot.startIsoTime).getTime() + 24 * 3600 * 1000
    ).toISOString();
    const copy: ScheduledBroadcastSlot = {
      ...slot,
      id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${slot.title} (Copy)`,
      startIsoTime: nextDayIso,
      lastStatus: 'scheduled',
    };
    onConfigureSchedule({
      ...schedule,
      slots: [...slots, copy],
    });
  };

  const handleDeleteSlot = (slotId: string) => {
    onConfigureSchedule({
      ...schedule,
      slots: slots.filter((s) => s.id !== slotId),
    });
  };

  const handleClearExecutionLogs = () => {
    onConfigureSchedule({
      ...schedule,
      executionLogs: [],
    });
  };

  const toggleDayOfWeek = (day: number) => {
    setSlotDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const toggleDestinationOverride = (destId: string) => {
    setSlotDestinationIds((prev) =>
      prev.includes(destId) ? prev.filter((id) => id !== destId) : [...prev, destId]
    );
  };

  const toggleMediaItemSelection = (mediaId: string) => {
    setSlotMediaIds((prev) =>
      prev.includes(mediaId) ? prev.filter((id) => id !== mediaId) : [...prev, mediaId]
    );
  };

  const armedCount =
    slots.filter((s) => s.enabled).length +
    (schedule.enabled ? 1 : 0) +
    (smartQueue.entries || []).filter((e) => e.status === 'queued').length;

  return (
    <div className="h-full overflow-y-auto px-[32px] py-[24px] space-y-6 yt-canvas font-sans">
      {/* =====================================================================
          TOP HEADER: Broadcast Playout & Automation Studio + Sub-Tabs
          ===================================================================== */}
      <div className="border-b border-[var(--yt-border)]">
        <div className="pb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <CalendarClock className="w-5 h-5 text-[#0066ff]" />
              <h1 className="yt-title-page">{t('nav.schedule')}</h1>
              {armedCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-semibold text-emerald-500 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {t('sched.armedCount', { count: armedCount })}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700/50 text-[11px] font-medium text-gray-500 dark:text-gray-400">
                  {t('sched.standby')}
                </span>
              )}
            </div>
            <p className="yt-text-secondary mt-1">{t('queue.subtitle')}</p>
          </div>

          {/* Preset Slot Templates & New Slot CTA */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSchedulerTab('advanced');
                openNewSlotComposer('daily-show');
              }}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-700/50 text-xs font-medium text-gray-700 dark:text-gray-200 flex items-center gap-1.5 cursor-pointer transition"
              title="Create a recurring daily 16:9 show"
            >
              <Repeat className="w-3.5 h-3.5 text-[#0066ff]" />
              <span>{t('sched.dailyShowBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSchedulerTab('advanced');
                openNewSlotComposer('vertical-drop');
              }}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-700/50 text-xs font-medium text-gray-700 dark:text-gray-200 flex items-center gap-1.5 cursor-pointer transition"
              title="Create a 9:16 vertical Instagram Live scheduled slot"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#E1306C]" />
              <span>{t('sched.mobileSlotBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSchedulerTab('advanced');
                openNewSlotComposer();
              }}
              className="px-4 py-2 rounded-xl bg-[#0066ff] hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              <span>{t('sched.scheduleSlotBtn')}</span>
            </button>
          </div>
        </div>

        {/* Contextual Horizontal Sub-Tabs (48px height, 2px active bar) */}
        <div className="flex items-center gap-1 -mb-px">
          <button
            type="button"
            onClick={() => setSchedulerTab('smart-queue')}
            className={`h-[48px] px-[16px] text-[13px] font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
              schedulerTab === 'smart-queue'
                ? 'border-[#0066ff] text-[#0066ff]'
                : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100'
            }`}
          >
            <ListOrdered className="w-4 h-4" />
            <span>{t('sched.tab.queue')}</span>
            <span className="px-2 py-0.5 rounded-lg bg-[#0066ff]/10 text-[#0066ff] text-[11px] font-mono">
              {(smartQueue.entries || []).filter((e) => e.status === 'queued').length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSchedulerTab('calendar')}
            className={`h-[48px] px-[16px] text-[13px] font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
              schedulerTab === 'calendar'
                ? 'border-[#0066ff] text-[#0066ff]'
                : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>{t('sched.tab.calendar')}</span>
            <span className="px-2 py-0.5 rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700/50 text-gray-600 dark:text-gray-300 text-[10px] uppercase">
              {uiPreferences.calendarSystem}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSchedulerTab('advanced')}
            className={`h-[48px] px-[16px] text-[13px] font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
              schedulerTab === 'advanced'
                ? 'border-[#0066ff] text-[#0066ff]'
                : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{t('sched.tab.slots')}</span>
            <span className="px-1.5 py-0.2 rounded-full bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] text-[var(--yt-text-secondary)] text-[11px] font-mono">
              {slots.length}
            </span>
          </button>
        </div>
      </div>

      {/* TAB 1: BUFFER-INSPIRED SMART TIME-SLOT QUEUE & MEDIA LIBRARY */}
      {schedulerTab === 'smart-queue' && (
        <SmartQueuePanel
          queue={smartQueue}
          library={library}
          onChangeQueue={onUpdateSmartQueue}
          onChangeLibrary={onUpdateLibrary}
          onIngestFiles={onIngestFilesToLibrary}
        />
      )}

      {/* TAB 2: NOVINHUB / BEEHUB DUAL JALALI & GREGORIAN MONTHLY CONTENT CALENDAR */}
      {schedulerTab === 'calendar' && (
        <ContentCalendarPanel
          queue={smartQueue}
          library={library}
          oneOffSlots={slots}
          onChangeQueue={onUpdateSmartQueue}
          onChangeCalendarSystem={(system) => onUpdateUiPreferences({ calendarSystem: system })}
        />
      )}

      {/* TAB 3: ONE-OFF & ADVANCED RECURRING BROADCAST SLOTS */}
      {schedulerTab === 'advanced' && (
        <>

      {/* =====================================================================
          CONFLICT DETECTION BANNER (If overlapping slots exist)
          ===================================================================== */}
      {conflicts.length > 0 && (
        <div className="p-4 rounded-[10px] bg-amber-500/10 border border-amber-500/40 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-amber-300 uppercase tracking-wider">
              Schedule Overlap Detected ({conflicts.length})
            </div>
            {conflicts.map((c, idx) => (
              <div key={idx} className="text-amber-200/90">
                • {c.message}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =====================================================================
          HERO GRID: Live Countdown Deck (Left 5 Cols) + Quick Launch Timer (Right 7 Cols)
          ===================================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* LEFT 5 COLS: Master Next-Up Countdown & Active Slot Monitor */}
        <div className="xl:col-span-5 yt-card p-5 flex flex-col justify-between space-y-4 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio
                className={`w-4 h-4 ${
                  schedule.remainingSec !== null ? 'text-emerald-400 animate-pulse' : 'text-zinc-500'
                }`}
              />
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--yt-text-secondary)]">
                Next Automated Playout Trigger
              </span>
            </div>
            {schedule.targetIsoTime && schedule.remainingSec !== null && (
              <span className="text-[11px] font-mono text-[#3EA6FF]">
                {new Date(schedule.targetIsoTime).toLocaleString()}
              </span>
            )}
          </div>

          <div className="py-3 px-4 rounded-[10px] bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] flex items-center justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-[var(--yt-text-secondary)]">
                {schedule.remainingSec !== null
                  ? nextUpcomingSlot
                    ? `Next Slot: ${nextUpcomingSlot.title}`
                    : 'Quick Countdown Armed'
                  : 'No Armed Countdown'}
              </div>
              <div className="text-3xl sm:text-4xl font-mono font-bold tracking-tight text-[var(--yt-text-primary)] mt-1">
                {formatCountdownHms(schedule.remainingSec)}
              </div>
            </div>

            {nextUpcomingSlot && (
              <button
                type="button"
                disabled={isStreamingLive}
                onClick={() => onRunSlotNow(nextUpcomingSlot)}
                className="yt-btn-secondary !text-xs flex items-center gap-1.5 disabled:opacity-40"
                title="Trigger this scheduled slot immediately"
              >
                <Play className="w-3.5 h-3.5 text-emerald-400 fill-current" />
                <span>Launch Now</span>
              </button>
            )}
          </div>

          {/* Active Running Slot Auto-Stop Progress (When a scheduled broadcast has an auto-stop timer) */}
          {schedule.activeSlotEndMs && schedule.activeSlotRemainingSec !== null ? (
            <div className="p-3 rounded-[8px] bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-emerald-300 block">
                  Active Slot Auto-Stop: {schedule.activeSlotTitle || 'Scheduled Stream'}
                </span>
                <span className="text-emerald-200/80 text-[11px]">
                  Ends in {formatCountdownHms(schedule.activeSlotRemainingSec)} (
                  {END_ACTION_LABELS[schedule.endAction || 'stop-stream']})
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onConfigureSchedule({
                    ...schedule,
                    activeSlotEndMs: null,
                    activeSlotRemainingSec: null,
                  })
                }
                className="px-2.5 py-1 rounded bg-zinc-900/80 border border-zinc-700 text-zinc-300 hover:text-white text-[11px] cursor-pointer"
              >
                Cancel Auto-Stop
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between text-xs text-[var(--yt-text-secondary)] pt-1">
              <span>Queue Ready: {playlist.length} video(s)</span>
              <span>
                Enabled Targets: {destinations.filter((d) => d.enabled && d.rtmpUrl.trim()).length}{' '}
                platform(s)
              </span>
            </div>
          )}
        </div>

        {/* RIGHT 7 COLS: Instant Countdown & Quick Launch Timer */}
        <div className="xl:col-span-7 yt-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--yt-border)] pb-3">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-[var(--yt-text-primary)]">
                Quick Countdown Timer &amp; Instant Presets
              </h2>
            </div>

            {/* One-Click Minute Offset Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: '+5m', mins: 5 },
                { label: '+15m', mins: 15 },
                { label: '+30m', mins: 30 },
                { label: '+1h', mins: 60 },
                { label: '+2h', mins: 120 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyQuickOffsetMinutes(preset.mins)}
                  className="px-2.5 py-1 rounded-[6px] bg-[var(--yt-bg-canvas)] hover:bg-[#3EA6FF]/15 border border-[var(--yt-border)] hover:border-[#3EA6FF]/50 text-xs font-mono text-[var(--yt-text-primary)] transition cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div>
              <label className="text-[11px] font-medium text-[var(--yt-text-secondary)] block mb-1">
                Target Launch Date &amp; Time
              </label>
              <input
                type="datetime-local"
                value={quickDateTime}
                disabled={schedule.enabled}
                onChange={(e) => setQuickDateTime(e.target.value)}
                className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-xs text-[var(--yt-text-primary)] disabled:opacity-50"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-[var(--yt-text-secondary)] block mb-1">
                Auto-Stop Duration Limit
              </label>
              <select
                value={quickAutoStopMin}
                disabled={schedule.enabled}
                onChange={(e) => setQuickAutoStopMin(Number(e.target.value))}
                className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-xs text-[var(--yt-text-primary)] disabled:opacity-50"
              >
                <option value={0}>No Limit (Play Full Queue)</option>
                <option value={15}>Auto-Stop after 15 mins</option>
                <option value={30}>Auto-Stop after 30 mins</option>
                <option value={60}>Auto-Stop after 1 hour</option>
                <option value={120}>Auto-Stop after 2 hours</option>
                <option value={240}>Auto-Stop after 4 hours</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-medium text-[var(--yt-text-secondary)] block mb-1">
                When Duration Ends
              </label>
              <select
                value={quickEndAction}
                disabled={schedule.enabled}
                onChange={(e) => setQuickEndAction(e.target.value as ScheduleEndAction)}
                className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-xs text-[var(--yt-text-primary)] disabled:opacity-50"
              >
                <option value="stop-stream">Stop Stream Cleanly</option>
                <option value="switch-to-brb">Switch to BRB Slate</option>
                <option value="keep-streaming">Keep Streaming</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-[var(--yt-text-secondary)]">
              Uses your active Media Queue ({playlist.length} files) and enabled RTMP destinations.
            </span>

            <button
              type="button"
              onClick={handleToggleQuickTimer}
              className={`px-4 py-2 rounded-[6px] text-xs font-semibold flex items-center gap-2 cursor-pointer transition ${
                schedule.enabled
                  ? 'bg-[#FF0000] hover:bg-[#CC0000] text-white'
                  : 'bg-[#3EA6FF] hover:bg-[#3EA6FF]/90 text-[#0D0D0D]'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{schedule.enabled ? 'Disarm Quick Timer' : 'Arm Quick Countdown'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          MULTI-SLOT BROADCAST SCHEDULE TABLE & CARDS
          ===================================================================== */}
      <div className="yt-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--yt-border)] pb-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#3EA6FF]" />
            <h2 className="text-sm font-semibold text-[var(--yt-text-primary)]">
              Scheduled Broadcast Slots ({slots.length})
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${slots.length})` },
                { id: 'armed', label: `Armed (${slots.filter((s) => s.enabled).length})` },
                {
                  id: 'recurring',
                  label: `Recurring (${slots.filter((s) => s.recurrence !== 'once').length})`,
                },
                { id: 'conflicts', label: `Conflicts (${conflicts.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-3 py-1.5 rounded-[6px] text-xs font-medium cursor-pointer transition ${
                  filterMode === tab.id
                    ? 'bg-[#3EA6FF]/15 text-[#3EA6FF] border border-[#3EA6FF]/40'
                    : 'bg-[var(--yt-bg-canvas)] text-[var(--yt-text-secondary)] border border-[var(--yt-border)] hover:text-[var(--yt-text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredSlots.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-3 bg-[var(--yt-bg-canvas)] rounded-[10px] border border-dashed border-[var(--yt-border)]">
            <CalendarClock className="w-10 h-10 text-zinc-500 mx-auto" />
            <div className="text-sm font-semibold text-[var(--yt-text-primary)]">
              No Scheduled Broadcast Slots Yet
            </div>
            <p className="text-xs text-[var(--yt-text-secondary)] max-w-md mx-auto">
              Create one-time or recurring broadcast slots with dedicated 16:9 or 9:16 Scene
              Layouts, platform targets, BRB Starting Soon warmup, and automated stop timers.
            </p>
            <div className="pt-2 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => openNewSlotComposer()}
                className="yt-btn-primary bg-[#3EA6FF] text-[#0D0D0D] !text-xs font-semibold"
              >
                + Create First Broadcast Slot
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredSlots.map((slot) => {
              const readiness = validateSlotReadiness(slot, playlist, destinations);
              const assignedLayout =
                layoutProfiles.find((p) => p.id === slot.layoutProfileId) || layoutProfiles[0];
              const targetDests =
                Array.isArray(slot.destinationIds) && slot.destinationIds.length > 0
                  ? destinations.filter((d) => slot.destinationIds!.includes(d.id))
                  : destinations.filter((d) => d.enabled);
              const startMs = new Date(slot.startIsoTime).getTime();
              const diffSec = Math.max(0, Math.ceil((startMs - Date.now()) / 1000));

              return (
                <div
                  key={slot.id}
                  className={`p-4 rounded-[10px] border transition ${
                    slot.enabled
                      ? 'bg-[var(--yt-bg-canvas)] border-[var(--yt-border)] hover:border-[#3EA6FF]/50'
                      : 'bg-[var(--yt-bg-canvas)]/50 border-[var(--yt-border)] opacity-70'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    {/* Left Info Column */}
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                            slot.enabled
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                          }`}
                        >
                          {slot.enabled ? 'ARMED' : slot.lastStatus?.toUpperCase() || 'PAUSED'}
                        </span>

                        <h3 className="text-sm font-semibold text-[var(--yt-text-primary)] truncate">
                          {slot.title}
                        </h3>

                        <span className="px-2 py-0.5 rounded bg-[#3EA6FF]/10 border border-[#3EA6FF]/30 text-[11px] text-[#3EA6FF] font-medium">
                          {RECURRENCE_LABELS[slot.recurrence]}
                          {slot.recurrence === 'weekly' &&
                          slot.daysOfWeek &&
                          slot.daysOfWeek.length > 0
                            ? ` (${slot.daysOfWeek.map((d) => DAY_LABELS[d]).join(', ')})`
                            : ''}
                        </span>

                        {slot.durationMinutes > 0 && (
                          <span className="px-2 py-0.5 rounded bg-purple-500/10 border border-purple-500/30 text-[11px] text-purple-300 font-mono">
                            {slot.durationMinutes}m → {END_ACTION_LABELS[slot.endAction]}
                          </span>
                        )}

                        {(slot.startWithBrbWarmupSec || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300">
                            {slot.startWithBrbWarmupSec}s BRB Warmup
                          </span>
                        )}
                      </div>

                      {/* Metadata Row: Time, Layout, Destinations, Media Readiness */}
                      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--yt-text-secondary)]">
                        <div className="flex items-center gap-1.5 font-mono text-[var(--yt-text-primary)]">
                          <Clock className="w-3.5 h-3.5 text-[#3EA6FF]" />
                          <span>{new Date(slot.startIsoTime).toLocaleString()}</span>
                          {slot.enabled && diffSec > 0 && (
                            <span className="text-emerald-400 ml-1">
                              (in {formatCountdownHms(diffSec)})
                            </span>
                          )}
                        </div>

                        {assignedLayout && (
                          <div className="flex items-center gap-1">
                            <Layers className="w-3.5 h-3.5 text-indigo-400" />
                            <span>
                              {assignedLayout.aspectRatio} • {assignedLayout.name.split('(')[0]}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center gap-1">
                          <Tv className="w-3.5 h-3.5 text-purple-400" />
                          <span>
                            {targetDests.length > 0
                              ? targetDests.map((d) => d.name).join(', ')
                              : 'No active targets'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <Film className="w-3.5 h-3.5 text-emerald-400" />
                          <span>
                            {slot.mediaSourceMode === 'selected-items'
                              ? `${slot.mediaItemIds?.length || 0} selected video(s)`
                              : `Active Queue (${playlist.length})`}{' '}
                            • {formatDurationSec(readiness.totalMediaDurationSec)}
                          </span>
                        </div>
                      </div>

                      {/* Readiness Warnings if any */}
                      {!readiness.ready && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {readiness.issues.map((issue, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-300"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              {issue}
                            </span>
                          ))}
                          {onOpenMediaQueue && playlist.length === 0 && (
                            <button
                              type="button"
                              onClick={onOpenMediaQueue}
                              className="text-[11px] text-[#3EA6FF] underline cursor-pointer"
                            >
                              Add Videos to Queue →
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Right Action Controls */}
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isStreamingLive}
                        onClick={() => onRunSlotNow(slot)}
                        className="px-2.5 py-1.5 rounded-[6px] bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        title="Launch this broadcast slot immediately"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Run Now</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleSlotEnabled(slot.id)}
                        className={`px-2.5 py-1.5 rounded-[6px] border text-xs font-semibold cursor-pointer transition ${
                          slot.enabled
                            ? 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-white'
                            : 'bg-[#3EA6FF]/15 border-[#3EA6FF]/40 text-[#3EA6FF]'
                        }`}
                      >
                        {slot.enabled ? 'Pause' : 'Arm'}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditSlotComposer(slot)}
                        className="p-1.5 rounded-[6px] bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] cursor-pointer"
                        title="Edit Slot"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDuplicateSlot(slot)}
                        className="p-1.5 rounded-[6px] bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] cursor-pointer"
                        title="Duplicate Slot (+1 Day)"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteSlot(slot.id)}
                        className="p-1.5 rounded-[6px] bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                        title="Delete Slot"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* =====================================================================
          AUTOMATED PLAYOUT EXECUTION LOG
          ===================================================================== */}
      <div className="yt-card p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-[var(--yt-border)] pb-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-[var(--yt-text-primary)]">
              Automated Playout Execution Log ({executionLogs.length})
            </h3>
          </div>
          {executionLogs.length > 0 && (
            <button
              type="button"
              onClick={handleClearExecutionLogs}
              className="text-xs text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] cursor-pointer"
            >
              Clear History
            </button>
          )}
        </div>

        {executionLogs.length === 0 ? (
          <div className="text-xs text-[var(--yt-text-secondary)] py-3">
            No scheduled events executed yet. Events will be logged here when slots arm, trigger,
            auto-stop, or advance to their next recurring date.
          </div>
        ) : (
          <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
            {executionLogs.map((log) => (
              <div
                key={log.id}
                className="px-3 py-2 rounded-[6px] bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-[#3EA6FF]/15 text-[#3EA6FF] font-mono text-[10px] uppercase shrink-0">
                    {log.event}
                  </span>
                  <span className="font-semibold text-[var(--yt-text-primary)] shrink-0">
                    {log.slotTitle}:
                  </span>
                  <span className="text-[var(--yt-text-secondary)] truncate">{log.detail}</span>
                </div>
                <span className="text-[11px] font-mono text-[var(--yt-text-secondary)] shrink-0">
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
        </>
      )}

      {/* =====================================================================
          SLOT COMPOSER MODAL (Create / Edit Scheduled Broadcast Slot)
          ===================================================================== */}
      {composerOpen && (
        <div className="fixed inset-0 z-[1200] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 font-sans">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-[12px] bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-[var(--yt-border)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CalendarClock className="w-5 h-5 text-[#3EA6FF]" />
                <h3 className="text-[16px] font-semibold text-[var(--yt-text-primary)]">
                  {editingSlotId ? 'Edit Scheduled Broadcast Slot' : 'New Scheduled Broadcast Slot'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Scrollable Form Body */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Row 1: Slot Title & Start Date/Time */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    Broadcast Slot Title
                  </label>
                  <input
                    type="text"
                    value={slotTitle}
                    onChange={(e) => setSlotTitle(e.target.value)}
                    placeholder="e.g., Prime Time Gaming Stream"
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  />
                </div>

                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    Start Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    value={slotStartLocal}
                    onChange={(e) => setSlotStartLocal(e.target.value)}
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  />
                </div>
              </div>

              {/* Row 2: Recurrence Pattern & Weekly Days */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    Recurrence Schedule
                  </label>
                  <select
                    value={slotRecurrence}
                    onChange={(e) => setSlotRecurrence(e.target.value as ScheduleRecurrence)}
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  >
                    <option value="once">One-Time Broadcast</option>
                    <option value="daily">Every Day (Daily)</option>
                    <option value="weekdays">Weekdays (Mon – Fri)</option>
                    <option value="weekends">Weekends (Sat – Sun)</option>
                    <option value="weekly">Weekly (Select Days)</option>
                  </select>
                </div>

                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    Scene Layout &amp; Aspect Ratio Profile
                  </label>
                  <select
                    value={slotLayoutId}
                    onChange={(e) => setSlotLayoutId(e.target.value)}
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  >
                    {layoutProfiles.map((prof) => (
                      <option key={prof.id} value={prof.id}>
                        {prof.aspectRatio} — {prof.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {slotRecurrence === 'weekly' && (
                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1.5">
                    Active Days of the Week
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {DAY_LABELS.map((label, idx) => {
                      const active = slotDaysOfWeek.includes(idx);
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => toggleDayOfWeek(idx)}
                          className={`px-3 py-1.5 rounded-[6px] border font-semibold cursor-pointer ${
                            active
                              ? 'bg-[#3EA6FF] text-[#0D0D0D] border-[#3EA6FF]'
                              : 'bg-[var(--yt-bg-canvas)] text-[var(--yt-text-secondary)] border-[var(--yt-border)]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Row 3: Slot Duration, End Action & BRB Warmup */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    Slot Duration (Minutes)
                  </label>
                  <select
                    value={slotDurationMin}
                    onChange={(e) => setSlotDurationMin(Number(e.target.value))}
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  >
                    <option value={0}>0m (Play Until Queue Ends)</option>
                    <option value={15}>15 Minutes</option>
                    <option value={30}>30 Minutes</option>
                    <option value={45}>45 Minutes</option>
                    <option value={60}>60 Minutes (1 Hour)</option>
                    <option value={90}>90 Minutes (1.5 Hours)</option>
                    <option value={120}>120 Minutes (2 Hours)</option>
                    <option value={180}>180 Minutes (3 Hours)</option>
                    <option value={240}>240 Minutes (4 Hours)</option>
                  </select>
                </div>

                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    End-of-Slot Action
                  </label>
                  <select
                    value={slotEndAction}
                    onChange={(e) => setSlotEndAction(e.target.value as ScheduleEndAction)}
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  >
                    <option value="stop-stream">Stop Broadcast Cleanly</option>
                    <option value="switch-to-brb">Switch to BRB Slate</option>
                    <option value="keep-streaming">Keep Streaming Queue</option>
                  </select>
                </div>

                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    BRB &ldquo;Starting Soon&rdquo; Lead-In
                  </label>
                  <select
                    value={slotWarmupSec}
                    onChange={(e) => setSlotWarmupSec(Number(e.target.value))}
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  >
                    <option value={0}>0s (Start Video Immediately)</option>
                    <option value={30}>30s BRB Starting Soon Slate</option>
                    <option value={60}>60s (1 Min) BRB Lead-In</option>
                    <option value={180}>180s (3 Min) BRB Lead-In</option>
                    <option value={300}>300s (5 Min) BRB Lead-In</option>
                  </select>
                </div>
              </div>

              {/* Row 4: Target Destinations Override */}
              <div>
                <label className="font-medium text-[var(--yt-text-secondary)] block mb-1.5">
                  Target Broadcast Platforms (Leave unchecked to use all enabled destinations)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {destinations.map((dest) => {
                    const checked = slotDestinationIds.includes(dest.id);
                    return (
                      <label
                        key={dest.id}
                        className={`p-2.5 rounded-[6px] border flex items-center gap-2 cursor-pointer ${
                          checked
                            ? 'bg-[#3EA6FF]/15 border-[#3EA6FF] text-[var(--yt-text-primary)]'
                            : 'bg-[var(--yt-bg-canvas)] border-[var(--yt-border)] text-[var(--yt-text-secondary)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDestinationOverride(dest.id)}
                          className="accent-[#3EA6FF]"
                        />
                        <span className="truncate">{dest.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Row 5: Media Queue Selection & Playback Mode */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    Media Playout Source
                  </label>
                  <select
                    value={slotMediaSourceMode}
                    onChange={(e) =>
                      setSlotMediaSourceMode(e.target.value as 'active-queue' | 'selected-items')
                    }
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  >
                    <option value="active-queue">
                      Entire Active Media Queue ({playlist.length} files)
                    </option>
                    <option value="selected-items">Select Specific Videos for This Slot</option>
                  </select>
                </div>

                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    Slot Playback Mode
                  </label>
                  <select
                    value={slotPlaylistMode}
                    onChange={(e) => setSlotPlaylistMode(e.target.value as PlaylistMode)}
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  >
                    <option value="sequential">Sequential (Play in Order)</option>
                    <option value="loop">Infinite Loop (-stream_loop / Queue Repeat)</option>
                    <option value="single">Single First Video Only</option>
                  </select>
                </div>
              </div>

              {slotMediaSourceMode === 'selected-items' && (
                <div className="p-3 rounded-[8px] bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] max-h-36 overflow-y-auto space-y-1.5">
                  {playlist.length === 0 ? (
                    <div className="text-[var(--yt-text-secondary)]">
                      No videos in queue yet. Add videos in the Content tab first.
                    </div>
                  ) : (
                    playlist.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-center justify-between gap-2 py-1 px-2 rounded hover:bg-[var(--yt-bg-surface)] cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={slotMediaIds.includes(item.id)}
                            onChange={() => toggleMediaItemSelection(item.id)}
                            className="accent-[#3EA6FF]"
                          />
                          <span className="truncate text-[var(--yt-text-primary)]">
                            {item.name}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-[var(--yt-text-secondary)] shrink-0">
                          {formatDurationSec(item.durationSec)}
                        </span>
                      </label>
                    ))
                  )}
                </div>
              )}

              {/* Row 6: Metadata Preset & Custom Stream Title */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    Metadata Preset Override (Optional)
                  </label>
                  <select
                    value={slotMetadataPresetId}
                    onChange={(e) => setSlotMetadataPresetId(e.target.value)}
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  >
                    <option value="">Use Current Studio Metadata</option>
                    {metadataPresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name} ({preset.metadata.title})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-medium text-[var(--yt-text-secondary)] block mb-1">
                    Custom Live Stream Title Override (Optional)
                  </label>
                  <input
                    type="text"
                    value={slotCustomStreamTitle}
                    onChange={(e) => setSlotCustomStreamTitle(e.target.value)}
                    placeholder="Override broadcast title for this slot..."
                    className="w-full h-[38px] px-3 rounded-[6px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]"
                  />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-[var(--yt-bg-header)] border-t border-[var(--yt-border)] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="yt-btn-secondary !text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveSlot}
                className="yt-btn-primary bg-[#3EA6FF] hover:bg-[#3EA6FF]/90 text-[#0D0D0D] !text-xs font-semibold flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{editingSlotId ? 'Save Slot Changes' : 'Arm & Save Broadcast Slot'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
