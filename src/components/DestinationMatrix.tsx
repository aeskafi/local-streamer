import React, { useState } from 'react';
import {
  CalendarClock,
  Check,
  Copy,
  Eye,
  EyeOff,
  Plus,
  Radio,
  TerminalSquare,
  Trash2,
} from 'lucide-react';
import { ScheduleConfig, StreamDestination } from '../types/ipc';

interface DestinationMatrixProps {
  destinations: StreamDestination[];
  commandPreview: string;
  schedule: ScheduleConfig;
  onUpdateDestination: (id: string, patch: Partial<StreamDestination>) => void;
  onAddCustom: () => void;
  onRemoveCustom: (id: string) => void;
  onConfigureSchedule: (schedule: ScheduleConfig) => void;
}

function formatCountdown(seconds: number | null): string {
  if (seconds === null || seconds < 0) return '00:00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export const DestinationMatrix: React.FC<DestinationMatrixProps> = ({
  destinations,
  commandPreview,
  schedule,
  onUpdateDestination,
  onAddCustom,
  onRemoveCustom,
  onConfigureSchedule,
}) => {
  const [visibleKeys, setVisibleKeys] = useState<Record<string, boolean>>({});
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Default datetime-local input to 10 minutes in the future if not set
  const [dateTimeInput, setDateTimeInput] = useState<string>(() => {
    if (schedule.targetIsoTime) {
      return schedule.targetIsoTime.slice(0, 16);
    }
    const future = new Date(Date.now() + 10 * 60 * 1000);
    const tzOffset = future.getTimezoneOffset() * 60000;
    return new Date(future.getTime() - tzOffset).toISOString().slice(0, 16);
  });

  const toggleKeyVisibility = (id: string) => {
    setVisibleKeys((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyCommand = () => {
    navigator.clipboard.writeText(commandPreview);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  const handleToggleSchedule = () => {
    if (schedule.enabled) {
      onConfigureSchedule({
        enabled: false,
        targetIsoTime: schedule.targetIsoTime,
        remainingSec: null,
        triggered: false,
      });
    } else {
      const parsed = new Date(dateTimeInput);
      if (Number.isNaN(parsed.getTime())) return;
      onConfigureSchedule({
        enabled: true,
        targetIsoTime: parsed.toISOString(),
        remainingSec: Math.max(0, Math.ceil((parsed.getTime() - Date.now()) / 1000)),
        triggered: false,
      });
    }
  };

  return (
    <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between bg-[#0b0e15]">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-cyan-400" />
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-200">
            Multi-Platform RTMP Destinations & Scheduler
          </h2>
        </div>

        <button
          type="button"
          onClick={onAddCustom}
          className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-mono text-xs transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-cyan-400" />
          <span>Custom RTMP</span>
        </button>
      </div>

      {/* Destination Cards */}
      <div className="p-3 space-y-2.5 max-h-64 overflow-y-auto">
        {destinations.map((dest) => {
          const isKeyShown = Boolean(visibleKeys[dest.id]);
          const statusDotClass =
            dest.status === 'active'
              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
              : dest.status === 'connecting'
                ? 'bg-amber-400 animate-pulse'
                : dest.status === 'dropped'
                  ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]'
                  : 'bg-slate-600';

          return (
            <div
              key={dest.id}
              className={`p-2.5 rounded-md border font-mono transition ${
                dest.enabled
                  ? 'bg-slate-900/90 border-slate-700/90'
                  : 'bg-slate-950/50 border-slate-800/60 opacity-65'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={dest.enabled}
                    onChange={(e) => onUpdateDestination(dest.id, { enabled: e.target.checked })}
                    className="w-3.5 h-3.5 accent-emerald-500 rounded cursor-pointer"
                  />
                  <span
                    className={`w-2 h-2 rounded-full ${statusDotClass}`}
                    title={`Connection Status: ${dest.status.toUpperCase()}`}
                  />
                  {dest.platform === 'custom' ? (
                    <input
                      type="text"
                      value={dest.name}
                      onChange={(e) => onUpdateDestination(dest.id, { name: e.target.value })}
                      className="bg-slate-950 border border-slate-800 rounded px-1.5 py-0.5 text-xs font-semibold text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  ) : (
                    <span className="text-xs font-bold text-slate-100">{dest.name}</span>
                  )}
                  <span className="text-[10px] uppercase px-1.5 py-0.2 rounded bg-slate-800 text-slate-400">
                    {dest.platform}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] uppercase font-semibold ${
                      dest.status === 'active'
                        ? 'text-emerald-400'
                        : dest.status === 'connecting'
                          ? 'text-amber-400'
                          : dest.status === 'dropped'
                            ? 'text-rose-400'
                            : 'text-slate-500'
                    }`}
                  >
                    {dest.status}
                  </span>
                  {dest.platform === 'custom' && destinations.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveCustom(dest.id)}
                      className="p-1 rounded hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 cursor-pointer"
                      title="Delete custom target"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-6">
                  <label className="block text-[10px] text-slate-400 mb-0.5">INGEST URL</label>
                  <input
                    type="text"
                    value={dest.rtmpUrl}
                    onChange={(e) => onUpdateDestination(dest.id, { rtmpUrl: e.target.value })}
                    placeholder="rtmp://..."
                    className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/60"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="block text-[10px] text-slate-400 mb-0.5">STREAM KEY</label>
                  <div className="relative flex items-center">
                    <input
                      type={isKeyShown ? 'text' : 'password'}
                      value={dest.streamKey}
                      onChange={(e) => onUpdateDestination(dest.id, { streamKey: e.target.value })}
                      placeholder="Enter live stream key..."
                      className="w-full bg-slate-950 border border-slate-800 rounded pl-2 pr-7 py-1 text-xs text-emerald-300 focus:outline-none focus:border-emerald-500/60"
                    />
                    <button
                      type="button"
                      onClick={() => toggleKeyVisibility(dest.id)}
                      className="absolute right-1.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                      title={isKeyShown ? 'Hide stream key' : 'Reveal stream key'}
                    >
                      {isKeyShown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              {dest.platform === 'youtube' && dest.enabled && (
                <p className="mt-1.5 text-[10px] text-slate-400">
                  Tip: Toggle ON <strong className="text-emerald-300">"Enable Auto-stop"</strong> in YouTube Studio → Stream Settings so YouTube automatically ends the broadcast when LocalStreamer disconnects at EOF.
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Resilient Multi-Stream Command Preview (-f tee) */}
      <div className="px-3 py-2.5 bg-[#090c12] border-t border-slate-800/80 font-mono">
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <TerminalSquare className="w-3.5 h-3.5 text-emerald-400" />
            <span>RESILIENT TEE-MUXER PIPELINE (`onfail=ignore`)</span>
          </div>
          <button
            type="button"
            onClick={handleCopyCommand}
            className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            {copiedCmd ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copiedCmd ? 'Copied' : 'Copy CLI'}</span>
          </button>
        </div>
        <div className="p-2 rounded bg-slate-950 border border-slate-800/90 text-[11px] text-emerald-300/90 overflow-x-auto whitespace-nowrap">
          {commandPreview}
        </div>
      </div>

      {/* Local Broadcast Scheduler */}
      <div className="px-3 py-2.5 bg-slate-900/60 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
        <div className="flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-indigo-400" />
          <span className="text-[11px] font-semibold text-slate-300">AUTO-SCHEDULER:</span>
          <input
            type="datetime-local"
            value={dateTimeInput}
            disabled={schedule.enabled}
            onChange={(e) => setDateTimeInput(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-200 disabled:opacity-50"
          />
        </div>

        <div className="flex items-center gap-2">
          {schedule.enabled && (
            <span className="px-2 py-1 rounded bg-indigo-950/80 border border-indigo-500/40 text-indigo-300 text-xs font-bold">
              {formatCountdown(schedule.remainingSec)}
            </span>
          )}
          <button
            type="button"
            onClick={handleToggleSchedule}
            className={`px-3 py-1 rounded font-semibold text-xs border transition cursor-pointer ${
              schedule.enabled
                ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 hover:bg-rose-500/30'
                : 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300 hover:bg-indigo-500/30'
            }`}
          >
            {schedule.enabled ? 'Disarm Timer' : 'Arm Schedule'}
          </button>
        </div>
      </div>
    </section>
  );
};
