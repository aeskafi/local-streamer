import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Globe2 } from 'lucide-react';
import {
  assignAssetToOccurrence,
  expandOccurrences,
  findEntryForOccurrence,
  moveEntry,
  type QueueOccurrence,
} from '../../../electron/queueEngine';
import type {
  CalendarSystemId,
  LibraryAsset,
  QueueEntry,
  ScheduledBroadcastSlot,
  SmartQueueState,
} from '../../types/ipc';
import { useI18n, type TranslationKey } from '../../i18n';
import {
  addLocalDays,
  addMonths,
  formatMonthTitle,
  localDateKey,
  monthGrid,
  startOfLocalDay,
  toCivil,
  weekdayLabels,
} from '../../lib/calendar';
import { ASSET_MIME, ENTRY_MIME } from './SmartQueuePanel';

interface ContentCalendarPanelProps {
  queue: SmartQueueState;
  library: LibraryAsset[];
  oneOffSlots: ScheduledBroadcastSlot[];
  onChangeQueue: (next: SmartQueueState) => void;
  onChangeCalendarSystem: (system: CalendarSystemId) => void;
}

interface CalEvent {
  id: string;
  kind: 'queue' | 'empty' | 'oneoff';
  ms: number;
  label: string;
  status?: QueueEntry['status'];
  entryId?: string;
}

const CHIP_STYLES: Record<string, string> = {
  queued:
    'bg-[#0066ff]/10 text-[#0066ff] border-[#0066ff]/30 dark:bg-[#0066ff]/15 dark:text-[#0066ff] dark:border-[#0066ff]/40',
  running: 'bg-[#FF0000]/15 text-[#FF4E45] border-[#FF0000]/40',
  aired: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40',
  skipped: 'bg-gray-200/70 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-300 dark:border-gray-700/50',
  missed: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40',
  empty: 'border-dashed border-gray-200 dark:border-gray-700/50 text-gray-500 dark:text-gray-400',
  oneoff: 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/40',
};

const MAX_CHIPS_PER_DAY = 3;

