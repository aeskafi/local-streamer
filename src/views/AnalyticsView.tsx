import React, { useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Cpu,
  Download,
  Film,
  Filter,
  Globe,
  HardDrive,
  Trash2,
  X,
} from 'lucide-react';
import { BroadcastSessionRecord, SystemHealthInfo, TelemetrySnapshot } from '../types/ipc';
import { useI18n } from '../i18n';

interface AnalyticsViewProps {
  sessionHistory: BroadcastSessionRecord[];
  telemetry: TelemetrySnapshot;
  health?: SystemHealthInfo;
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

function formatDurationClock(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.floor(totalSec % 60);
  if (hrs > 0) {
    return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
  }
  return [mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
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
  health,
  onClearHistory,
}) => {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'overview' | 'content' | 'realtime'>('overview');
  const [filterText, setFilterText] = useState('');

  const cpuPct = Math.min(100, Math.round(health?.cpuUsagePercent || 0));
  const ramMb = Math.round(health?.memoryUsedMb || 0);
  const droppedFrames = telemetry.droppedFrames || 0;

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

  const filteredSessions = sessionHistory.filter(
    (s) =>
      !filterText.trim() ||
      s.streamTitle.toLowerCase().includes(filterText.toLowerCase()) ||
      s.filesStreamed.join(' ').toLowerCase().includes(filterText.toLowerCase())
  );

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
    <div className="h-full overflow-y-auto px-[32px] py-[24px] space-y-6 yt-canvas">
      {/* =====================================================================
          TOP VIEW HEADER: Page Title (20px/24px/600) + Contextual Sub-Tabs (48px height, 2px active bar)
          ===================================================================== */}
      <div className="border-b border-[var(--yt-border)]">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3">
          <div>
            <h1 className="yt-title-page">{t('analytics.title')}</h1>
            <p className="yt-text-secondary mt-0.5">{t('analytics.subtitle')}</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="yt-btn-secondary !text-[13px]"
            >
              <Download className="w-4 h-4 text-[#0066ff]" />
              <span>{t('analytics.exportJson')}</span>
            </button>

            {sessionHistory.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="yt-btn-secondary !text-[13px] hover:!text-[#CC0000]"
              >
                <Trash2 className="w-4 h-4" />
                <span>{t('analytics.clearHistory')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Contextual Horizontal Sub-Tabs (height: 48px, padding: 0 16px, 2px underline indicator) */}
        <div className="flex items-center gap-1 -mb-px">
          {(
            [
              { id: 'overview', label: t('analytics.tab.overview') },
              { id: 'content', label: t('analytics.tab.content') },
              { id: 'realtime', label: t('analytics.tab.realtime') },
            ] as const
          ).map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`h-[48px] px-[16px] text-[14px] leading-[20px] font-medium border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#0066ff] text-[#0066ff]'
                    : 'border-transparent text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)]'
                }`}
                style={{ height: 48 }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* =====================================================================
          KPI SUMMARY GRID: grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)), gap: 16px
          Card Container: Surface #212121, 1px solid rgba(255,255,255,0.1), radius 8px, padding 24px
          Metric Block: 12px muted label, 28px bold stat, #2BA640 green trend badge
          ===================================================================== */}
      <div
        className="grid gap-[16px]"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}
      >
        {/* KPI 1 */}
        <div className="yt-card">
          <div className="yt-text-secondary uppercase tracking-wider">{t('analytics.kpi.watchTime')}</div>
          <div className="yt-kpi-value mt-2">{formatDurationHuman(totalSeconds)}</div>
          <div className="mt-2 flex items-center gap-1.5 text-[12px] text-[#2BA640] font-medium">
            <ArrowUpRight className="w-4 h-4" />
            <span>+100% across {totalSessions} broadcasts</span>
          </div>
        </div>

        {/* KPI 2 */}
        <div className="yt-card">
          <div className="yt-text-secondary uppercase tracking-wider">{t('analytics.kpi.successRate')}</div>
          <div className="yt-kpi-value mt-2">{successRate}%</div>
          <div className="mt-2 flex items-center gap-1.5 text-[12px] text-[#2BA640] font-medium">
            <ArrowUpRight className="w-4 h-4" />
            <span>
              {successfulSessions} of {totalSessions} completed cleanly
            </span>
          </div>
        </div>

        {/* KPI 3 */}
        <div className="yt-card">
          <div className="yt-text-secondary uppercase tracking-wider">{t('analytics.kpi.bandwidth')}</div>
          <div className="yt-kpi-value mt-2">{formatBytesHuman(totalBytes)}</div>
          <div className="mt-2 flex items-center gap-1.5 text-[12px] text-[#2BA640] font-medium">
            <ArrowUpRight className="w-4 h-4" />
            <span>Direct local RTMP/RTMPS muxer</span>
          </div>
        </div>

        {/* KPI 4 */}
        <div className="yt-card">
          <div className="yt-text-secondary uppercase tracking-wider">{t('analytics.kpi.avgBitrate')}</div>
          <div className="yt-kpi-value mt-2">{avgBitrate} kbps</div>
          <div className="mt-2 flex items-center gap-1.5 text-[12px] text-[var(--yt-text-secondary)]">
            <span>Engine state: {telemetry.state.toUpperCase()}</span>
          </div>
        </div>
      </div>

      {/* =====================================================================
          STREAM HEALTH & LOCAL HARDWARE TELEMETRY GAUGES (CPU / RAM / DROPPED FRAMES)
          ===================================================================== */}
      <section className="yt-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#3EA6FF]" />
            <h2 className="yt-title-section">Local Hardware &amp; Encoder Resource Health</h2>
          </div>
          {health && (
            <span className="text-[11px] font-mono text-[var(--yt-text-secondary)]">
              Host: {health.platform} ({health.arch}) • FFmpeg {health.ffmpegVersion || 'bundled'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* CPU Gauge */}
          <div className="p-4 rounded-[8px] bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--yt-text-secondary)] flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#3EA6FF]" />
                <span>{t('analytics.cpuUsage')}</span>
              </span>
              <span className="font-mono font-semibold text-[var(--yt-text-primary)]">{cpuPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--yt-bg-surface)] overflow-hidden">
              <div
                className={`h-full transition-all ${
                  cpuPct > 85 ? 'bg-[#CC0000]' : cpuPct > 65 ? 'bg-amber-400' : 'bg-[#2BA640]'
                }`}
                style={{ width: `${Math.max(4, cpuPct)}%` }}
              />
            </div>
          </div>

          {/* RAM Gauge */}
          <div className="p-4 rounded-[8px] bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--yt-text-secondary)] flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-[#2BA640]" />
                <span>{t('analytics.ramUsage')}</span>
              </span>
              <span className="font-mono font-semibold text-[var(--yt-text-primary)]">
                {ramMb} MB
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--yt-bg-surface)] overflow-hidden">
              <div
                className="h-full bg-[#3EA6FF] transition-all"
                style={{ width: `${Math.min(100, Math.max(6, Math.round((ramMb / 2048) * 100)))}%` }}
              />
            </div>
          </div>

          {/* Dropped Frames / Stability */}
          <div className="p-4 rounded-[8px] bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--yt-text-secondary)] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t('analytics.droppedFrames')}</span>
              </span>
              <span
                className={`font-mono font-semibold ${
                  droppedFrames > 0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {droppedFrames} frames ({telemetry.fps.toFixed(0)} FPS)
              </span>
            </div>
            <div className="text-[11px] text-[var(--yt-text-secondary)] font-mono">
              Speed: {telemetry.speed || '1.0x'} • Live Bitrate: {telemetry.bitrateKbps.toFixed(0)} kbps
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          THROUGHPUT DISTRIBUTION CARD (24px padding, 8px radius)
          ===================================================================== */}
      {subTab !== 'content' && (
        <section className="yt-card space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="yt-title-section">Session throughput &amp; bitrate stability</h2>
              <p className="yt-text-secondary mt-0.5">
                Showing up to 12 most recent multi-target broadcast sessions
              </p>
            </div>
            <Activity className="w-5 h-5 text-[#2BA640]" />
          </div>

          {sessionHistory.length === 0 ? (
            <div className="py-8 text-center yt-text-secondary">
              No broadcast sessions recorded yet. Start a stream to populate analytics.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sessionHistory.slice(0, 12).map((sess) => {
                const brPct = Math.min(100, Math.round((sess.avgBitrateKbps / 8000) * 100));
                return (
                  <div
                    key={sess.id}
                    className="p-4 rounded-[8px] bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[var(--yt-text-primary)] truncate">
                        {sess.streamTitle}
                      </span>
                      <span
                        className={`yt-badge px-2 py-0.5 rounded uppercase ${
                          sess.status === 'error'
                            ? 'bg-[#CC0000]/15 text-[#CC0000]'
                            : 'bg-[#2BA640]/15 text-[#2BA640]'
                        }`}
                      >
                        {sess.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[12px] text-[var(--yt-text-secondary)] font-mono">
                      <span>{formatDurationHuman(sess.durationSec)}</span>
                      <span>{formatBytesHuman(sess.totalBytesTransferred)}</span>
                      <span className="text-[#2BA640] font-semibold">
                        {sess.avgBitrateKbps.toFixed(0)} kbps
                      </span>
                    </div>

                    <div className="h-1.5 w-full bg-[var(--yt-bg-surface)] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#3EA6FF]"
                        style={{ width: `${brPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* =====================================================================
          STUDIO DATA TABLE: SESSION AUDIT LOG (48px Filter Bar + 48px Header + 72px Rows)
          ===================================================================== */}
      <section className="yt-card-Flush overflow-hidden">
        {/* Sticky Filter Bar (height: 48px) */}
        <div
          className="h-[48px] px-6 border-b border-[var(--yt-border)] flex items-center gap-3"
          style={{ height: 48 }}
        >
          <Filter className="w-4 h-4 text-[var(--yt-text-secondary)] shrink-0" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter broadcast sessions by title or filename"
            className="bg-transparent border-none outline-none text-[13px] text-[var(--yt-text-primary)] placeholder:text-[var(--yt-text-secondary)] w-72"
          />
          <span className="rounded-[16px] px-[12px] py-[4px] text-[12px] font-medium bg-[var(--yt-active-item)] text-[var(--yt-text-primary)]">
            Records: {filteredSessions.length}
          </span>
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              className="rounded-[16px] px-[12px] py-[4px] text-[12px] bg-[var(--yt-active-item)] text-[var(--yt-text-primary)] flex items-center gap-1 cursor-pointer"
            >
              <span>Clear</span>
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Table Header (height: 48px, 12px medium weight) */}
        <div
          className="h-[48px] px-6 border-b border-[var(--yt-border)] grid grid-cols-12 items-center text-[12px] font-medium text-[var(--yt-text-secondary)] min-w-[780px]"
          style={{ height: 48 }}
        >
          <div className="col-span-5">Broadcast session</div>
          <div className="col-span-2">Date</div>
          <div className="col-span-2">Platforms</div>
          <div className="col-span-2">Avg bitrate &amp; FPS</div>
          <div className="col-span-1 text-right">Status</div>
        </div>

        {/* 72px Rows */}
        <div className="divide-y divide-[var(--yt-border)] min-w-[780px]">
          {filteredSessions.length === 0 ? (
            <div className="py-10 text-center yt-text-secondary">
              No broadcast sessions match the current filter.
            </div>
          ) : (
            filteredSessions.map((s) => (
              <div
                key={s.id}
                className="min-h-[72px] px-6 py-2.5 grid grid-cols-12 items-center yt-row-hover transition-colors"
                style={{ minHeight: 72 }}
              >
                {/* 100x56px Thumbnail + Title + Files */}
                <div className="col-span-5 flex items-center gap-4 min-w-0 pr-4">
                  <div
                    className="w-[100px] h-[56px] rounded-[4px] bg-[#161616] border border-[var(--yt-border)] relative overflow-hidden shrink-0 flex items-center justify-center"
                    style={{ width: 100, height: 56 }}
                  >
                    <Film className="w-5 h-5 text-[var(--yt-text-secondary)]" />
                    <span
                      className="absolute bottom-1 right-1 px-1 py-0.2 rounded-[2px] text-white font-mono text-[10px] leading-[13px]"
                      style={{ backgroundColor: 'rgba(0, 0, 0, 0.8)' }}
                    >
                      {formatDurationClock(s.durationSec)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] leading-[18px] font-semibold text-[var(--yt-text-primary)] line-clamp-2">
                      {s.streamTitle}
                    </div>
                    <div className="text-[12px] leading-[16px] text-[var(--yt-text-secondary)] truncate mt-0.5">
                      {s.filesStreamed.join(', ')}
                    </div>
                  </div>
                </div>

                <div className="col-span-2 text-[13px] text-[var(--yt-text-secondary)]">
                  {new Date(s.startedAtIso).toLocaleDateString()}
                  <div className="text-[12px]">
                    {new Date(s.startedAtIso).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>

                <div className="col-span-2 flex flex-wrap gap-1.5">
                  {s.platforms.map((p, i) => (
                    <span
                      key={i}
                      className="yt-badge px-2 py-0.5 rounded bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] uppercase text-[#3EA6FF] flex items-center gap-1"
                    >
                      <Globe className="w-3 h-3 text-[#2BA640]" />
                      <span>{p}</span>
                    </span>
                  ))}
                </div>

                <div className="col-span-2 font-mono">
                  <div className="text-[13px] text-[var(--yt-text-primary)]">
                    {s.avgBitrateKbps.toFixed(0)} kbps
                  </div>
                  <div className="text-[12px] text-[var(--yt-text-secondary)]">
                    {s.avgFps} fps • {s.droppedFrames} dropped
                  </div>
                </div>

                <div className="col-span-1 text-right">
                  <span
                    className={`yt-badge px-2.5 py-1 rounded-full uppercase ${
                      s.status === 'error'
                        ? 'bg-[#CC0000]/15 text-[#CC0000]'
                        : 'bg-[#2BA640]/15 text-[#2BA640]'
                    }`}
                  >
                    {s.status}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
