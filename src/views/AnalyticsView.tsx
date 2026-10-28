import React from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  HardDrive,
  Trash2,
  Zap,
} from 'lucide-react';
import { BroadcastSessionRecord, TelemetrySnapshot } from '../types/ipc';

interface AnalyticsViewProps {
  sessionHistory: BroadcastSessionRecord[];
  telemetry: TelemetrySnapshot;
  onClearHistory: () => void;
}

function formatDurationHuman(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.floor(totalSec % 60);
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatBytesHuman(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  sessionHistory,
  telemetry,
  onClearHistory,
}) => {
  const totalSessions = sessionHistory.length;
  const totalSeconds = sessionHistory.reduce((acc, s) => acc + (s.durationSec || 0), 0);
  const totalBytes = sessionHistory.reduce((acc, s) => acc + (s.totalBytesTransferred || 0), 0);
  const successfulSessions = sessionHistory.filter(
    (s) => s.status === 'completed' || s.status === 'stopped'
  ).length;
  const successRate =
    totalSessions > 0 ? Math.round((successfulSessions / totalSessions) * 1000) / 10 : 100;
  const avgBitrate =
    totalSessions > 0
      ? Math.round(
          sessionHistory.reduce((acc, s) => acc + (s.avgBitrateKbps || 0), 0) / totalSessions
        )
      : 4500;

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(sessionHistory, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `localstreamer-analytics-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4 font-mono">
      {/* Header */}
      <div className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-purple-400" />
            <h1 className="text-sm font-bold uppercase tracking-wider text-slate-100">
              Broadcast Analytics, Bandwidth Charts & Session History
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Historical telemetry recorded from your local FFmpeg multi-stream sessions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Export JSON Report</span>
          </button>

          {sessionHistory.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 hover:bg-rose-950/70 border border-slate-800 text-xs text-slate-400 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Top KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-lg bg-[#0d1119] border border-slate-800/90">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>TOTAL STREAMED TIME</span>
            <Clock className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-emerald-300">
            {formatDurationHuman(totalSeconds)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Across {totalSessions} recorded sessions
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#0d1119] border border-slate-800/90">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>SUCCESS RATE</span>
            <CheckCircle2 className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-xl font-bold text-cyan-300">{successRate}%</div>
          <div className="text-[11px] text-slate-500 mt-1">
            {successfulSessions} of {totalSessions} completed cleanly
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#0d1119] border border-slate-800/90">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>TOTAL EGRESS BANDWIDTH</span>
            <HardDrive className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-xl font-bold text-purple-300">
            {formatBytesHuman(totalBytes)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Direct local RTMP/RTMPS output
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#0d1119] border border-slate-800/90">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>AVERAGE STREAM BITRATE</span>
            <Zap className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl font-bold text-amber-300">{avgBitrate} kbps</div>
          <div className="text-[11px] text-slate-500 mt-1">
            Live state: {telemetry.state.toUpperCase()}
          </div>
        </div>
      </div>

      {/* Visual Bandwidth & Bitrate Distribution Chart */}
      <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Session Throughput & Bandwidth Distribution
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            Showing up to 12 most recent broadcast sessions
          </span>
        </div>

        {sessionHistory.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No session history recorded yet. Complete a live broadcast to populate charts.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
            {sessionHistory.slice(0, 12).map((sess) => {
              const brPct = Math.min(100, Math.round((sess.avgBitrateKbps / 8000) * 100));
              return (
                <div
                  key={sess.id}
                  className="p-3 rounded bg-slate-950 border border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200 truncate max-w-[200px]">
                      {sess.streamTitle}
                    </span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded uppercase ${
                        sess.status === 'error'
                          ? 'bg-rose-950/70 text-rose-300 border border-rose-500/40'
                          : 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/40'
                      }`}
                    >
                      {sess.status}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{formatDurationHuman(sess.durationSec)}</span>
                    <span>{formatBytesHuman(sess.totalBytesTransferred)}</span>
                    <span className="text-emerald-300 font-semibold">
                      {sess.avgBitrateKbps.toFixed(0)} kbps
                    </span>
                  </div>

                  <div className="h-1.5 w-full bg-slate-900 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400"
                      style={{ width: `${brPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Detailed Session Log Table */}
      <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Session Audit Log ({sessionHistory.length} Records)
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-950/90 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                <th className="py-2.5 px-4">Date / Time</th>
                <th className="py-2.5 px-4">Broadcast Title & Media</th>
                <th className="py-2.5 px-4">Platforms</th>
                <th className="py-2.5 px-4">Duration</th>
                <th className="py-2.5 px-4">Avg Bitrate / FPS</th>
                <th className="py-2.5 px-4">Dropped</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sessionHistory.map((s) => (
                <tr key={s.id} className="hover:bg-slate-900/40">
                  <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap">
                    {new Date(s.startedAtIso).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-200">{s.streamTitle}</div>
                    <div className="text-[10px] text-slate-500 truncate max-w-xs">
                      {s.filesStreamed.join(', ')}
                    </div>
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="flex flex-wrap gap-1">
                      {s.platforms.map((p, i) => (
                        <span
                          key={i}
                          className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] uppercase text-cyan-300"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-slate-200 whitespace-nowrap">
                    {formatDurationHuman(s.durationSec)}
                  </td>
                  <td className="py-2.5 px-4 text-emerald-300 whitespace-nowrap">
                    {s.avgBitrateKbps.toFixed(0)} kbps @ {s.avgFps} fps
                  </td>
                  <td className="py-2.5 px-4">
                    <span className={s.droppedFrames > 0 ? 'text-rose-400' : 'text-slate-400'}>
                      {s.droppedFrames}
                    </span>
                  </td>
                  <td className="py-2.5 px-4">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] uppercase font-semibold ${
                        s.status === 'error'
                          ? 'bg-rose-950/70 text-rose-300'
                          : 'bg-emerald-950/70 text-emerald-300'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