function hhmm(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const ContentCalendarPanel: React.FC<ContentCalendarPanelProps> = ({
  queue,
  library,
  oneOffSlots,
  onChangeQueue,
  onChangeCalendarSystem,
}) => {
  const { t, n, locale, calendarSystem, weekStartsOn, formatDate } = useI18n();

  const today = useMemo(() => startOfLocalDay(new Date()), []);
  const [view, setView] = useState(() => {
    const c = toCivil(new Date(), calendarSystem);
    return { year: c.year, month: c.month };
  });
  const [selectedKey, setSelectedKey] = useState<string>(() => localDateKey(new Date()));
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Re-center on the current month whenever the display calendar flips (month numbers differ per system).
  useEffect(() => {
    const c = toCivil(new Date(), calendarSystem);
    setView({ year: c.year, month: c.month });
  }, [calendarSystem]);

  const grid = useMemo(
    () => monthGrid(calendarSystem, view.year, view.month, weekStartsOn),
    [calendarSystem, view.year, view.month, weekStartsOn]
  );
  const weekdays = useMemo(() => weekdayLabels(locale, weekStartsOn), [locale, weekStartsOn]);
  const assetById = useMemo(() => new Map(library.map((a) => [a.id, a])), [library]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalEvent[]>();
    const push = (key: string, ev: CalEvent) => {
      const list = map.get(key);
      if (list) list.push(ev);
      else map.set(key, [ev]);
    };

    const gridStart = grid[0][0].date;
    const gridEnd = addLocalDays(grid[grid.length - 1][6].date, 1);
    const nowMs = Date.now();
    const inRange = (ms: number) => ms >= gridStart.getTime() && ms < gridEnd.getTime();

    // Real queue entries (any status).
    for (const entry of queue.entries) {
      const ms = Date.parse(entry.occurrenceIso);
      if (Number.isNaN(ms) || !inRange(ms)) continue;
      push(localDateKey(new Date(ms)), {
        id: entry.id,
        kind: 'queue',
        ms,
        label: assetById.get(entry.assetId)?.name || entry.assetId,
        status: entry.status,
        entryId: entry.id,
      });
    }

    // Free future occurrences.
    const spanDays = grid.length * 7;
    const from = Math.max(gridStart.getTime(), nowMs);
    for (const occ of expandOccurrences(queue.slots, from, spanDays)) {
      if (!inRange(occ.ms)) continue;
      if (findEntryForOccurrence(queue, occ.slotTemplateId, occ.iso)) continue;
      push(localDateKey(new Date(occ.ms)), {
        id: occ.key,
        kind: 'empty',
        ms: occ.ms,
        label: queue.slots.find((s) => s.id === occ.slotTemplateId)?.label || '',
      });
    }

    // One-off scheduled broadcasts.
    for (const slot of oneOffSlots) {
      if (!slot.enabled) continue;
      const ms = Date.parse(slot.startIsoTime);
      if (Number.isNaN(ms) || !inRange(ms)) continue;
      push(localDateKey(new Date(ms)), { id: slot.id, kind: 'oneoff', ms, label: slot.title });
    }

    for (const list of map.values()) list.sort((a, b) => a.ms - b.ms);
    return map;
  }, [grid, queue, assetById, oneOffSlots]);

  const firstFreeOccurrenceOnDay = (date: Date): QueueOccurrence | null => {
    const key = localDateKey(date);
    const from = Math.max(startOfLocalDay(date).getTime(), Date.now());
    const candidates = expandOccurrences(queue.slots, from, 1).filter(
      (o) => localDateKey(new Date(o.ms)) === key
    );
    return (
      candidates.find((o) => !findEntryForOccurrence(queue, o.slotTemplateId, o.iso)) || null
    );
  };

  const handleDropOnDay = (e: React.DragEvent, date: Date) => {
    e.preventDefault();
    setDragOverKey(null);
    const entryId = e.dataTransfer.getData(ENTRY_MIME);
    const assetId = e.dataTransfer.getData(ASSET_MIME);
    if (!entryId && !assetId) return;

    const target = firstFreeOccurrenceOnDay(date);
    if (!target) {
      setNotice(t('calendar.dayFull'));
      return;
    }
    setNotice(null);
    if (entryId) {
      onChangeQueue(moveEntry(queue, entryId, target.slotTemplateId, target.iso));
    } else {
      onChangeQueue(assignAssetToOccurrence(queue, assetId, target.slotTemplateId, target.iso).queue);
    }
  };

  const goMonth = (delta: number) => setView((v) => addMonths(calendarSystem, v.year, v.month, delta));
  const goToday = () => {
    const c = toCivil(new Date(), calendarSystem);
    setView({ year: c.year, month: c.month });
    setSelectedKey(localDateKey(new Date()));
  };

  const selectedEvents = eventsByDay.get(selectedKey) || [];
  const selectedDate = (() => {
    const [y, m, d] = selectedKey.split('-').map(Number);
    return new Date(y, m - 1, d);
  })();
  const todayKey = localDateKey(today);
  // In RTL layouts the visual "previous" arrow must point right; swap the icons accordingly.
  const PrevIcon = locale === 'fa' ? ChevronRight : ChevronLeft;
  const NextIcon = locale === 'fa' ? ChevronLeft : ChevronRight;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => goMonth(-1)}
            className="yt-icon-btn"
            aria-label="previous month"
          >
            <PrevIcon className="w-4 h-4" />
          </button>
          <h2 className="text-base font-semibold text-[var(--yt-text-primary)] min-w-[170px] text-center">
            {formatMonthTitle(calendarSystem, view.year, view.month, locale)}
          </h2>
          <button
            type="button"
            onClick={() => goMonth(1)}
            className="yt-icon-btn"
            aria-label="next month"
          >
            <NextIcon className="w-4 h-4" />
          </button>
          <button type="button" onClick={goToday} className="yt-btn-secondary !text-xs">
            {t('calendar.today')}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Globe2 className="w-4 h-4 text-gray-500 dark:text-gray-400" />
          {(['gregorian', 'jalali'] as const).map((sys) => (
            <button
              key={sys}
              type="button"
              onClick={() => onChangeCalendarSystem(sys)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                calendarSystem === sys
                  ? 'bg-[#0066ff] hover:bg-blue-700 text-white border-[#0066ff]'
                  : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700/50 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
            >
              {t(`calendar.${sys}` as TranslationKey)}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('calendar.moveHint')}</p>
      {notice && (
        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-600 dark:text-amber-300">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-9 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 p-4">
          <div className="grid grid-cols-7 gap-1.5 mb-2">
            {weekdays.map((label, i) => (
              <div
                key={i}
                className="text-center text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 py-1"
              >
                {label}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {grid.flat().map((cell) => {
              const events = eventsByDay.get(cell.key) || [];
              const isToday = cell.key === todayKey;
              const isSelected = cell.key === selectedKey;
              const isOver = dragOverKey === cell.key;
              const shown = events.slice(0, MAX_CHIPS_PER_DAY);
              const extra = events.length - shown.length;
              return (
                <div
                  key={cell.key}
                  onClick={() => setSelectedKey(cell.key)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverKey(cell.key);
                  }}
                  onDragLeave={() => setDragOverKey((k) => (k === cell.key ? null : k))}
                  onDrop={(e) => handleDropOnDay(e, cell.date)}
                  className={`min-h-[96px] p-2 rounded-xl border cursor-pointer transition flex flex-col gap-1 ${
                    isOver
                      ? 'border-[#0066ff] bg-[#0066ff]/10'
                      : isSelected
                        ? 'border-[#0066ff] bg-[#0066ff]/5 dark:bg-[#0066ff]/10'
                        : 'border-gray-200 dark:border-gray-700/50 bg-gray-50/60 dark:bg-gray-800/40'
                  } ${cell.inMonth ? '' : 'opacity-45'}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[11px] font-semibold w-5 h-5 flex items-center justify-center rounded-full ${
                        isToday
                          ? 'bg-[#0066ff] text-white'
                          : 'text-gray-900 dark:text-gray-100'
                      }`}
                    >
                      {n(cell.civil.day)}
                    </span>
                  </div>
                  {shown.map((ev) => {
                    const style = CHIP_STYLES[ev.kind === 'queue' ? ev.status || 'queued' : ev.kind];
                    const draggable = ev.kind === 'queue' && ev.status === 'queued';
                    return (
                      <div
                        key={ev.id}
                        draggable={draggable}
                        onDragStart={(e) => {
                          if (ev.entryId) {
                            e.dataTransfer.setData(ENTRY_MIME, ev.entryId);
                            e.dataTransfer.effectAllowed = 'move';
                          }
                        }}
                        title={`${hhmm(ev.ms)} ${ev.label}`}
                        className={`text-[10px] leading-[14px] px-1.5 py-0.5 rounded-lg border truncate ${style} ${
                          draggable ? 'cursor-grab' : ''
                        }`}
                      >
                        <span className="font-mono">{n(hhmm(ev.ms))}</span>{' '}
                        {ev.kind === 'empty' ? '·' : ev.label}
                      </div>
                    );
                  })}
                  {extra > 0 && (
                    <div className="text-[10px] text-gray-500 dark:text-gray-400">
                      {t('calendar.more', { count: extra })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected day detail */}
        <div className="xl:col-span-3 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 p-5 space-y-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-gray-500 dark:text-gray-400">
              {t('calendar.selectedDay')}
            </div>
            <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              {formatDate(selectedDate, false)}
            </div>
          </div>
          {selectedEvents.length === 0 ? (
            <div className="text-xs text-gray-500 dark:text-gray-400">{t('calendar.noEvents')}</div>
          ) : (
            <div className="space-y-2">
              {selectedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`px-3 py-2.5 rounded-xl border text-xs ${
                    CHIP_STYLES[ev.kind === 'queue' ? ev.status || 'queued' : ev.kind]
                  }`}
                >
                  <div className="font-mono font-semibold">{n(hhmm(ev.ms))}</div>
                  <div className="truncate">
                    {ev.kind === 'empty' ? t('queue.emptySlot') : ev.label}
                  </div>
                  {ev.kind === 'queue' && ev.status && (
                    <div className="text-[10px] opacity-80">
                      {t(`queue.status.${ev.status}` as TranslationKey)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
