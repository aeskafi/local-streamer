import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Clock,
  FileVideo,
  GripVertical,
  ListPlus,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  appendAssetToNextFree,
  assignAssetToOccurrence,
  buildQueueRows,
  isActiveEntry,
  moveEntry,
  removeEntry,
  type QueueOccurrence,
} from '../../../electron/queueEngine';
import type {
  LibraryAsset,
  QueueEntry,
  QueueSlotTemplate,
  ScheduleEndAction,
  SmartQueueState,
} from '../../types/ipc';
import { useI18n, type TranslationKey } from '../../i18n';
import { localDateKey, weekdayLabels } from '../../lib/calendar';

export const ASSET_MIME = 'application/x-localstreamer-asset';
export const ENTRY_MIME = 'application/x-localstreamer-entry';

interface SmartQueuePanelProps {
  queue: SmartQueueState;
  library: LibraryAsset[];
  onChangeQueue: (next: SmartQueueState) => void;
  onChangeLibrary: (next: LibraryAsset[]) => void;
  onIngestFiles: (files: FileList | File[]) => Promise<LibraryAsset[]>;
}

export function formatDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0:00';
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.floor(totalSec % 60);
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const STATUS_STYLES: Record<QueueEntry['status'], string> = {
  queued:
    'bg-[#0066ff]/10 text-[#0066ff] border-[#0066ff]/30 dark:bg-[#0066ff]/15 dark:text-[#0066ff] dark:border-[#0066ff]/40',
  running: 'bg-[#FF0000]/15 text-[#FF4E45] border-[#FF0000]/40',
  aired: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40',
  skipped: 'bg-gray-200/70 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-300 dark:border-gray-700/50',
  missed: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40',
};

