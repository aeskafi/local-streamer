import React, { useEffect, useRef, useState } from 'react';
2;
import {
  Activity,
  AlertOctagon,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  Gauge,
  Layers,
  Radio,
  Terminal,
  Trash2,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react';
import { LogEntry, StreamDestination, TelemetrySnapshot } from '../types/ipc';

interface LiveConsoleMonitorProps {
  telemetry: TelemetrySnapshot;
  destinations: StreamDestination[];
  logs: LogEntry[];
  brbSlateTitle?: string;
  brbSlateSubtitle?: string;
  onToggleBrbSlate: (active: boolean) => void;
  onClearLogs: () => void;
}

function formatTotalSeconds(sec: number): string {
  if (!sec || sec <= 0) return '00:00:00';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

function dbToPercent(db: number): number {
  const clamped = Math.max(-60, Math.min(0, db));
  return Math.round(((clamped + 60) / 60) * 100);
}

export const LiveConsoleMonitor: React.FC<LiveConsoleMonitorProps> = ({
  telemetry,
  destinations,
  logs,
  brbSlateTitle = 'BE RIGHT BACK',
  brbSlateSubtitle = 'STREAM INTERMISSION • STAND BY',
  onToggleBrbSlate,
  onClearLogs,
}) => {
  const [autoScroll, setAutoScroll] = useState(true);
  const [isTerminalCollapsed, setIsTerminalCollapsed] = useState(false);
  const [logFilter, setLogFilter] = useState<'all' | 'stderr' | 'warn' | 'cmd'>('all');
  const [copiedLogs, setCopiedLogs] = useState(false);

  const terminalEndRef = useRef<HTMLDivElement | null>(null);

  const isLive = telemetry.state === 'live' || telemetry.state === 'starting';
  const brbActive = Boolean(telemetry.brbActive);

  const filteredLogs = logs.filter((entry) => {
    if (logFilter === 'all') return true;
    if (logFilter === 'warn') return entry.level === 'warn' || entry.level === 'error';
    return entry.level === logFilter;
  });

  useEffect(() => {
    if (autoScroll && !isTerminalCollapsed) {
      terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [filteredLogs.length, autoScroll, isTerminalCollapsed]);

  const handleCopyLogs = () => {
    const text = filteredLogs
      .map((l) => `[${l.timestamp}] [${l.level.toUpperCase()}] ${l.message}`)
      .join('\n');
    navigator.clipboard.writeText(text || 'No terminal logs captured yet.');
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 1800);
  };

  const bitrateGaugePercent = Math.min(100, Math.round((telemetry.bitrateKbps / 8000) * 100));
  const fpsGaugePercent = Math.min(100, Math.round((telemetry.fps / 60) * 100));

  const leftDb = telemetry.audioVu?.leftDb ?? -60;
  const rightDb = telemetry.audioVu?.rightDb ?? -60;
  const leftPct = isLive ? dbToPercent(leftDb) : 0;
  const rightPct = isLive ? dbToPercent(rightDb) : 0;

  const net = telemetry.networkHealth || {
    rttMs: 0,
    packetLossPercent: 0,
    jitterMs: 0,
    stability: 'offline',
  };

  const netBadgeColor =
    !isLive || net.stability === 'offline'
      ? 'bg-slate-800 text-slate-400 border-slate-700'
      : net.stability === 'excellent'
        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
        : net.stability === 'good'
          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
          : 'bg-rose-500/20 text-rose-300 border-rose-500/50';

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      {/* Visual Telemetry HUD Card */}
      <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-3.5 font-mono shrink-0">
        {/* HUD Header + Emergency BRB Slate Panic Button */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Real-Time FFmpeg Telemetry & Studio Monitor
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="text-[11px] text-slate-400 mr-1">
              SOURCE:{' '}
              <span className="text-slate-200 font-semibold">
                {telemetry.currentFileName || 'Standby'}
              </span>
            </div>

            <button
              type="button"
              disabled={!isLive}
              onClick={() => onToggleBrbSlate(!brbActive)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-bold uppercase border transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                brbActive
                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.5)] animate-pulse'
                  : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/40'
              }`}
              title="Emergency Panic Control: Seamlessly swap broadcast to BRB Intermission Slate without dropping RTMP connection"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              <span>{brbActive ? 'Resume Program' : 'BRB Intermission Slate'}</span>
            </button>
          </div>
        </div>

        {/* Top Row: Live Preview Canvas (Left) + 4 Telemetry Cards & VU / Network Health (Right) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 mb-3">
          {/* Live Video Preview Monitor Canvas */}
          <div className="xl:col-span-5 rounded-md bg-slate-950 border border-slate-800 overflow-hidden relative flex flex-col justify-between min-h-[168px]">
            {brbActive ? (
              <div className="flex-1 flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-amber-950/60 via-slate-950 to-rose-950/50">
                <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold uppercase mb-2">
                  INTERMISSION SLATE ON AIR
                </span>
                <div className="text-sm font-bold text-amber-300 tracking-wider">
                  {brbSlateTitle}
                </div>
                <div className="text-[10px] text-slate-400 mt-1">{brbSlateSubtitle}</div>
              </div>
            ) : telemetry.previewFrameBase64 && isLive ? (
              <img
                src={telemetry.previewFrameBase64}
                alt="Live FFmpeg Frame Preview"
                className="w-full h-[142px] object-cover bg-black"
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-4 text-center bg-[radial-gradient(circle_at_center,#111827_0%,#05070b_100%)]">
                <Eye className="w-6 h-6 text-slate-600 mb-1.5" />
                <span className="text-[11px] text-slate-400 font-semibold">
                  {isLive ? 'Capturing Live Frame...' : 'Live Output Preview Canvas'}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5">
                  Extracts low-overhead keyframes every 3s while live
                </span>
              </div>
            )}

            {/* Top Overlay Pill */}
            <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase flex items-center gap-1.5 ${
                  brbActive
                    ? 'bg-amber-500 text-slate-950'
                    : isLive
                      ? 'bg-rose-600/90 text-white'
                      : 'bg-slate-900/90 text-slate-400 border border-slate-700'
                }`}
              >
                <Radio className="w-3 h-3" />
                {brbActive ? 'SLATE' : isLive ? 'ON AIR' : 'STANDBY'}
              </span>

              <span className="px-2 py-0.5 rounded bg-black/75 border border-slate-800 text-[10px] text-emerald-300">
                {telemetry.outTimeFormatted}
              </span>
            </div>

            {/* Bottom Audio VU Stereo Meter Strip inside Preview Monitor */}
            <div className="px-2.5 py-1.5 bg-[#07090e] border-t border-slate-800/90 space-y-1">
              <div className="flex items-center justify-between text-[9px] text-slate-400">
                <span className="flex items-center gap-1">
                  <Volume2 className="w-3 h-3 text-emerald-400" />
                  <span>STEREO VU METER</span>
                </span>
                <span>
                  L: <strong className="text-emerald-300">{leftDb.toFixed(1)} dB</strong> • R:{' '}
                  <strong className="text-emerald-300">{rightDb.toFixed(1)} dB</strong>
                </span>
              </div>
              {/* Left Channel Bar */}
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] text-slate-500 w-3">L</span>
                <div className="flex-1 h-1.5 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 transition-all duration-200"
                    style={{ width: `${leftPct}%` }}
                  />
                </div>
              </div>
              {/* Right Channel Bar */}
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] text-slate-500 w-3">R</span>
                <div className="flex-1 h-1.5 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 transition-all duration-200"
                    style={{ width: `${rightPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right 7 Cols: 4 Telemetry Cards + Network Health Strip */}
          <div className="xl:col-span-7 flex flex-col justify-between gap-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {/* Bitrate Meter */}
              <div className="p-2.5 rounded-md bg-slate-900/90 border border-slate-800">
                <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                  <span>BITRATE</span>
                  <Zap className="w-3.5 h-3.5 text-emerald-400" />
                </div>
                <div className="text-base font-bold text-emerald-300">
                  {telemetry.bitrateKbps.toFixed(0)}{' '}
                  <span className="text-[10px] font-normal text-slate-400">kbps</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${bitrateGaugePercent}%` }}
                  />
                </div>
              </div>

              {/* FPS Meter */}
              <div className="p-2.5 rounded-md bg-slate-900/90 border border-slate-800">
                <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                  <span>STREAM FPS</span>
                  <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                </div>
                <div className="text-base font-bold text-cyan-300">
                  {telemetry.fps.toFixed(1)}{' '}
                  <span className="text-[10px] font-normal text-slate-400">fps</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-300"
                    style={{ width: `${fpsGaugePercent}%` }}
                  />
                </div>
              </div>

              {/* Speed Factor */}
              <div className="p-2.5 rounded-md bg-slate-900/90 border border-slate-800">
                <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                  <span>SPEED</span>
                  <Activity className="w-3.5 h-3.5 text-purple-400" />
                </div>
                <div className="text-base font-bold text-purple-300">
                  {telemetry.speed.toFixed(2)}x
                </div>
                <div className="mt-1 text-[10px] text-slate-400">
                  FRAME: <span className="text-slate-200">{telemetry.frame}</span>
                </div>
              </div>

              {/* Dropped Frames */}
              <div className="p-2.5 rounded-md bg-slate-900/90 border border-slate-800">
                <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                  <span>DROPPED</span>
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                </div>
                <div
                  className={`text-base font-bold ${
                    telemetry.droppedFrames > 0 ? 'text-rose-400' : 'text-slate-200'
                  }`}
                >
                  {telemetry.droppedFrames}
                </div>
                <div className="mt-1 text-[10px] text-slate-400">
                  MUX: <span className="text-emerald-400">FLV/TEE</span>
                </div>
              </div>
            </div>

            {/* Network Health Indicator Strip */}
            <div className="p-2.5 rounded-md bg-slate-950/90 border border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Wifi className="w-3.5 h-3.5 text-cyan-400" />
                <span className="text-[11px] text-slate-400 uppercase font-semibold">
                  Network Telemetry:
                </span>
                <span className={`text-[10px] px-2 py-0.5 rounded border uppercase font-bold ${netBadgeColor}`}>
                  {isLive ? net.stability : 'STANDBY'}
                </span>
              </div>

              <div className="flex items-center gap-4 text-[11px]">
                <span className="text-slate-400">
                  RTT: <strong className="text-slate-200">{isLive ? `${net.rttMs} ms` : '--'}</strong>
                </span>
                <span className="text-slate-400">
                  JITTER:{' '}
                  <strong className="text-slate-200">{isLive ? `${net.jitterMs} ms` : '--'}</strong>
                </span>
                <span className="text-slate-400">
                  PACKET LOSS:{' '}
                  <strong
                    className={
                      net.packetLossPercent > 0 ? 'text-rose-400' : 'text-emerald-300'
                    }
                  >
                    {isLive ? `${net.packetLossPercent.toFixed(1)}%` : '0.0%'}
                  </strong>
                </span>
              </div>
            </div>

            {/* Elapsed / Total Duration Progress Bar */}
            <div className="p-2.5 rounded-md bg-slate-950/90 border border-slate-800/90">
              <div className="flex items-center justify-between text-[11px] mb-1">
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">TIMECODE:</span>
                  <span className="text-emerald-300 font-bold">{telemetry.outTimeFormatted}</span>
                  <span className="text-slate-600">/</span>
                  <span className="text-slate-400">
                    {formatTotalSeconds(telemetry.totalDurationSec)}
                  </span>
                </div>
                <span className="text-cyan-300 font-bold">
                  {telemetry.progressPercent.toFixed(1)}%
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
                  style={{ width: `${telemetry.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Per-Destination Live Connection Status Matrix */}
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
            PER-DESTINATION CONNECTION TELEMETRY (GREEN: ACTIVE • AMBER: CONNECTING • RED: DROPPED)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {destinations.map((dest) => {
              const dotColor =
                dest.status === 'active'
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                  : dest.status === 'connecting'
                    ? 'bg-amber-400 animate-pulse'
                    : dest.status === 'dropped'
                      ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]'
                      : 'bg-slate-600';

              return (
                <div
                  key={dest.id}
                  className={`px-2.5 py-1.5 rounded border flex items-center justify-between text-xs ${
                    dest.enabled
                      ? 'bg-slate-900/90 border-slate-800 text-slate-200'
                      : 'bg-slate-950/50 border-slate-900 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                    <span className="truncate font-medium">{dest.name}</span>
                  </div>
                  <span className="text-[10px] uppercase text-slate-400 ml-1">
                    {dest.enabled ? dest.status : 'OFF'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Collapsible Raw Terminal Log View */}
      <section className="bg-[#080a0f] border border-slate-800/90 rounded-lg flex-1 flex flex-col overflow-hidden font-mono min-h-[200px]">
        <div className="px-4 py-2 bg-[#0b0e15] border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
              FFmpeg Process Stdout / Stderr Pipe
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
              {filteredLogs.length} LINES
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[11px]">
            {(['all', 'stderr', 'warn', 'cmd'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLogFilter(lvl)}
                className={`px-2 py-0.5 rounded uppercase border cursor-pointer ${
                  logFilter === lvl
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {lvl}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setAutoScroll((v) => !v)}
              className={`ml-1 px-2 py-0.5 rounded border cursor-pointer ${
                autoScroll
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}
            >
              Auto-Scroll: {autoScroll ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={handleCopyLogs}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              {copiedLogs ? (
                <Check className="w-3 h-3 text-emerald-400" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copiedLogs ? 'Copied' : 'Copy Logs'}</span>
            </button>

            <button
              type="button"
              onClick={onClearLogs}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              title="Clear console buffer"
            >
              <Trash2 className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={() => setIsTerminalCollapsed((v) => !v)}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              title={isTerminalCollapsed ? 'Expand terminal' : 'Collapse terminal'}
            >
              {isTerminalCollapsed ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {!isTerminalCollapsed && (
          <div className="flex-1 p-3 overflow-y-auto space-y-1 text-xs leading-relaxed select-text">
            {filteredLogs.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-500 py-10">
                <Terminal className="w-7 h-7 mb-2 text-slate-600" />
                <p>
                  FFmpeg telemetry console ready. Press "Go Live Now" to initiate stream pipeline.
                </p>
              </div>
            ) : (
              filteredLogs.map((entry) => {
                const colorClass =
                  entry.level === 'error'
                    ? 'text-rose-400'
                    : entry.level === 'warn'
                      ? 'text-amber-300'
                      : entry.level === 'cmd'
                        ? 'text-emerald-300 font-semibold'
                        : entry.level === 'info'
                          ? 'text-cyan-300'
                          : 'text-slate-300';

                return (
                  <div
                    key={entry.id}
                    className="flex items-start gap-2 hover:bg-slate-900/50 px-1 rounded"
                  >
                    <span className="text-slate-500 shrink-0">[{entry.timestamp}]</span>
                    <span className="text-[10px] uppercase px-1 rounded bg-slate-900 text-slate-400 shrink-0 mt-0.5">
                      {entry.level}
                    </span>
                    <span className={`break-all ${colorClass}`}>{entry.message}</span>
                  </div>
                );
              })
            )}
            <div ref={terminalEndRef} />
          </div>
        )}
      </section>
    </div>
  );
};