export const SmartQueuePanel: React.FC<SmartQueuePanelProps> = ({
  queue,
  library,
  onChangeQueue,
  onChangeLibrary,
  onIngestFiles,
}) => {
  const { t, n, formatDate, locale, weekStartsOn } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [libraryDragOver, setLibraryDragOver] = useState(false);
  const [expandedSlotId, setExpandedSlotId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [fullNotice, setFullNotice] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Always read the freshest queue after async work (file probing) completes.
  const queueRef = useRef(queue);
  queueRef.current = queue;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const rows = useMemo(() => buildQueueRows(queue, library, now, 40), [queue, library, now]);

  const rowsByDay = useMemo(() => {
    const groups: { dayKey: string; date: Date; rows: typeof rows }[] = [];
    for (const row of rows) {
      const date = new Date(row.occurrence.ms);
      const dayKey = localDateKey(date);
      const last = groups[groups.length - 1];
      if (last && last.dayKey === dayKey) last.rows.push(row);
      else groups.push({ dayKey, date, rows: [row] });
    }
    return groups;
  }, [rows]);

  const assetById = useMemo(() => new Map(library.map((a) => [a.id, a])), [library]);

  const activeAssetIds = useMemo(
    () => new Set(queue.entries.filter(isActiveEntry).map((e) => e.assetId)),
    [queue.entries]
  );

  const history = useMemo(
    () =>
      queue.entries
        .filter((e) => !isActiveEntry(e))
        .sort((a, b) => Date.parse(b.occurrenceIso) - Date.parse(a.occurrenceIso))
        .slice(0, 8),
    [queue.entries]
  );

  const filteredLibrary = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...library]
      .sort((a, b) => b.addedAt - a.addedAt)
      .filter((a) => !q || a.name.toLowerCase().includes(q) || a.tags.some((tag) => tag.includes(q)));
  }, [library, search]);

  const dayOrder = useMemo(() => {
    const labels = weekdayLabels(locale, weekStartsOn);
    return Array.from({ length: 7 }, (_, i) => ({
      dow: (weekStartsOn + i) % 7,
      label: labels[i],
    }));
  }, [locale, weekStartsOn]);

  // ---------- Slot editing ----------
  const updateSlot = (id: string, patch: Partial<QueueSlotTemplate>) => {
    onChangeQueue({
      ...queue,
      slots: queue.slots.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const addSlot = () => {
    const slot: QueueSlotTemplate = {
      id: `slot-tpl-${Date.now()}`,
      label: t('queue.addSlot'),
      enabled: true,
      timeLocal: '20:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      durationMinutes: 0,
      endAction: 'stop-stream',
    };
    onChangeQueue({ ...queue, slots: [...queue.slots, slot] });
    setExpandedSlotId(slot.id);
  };

  const removeSlot = (id: string) => {
    onChangeQueue({
      ...queue,
      slots: queue.slots.filter((s) => s.id !== id),
      entries: queue.entries.filter((e) => !(e.slotTemplateId === id && e.status === 'queued')),
    });
  };

  const toggleDay = (slot: QueueSlotTemplate, dow: number) => {
    const days = slot.days.includes(dow) ? slot.days.filter((d) => d !== dow) : [...slot.days, dow];
    updateSlot(slot.id, { days: days.sort() });
  };

  const describeDays = (days: number[]): string => {
    const set = new Set(days);
    if (set.size === 7) return t('queue.everyDay');
    if (set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d))) return t('queue.weekdays');
    if (set.size === 2 && set.has(0) && set.has(6)) return t('queue.weekends');
    return dayOrder
      .filter((d) => set.has(d.dow))
      .map((d) => d.label)
      .join(' · ');
  };

  // ---------- Placing videos ----------
  const placeAssets = (assetIds: string[], target?: QueueOccurrence) => {
    let next = queueRef.current;
    let placedAny = false;
    let failed = false;
    assetIds.forEach((assetId, index) => {
      if (index === 0 && target) {
        next = assignAssetToOccurrence(next, assetId, target.slotTemplateId, target.iso).queue;
        placedAny = true;
        return;
      }
      const res = appendAssetToNextFree(next, assetId);
      if (res.entry) {
        next = res.queue;
        placedAny = true;
      } else {
        failed = true;
      }
    });
    if (placedAny) onChangeQueue(next);
    setFullNotice(failed);
  };

  const ingestAndMaybePlace = async (files: FileList | File[], target?: QueueOccurrence) => {
    const created = await onIngestFiles(files);
    if (created.length === 0) return;
    if (target || queueRef.current.autoFill) {
      placeAssets(
        created.map((a) => a.id),
        target
      );
    }
  };

  const handleDropOnOccurrence = async (e: React.DragEvent, occ: QueueOccurrence) => {
    e.preventDefault();
    setDragOverKey(null);
    const entryId = e.dataTransfer.getData(ENTRY_MIME);
    const assetId = e.dataTransfer.getData(ASSET_MIME);
    if (entryId) {
      onChangeQueue(moveEntry(queueRef.current, entryId, occ.slotTemplateId, occ.iso));
      return;
    }
    if (assetId) {
      placeAssets([assetId], occ);
      return;
    }
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await ingestAndMaybePlace(e.dataTransfer.files, occ);
    }
  };

  const handleDropOnLibrary = async (e: React.DragEvent) => {
    e.preventDefault();
    setLibraryDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await ingestAndMaybePlace(e.dataTransfer.files);
    }
  };

  const removeAsset = (assetId: string) => {
    onChangeLibrary(library.filter((a) => a.id !== assetId));
    onChangeQueue({
      ...queue,
      entries: queue.entries.filter((e) => !(e.assetId === assetId && e.status === 'queued')),
    });
  };

  const assetStatusLabel = (asset: LibraryAsset): { text: string; cls: string } => {
    if (activeAssetIds.has(asset.id)) {
      return { text: t('queue.asset.scheduled'), cls: STATUS_STYLES.queued };
    }
    if (asset.timesAired > 0) return { text: t('queue.asset.aired'), cls: STATUS_STYLES.aired };
    return {
      text: t(`queue.asset.${asset.status}` as TranslationKey),
      cls: 'bg-[var(--yt-bg-canvas)] text-[var(--yt-text-secondary)] border-[var(--yt-border)]',
    };
  };

  const endActionLabel = (a: ScheduleEndAction): string =>
    a === 'stop-stream' ? t('queue.endStop') : a === 'switch-to-brb' ? t('queue.endBrb') : t('queue.endKeep');

  const inputCls =
    'h-[36px] px-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 text-xs text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[#0066ff]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-xs text-gray-600 dark:text-gray-400 max-w-2xl">{t('queue.subtitle')}</p>
        <div className="flex items-center gap-4 text-xs text-gray-600 dark:text-gray-400">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={queue.autoFill}
              onChange={(e) => onChangeQueue({ ...queue, autoFill: e.target.checked })}
              className="accent-[#0066ff]"
            />
            <span>{t('queue.autoFill')}</span>
          </label>
          <label className="flex items-center gap-2">
            <span>{t('queue.lookahead')}</span>
            <input
              type="number"
              min={1}
              max={180}
              value={queue.lookaheadDays}
              onChange={(e) =>
                onChangeQueue({
                  ...queue,
                  lookaheadDays: Math.max(1, Math.min(180, Number(e.target.value) || 30)),
                })
              }
              className={`${inputCls} w-[72px]`}
            />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: slots + upcoming */}
        <div className="xl:col-span-8 space-y-6">
          {/* Weekly time slots */}
          <div className="rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700/50 pb-3.5">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0066ff]" />
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {t('queue.slots')}
                </h2>
              </div>
              <button
                type="button"
                onClick={addSlot}
                className="px-3.5 py-1.5 rounded-xl bg-[#0066ff] hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('queue.addSlot')}</span>
              </button>
            </div>

            {queue.slots.length === 0 && (
              <div className="py-6 text-center text-xs text-gray-500 dark:text-gray-400">
                {t('queue.noSlots')}
              </div>
            )}

            <div className="space-y-2.5">
              {queue.slots.map((slot) => {
                const expanded = expandedSlotId === slot.id;
                return (
                  <div
                    key={slot.id}
                    className={`rounded-xl border bg-gray-50/70 dark:bg-gray-800/40 ${
                      slot.enabled
                        ? 'border-gray-200 dark:border-gray-700/50'
                        : 'border-gray-200 dark:border-gray-700/50 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setExpandedSlotId(expanded ? null : slot.id)}
                        className="flex items-center gap-3 min-w-0 text-start cursor-pointer flex-1"
                      >
                        <span className="font-mono text-sm font-semibold text-gray-900 dark:text-gray-100">
                          {n(slot.timeLocal)}
                        </span>
                        <span className="text-xs font-medium text-gray-900 dark:text-gray-100 truncate">
                          {slot.label}
                        </span>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                          {describeDays(slot.days)}
                        </span>
                        {!slot.enabled && (
                          <span className="text-[10px] px-2 py-0.5 rounded-lg bg-gray-200 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                            {t('queue.slotDisabled')}
                          </span>
                        )}
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="checkbox"
                          checked={slot.enabled}
                          onChange={(e) => updateSlot(slot.id, { enabled: e.target.checked })}
                          className="accent-[#0066ff]"
                          aria-label={slot.label}
                        />
                        <button
                          type="button"
                          onClick={() => removeSlot(slot.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          title={t('queue.remove')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="px-4 pb-4 pt-2 space-y-3 border-t border-gray-200 dark:border-gray-700/50">
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
                          <label className="text-[11px] text-gray-500 dark:text-gray-400 space-y-1">
                            <span>{t('queue.slotLabel')}</span>
                            <input
                              type="text"
                              value={slot.label}
                              onChange={(e) => updateSlot(slot.id, { label: e.target.value })}
                              className={`${inputCls} w-full`}
                            />
                          </label>
                          <label className="text-[11px] text-gray-500 dark:text-gray-400 space-y-1">
                            <span>{t('queue.slotTime')}</span>
                            <input
                              type="time"
                              value={slot.timeLocal}
                              onChange={(e) =>
                                e.target.value && updateSlot(slot.id, { timeLocal: e.target.value })
                              }
                              className={`${inputCls} w-full`}
                            />
                          </label>
                          <label className="text-[11px] text-gray-500 dark:text-gray-400 space-y-1">
                            <span>{t('queue.slotDuration')}</span>
                            <input
                              type="number"
                              min={0}
                              max={720}
                              value={slot.durationMinutes}
                              onChange={(e) =>
                                updateSlot(slot.id, {
                                  durationMinutes: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className={`${inputCls} w-full`}
                            />
                          </label>
                          <label className="text-[11px] text-gray-500 dark:text-gray-400 space-y-1">
                            <span>{t('queue.slotEnd')}</span>
                            <select
                              value={slot.endAction}
                              onChange={(e) =>
                                updateSlot(slot.id, { endAction: e.target.value as ScheduleEndAction })
                              }
                              className={`${inputCls} w-full`}
                            >
                              {(['stop-stream', 'switch-to-brb', 'keep-streaming'] as const).map((a) => (
                                <option key={a} value={a}>
                                  {endActionLabel(a)}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] text-gray-500 dark:text-gray-400">
                            {t('queue.slotDays')}
                          </span>
                          {dayOrder.map((d) => {
                            const active = slot.days.includes(d.dow);
                            return (
                              <button
                                key={d.dow}
                                type="button"
                                onClick={() => toggleDay(slot, d.dow)}
                                className={`px-2.5 py-1 rounded-xl border text-[11px] font-semibold transition cursor-pointer ${
                                  active
                                    ? 'bg-[#0066ff] hover:bg-blue-700 text-white border-[#0066ff]'
                                    : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700/50'
                                }`}
                              >
                                {d.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Upcoming occurrences */}
          <div className="rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700/50 pb-3.5">
              <div className="flex items-center gap-2">
                <CalendarPlus className="w-4 h-4 text-[#0066ff]" />
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {t('queue.upcoming')}
                </h2>
              </div>
              <span className="text-[11px] text-gray-500 dark:text-gray-400">{t('queue.dragHint')}</span>
            </div>

            {fullNotice && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-600 dark:text-amber-300 flex items-center justify-between">
                <span>{t('queue.queueFull', { days: queue.lookaheadDays })}</span>
                <button type="button" onClick={() => setFullNotice(false)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {rows.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-500 dark:text-gray-400">
                {t('queue.noSlots')}
              </div>
            ) : (
              <div className="space-y-4">
                {rowsByDay.map((group) => (
                  <div key={group.dayKey} className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                      {formatDate(group.date, false)}
                    </div>
                    {group.rows.map((row) => {
                      const occ = row.occurrence;
                      const isOver = dragOverKey === occ.key;
                      const entry = row.entry;
                      return (
                        <div
                          key={occ.key}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverKey(occ.key);
                          }}
                          onDragLeave={() => setDragOverKey((k) => (k === occ.key ? null : k))}
                          onDrop={(e) => void handleDropOnOccurrence(e, occ)}
                          className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border transition ${
                            isOver
                              ? 'border-[#0066ff] bg-[#0066ff]/10'
                              : entry
                                ? 'border-gray-200 dark:border-gray-700/50 bg-gray-50/70 dark:bg-gray-800/40'
                                : 'border-dashed border-gray-200 dark:border-gray-700/50 bg-transparent'
                          }`}
                        >
                          <div className="w-[64px] shrink-0 font-mono text-sm font-semibold text-gray-900 dark:text-gray-100">
                            {n(
                              `${String(new Date(occ.ms).getHours()).padStart(2, '0')}:${String(new Date(occ.ms).getMinutes()).padStart(2, '0')}`
                            )}
                          </div>
                          <div className="w-[110px] shrink-0 text-[11px] text-gray-500 dark:text-gray-400 truncate">
                            {row.slot.label}
                          </div>

                          {entry && row.asset ? (
                            <div
                              draggable={entry.status === 'queued'}
                              onDragStart={(e) => {
                                e.dataTransfer.setData(ENTRY_MIME, entry.id);
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              className="flex-1 min-w-0 flex items-center gap-2 cursor-grab"
                            >
                              <GripVertical className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                              <FileVideo className="w-4 h-4 text-[#0066ff] shrink-0" />
                              <span className="text-xs text-gray-900 dark:text-gray-100 truncate">
                                {row.asset.name}
                              </span>
                              <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400 shrink-0">
                                {n(formatDuration(row.asset.durationSec))}
                              </span>
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded-lg border shrink-0 ${STATUS_STYLES[entry.status]}`}
                              >
                                {t(`queue.status.${entry.status}` as TranslationKey)}
                              </span>
                              {entry.status === 'queued' && (
                                <button
                                  type="button"
                                  onClick={() => onChangeQueue(removeEntry(queue, entry.id))}
                                  className="p-1 rounded-lg text-gray-400 hover:text-rose-500 cursor-pointer ms-auto"
                                  title={t('queue.remove')}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex-1 text-xs text-gray-400 dark:text-gray-500 italic">
                              {t('queue.emptySlot')}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* History */}
          <div className="rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 p-6 space-y-2.5">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{t('queue.history')}</h3>
            {history.length === 0 ? (
              <div className="text-xs text-gray-500 dark:text-gray-400">{t('queue.noHistory')}</div>
            ) : (
              history.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-gray-50/70 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-700/50 text-xs"
                >
                  <span className="truncate text-gray-900 dark:text-gray-100">
                    {assetById.get(entry.assetId)?.name || entry.assetId}
                  </span>
                  <span className="text-[11px] text-gray-500 dark:text-gray-400 shrink-0">
                    {formatDate(new Date(entry.occurrenceIso))}
                  </span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-lg border shrink-0 ${STATUS_STYLES[entry.status]}`}>
                    {t(`queue.status.${entry.status}` as TranslationKey)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* RIGHT: media library shelf */}
        <div className="xl:col-span-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 p-6 space-y-4 xl:sticky xl:top-0">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{t('queue.library')}</h2>
            <span className="text-[11px] font-mono text-gray-500 dark:text-gray-400">{n(library.length)}</span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setLibraryDragOver(true);
            }}
            onDragLeave={() => setLibraryDragOver(false)}
            onDrop={(e) => void handleDropOnLibrary(e)}
            onClick={() => fileInputRef.current?.click()}
            className={`flex flex-col items-center justify-center gap-1.5 px-4 py-6 rounded-2xl border-2 border-dashed cursor-pointer text-center transition ${
              libraryDragOver
                ? 'border-[#0066ff] bg-[#0066ff]/10'
                : 'border-gray-200 dark:border-gray-700/50 hover:border-[#0066ff]/60'
            }`}
          >
            <UploadCloud className="w-6 h-6 text-[#0066ff]" />
            <span className="text-xs text-gray-600 dark:text-gray-400">{t('queue.dropFiles')}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,.mkv,.mov,.mp4,.webm,.avi"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void ingestAndMaybePlace(e.target.files);
                }
                e.target.value = '';
              }}
            />
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute start-3 top-3 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('queue.search')}
              className={`${inputCls} w-full ps-8`}
            />
          </div>

          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pe-1">
            {filteredLibrary.length === 0 && (
              <div className="py-4 text-center text-xs text-gray-500 dark:text-gray-400">
                {t('queue.libraryEmpty')}
              </div>
            )}
            {filteredLibrary.map((asset) => {
              const status = assetStatusLabel(asset);
              return (
                <div
                  key={asset.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(ASSET_MIME, asset.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  className="p-3 rounded-xl bg-gray-50/70 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-700/50 hover:border-[#0066ff]/50 cursor-grab space-y-2 transition"
                >
                  <div className="flex items-start gap-2.5">
                    <FileVideo className="w-4 h-4 text-[#0066ff] mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-gray-900 dark:text-gray-100 truncate" title={asset.path}>
                        {asset.name}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 font-mono">
                        {n(formatDuration(asset.durationSec))} · {n(asset.width)}×{n(asset.height)} ·{' '}
                        {asset.videoCodec.toUpperCase()}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[10px] px-2 py-0.5 rounded-lg border ${status.cls}`}>
                      {status.text}
                      {asset.timesAired > 0 && !activeAssetIds.has(asset.id)
                        ? ` · ${t('queue.asset.timesAired', { count: asset.timesAired })}`
                        : ''}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => placeAssets([asset.id])}
                        className="px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-[#0066ff] hover:bg-blue-700 text-white flex items-center gap-1 cursor-pointer transition"
                        title={t('queue.addToNext')}
                      >
                        <ListPlus className="w-3 h-3" />
                        <span>{t('queue.addToNext')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeAsset(asset.id)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-rose-500 cursor-pointer"
                        title={t('queue.removeFromLibrary')}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
