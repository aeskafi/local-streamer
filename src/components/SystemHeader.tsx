import React from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Cpu,
  HardDrive,
  Moon,
  Radio,
  ShieldAlert,
  Sun,
  Terminal,
} from 'lucide-react';
import { ScheduleConfig, StreamDestination, SystemHealthInfo, TelemetrySnapshot } from '../types/ipc';
import type { UiTheme } from '../hooks/useStreamerTelemetry';

interface SystemHeaderProps {
  theme: UiTheme;
  onToggleTheme: () => void;
  health: SystemHealthInfo;
  destinations: StreamDestination[];
  telemetry: TelemetrySnapshot;
  schedule: ScheduleConfig;
}

function formatSecondsCountdown(totalSeconds: number | null): string {
  if (totalSeconds === null || totalSeconds < 0) return '00:00:00';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export const SystemHeader: React.FC<SystemHeaderProps> = ({
  theme,
  onToggleTheme,
  health,
  destinations,
  telemetry,
  schedule,
}) => {
  const enabledTargetsCount = destinations.filter((d) => d.enabled && d.rtmpUrl.trim()).length;
  const activeTargetsCount = Object.values(telemetry.destinations).filter((s) => s === 'active').length;
  const isLive = telemetry.state === 'live' || telemetry.state === 'starting';

  return (
    <header className="h-14 border-b border-slate-800/90 bg-[#0b0e14] px-4 flex items-center justify-between select-none shrink-0 transition-colors">
      {/* Left: Brand & Pipeline State */}
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-md bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
          <Terminal className="w-4 h-4" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold tracking-tight text-sm text-slate-100">
              LOCAL<span className="text-emerald-400">STREAMER</span>
            </span>
            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700/60">
              v1.0 • ZERO-UPLOAD RTMP ENGINE
            </span>
          </div>
          <p className="text-[11px] text-slate-400 font-mono">
            Direct Local FFmpeg Tee-Muxer Broadcast Pipeline
          </p>
        </div>

        {/* Live Broadcast Pill */}
        <div
          className={`ml-3 px-2.5 py-1 rounded-full border text-xs font-mono font-semibold flex items-center gap-2 ${
            telemetry.state === 'live'
              ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
              : telemetry.state === 'starting' || telemetry.state === 'stopping'
                ? 'bg-amber-950/60 border-amber-500/50 text-amber-300'
                : telemetry.state === 'error'
                  ? 'bg-rose-950/60 border-rose-500/50 text-rose-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              telemetry.state === 'live'
                ? 'bg-emerald-400 animate-pulse'
                : telemetry.state === 'starting' || telemetry.state === 'stopping'
                  ? 'bg-amber-400 animate-ping'
                  : telemetry.state === 'error'
                    ? 'bg-rose-500'
                    : 'bg-slate-600'
            }`}
          />
          {telemetry.state.toUpperCase()}
        </div>
      </div>

      {/* Right: System Telemetry Indicators & Theme Switcher */}
      <div className="flex items-center gap-2 font-mono text-xs">
        {/* Scheduled Countdown Badge if armed */}
        {schedule.enabled && schedule.remainingSec !== null && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-indigo-950/60 border border-indigo-500/40 text-indigo-300">
            <Clock className="w-3.5 h-3.5 text-indigo-400 animate-spin" style={{ animationDuration: '6s' }} />
            <span>T-MINUS {formatSecondsCountdown(schedule.remainingSec)}</span>
          </div>
        )}

        {/* FFmpeg Binary Status */}
        <div
          title={
            health.ffmpegAvailable
              ? `${health.ffmpegVersion}\nBinary: ${health.ffmpegPath}\nFFprobe: ${health.ffprobePath || 'N/A'}`
              : 'FFmpeg not detected in PATH or bundled assets'
          }
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded border ${
            health.ffmpegAvailable
              ? 'bg-slate-900/90 border-slate-800 text-slate-200'
              : 'bg-rose-950/60 border-rose-500/50 text-rose-300'
          }`}
        >
          {health.ffmpegAvailable ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
          )}
          <span className="text-slate-400">FFMPEG:</span>
          <span className={health.ffmpegAvailable ? 'text-emerald-400 font-semibold' : 'text-rose-400'}>
            {health.ffmpegAvailable ? health.ffmpegSource.toUpperCase() : 'MISSING'}
          </span>
        </div>

        {/* CPU Indicator */}
        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-900/90 border border-slate-800 text-slate-300">
          <Cpu className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-slate-400">CPU:</span>
          <span className="text-cyan-300 font-semibold">{health.cpuUsagePercent.toFixed(1)}%</span>
        </div>

        {/* RAM Indicator */}
        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-900/90 border border-slate-800 text-slate-300">
          <HardDrive className="w-3.5 h-3.5 text-purple-400" />
          <span className="text-slate-400">RAM:</span>
          <span className="text-purple-300 font-semibold">
            {(health.memoryUsedMb / 1024).toFixed(1)}/{(health.memoryTotalMb / 1024).toFixed(0)}GB
          </span>
        </div>

        {/* Active Targets Count */}
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-900/90 border border-slate-800 text-slate-300">
          <Radio className={`w-3.5 h-3.5 ${isLive ? 'text-emerald-400' : 'text-slate-400'}`} />
          <span className="text-slate-400">TARGETS:</span>
          <span className="text-emerald-300 font-semibold">
            {isLive ? `${activeTargetsCount}/${enabledTargetsCount} LIVE` : `${enabledTargetsCount} ARMED`}
          </span>
        </div>

        {/* Host OS/Arch */}
        <div className="hidden xl:flex items-center gap-1 px-2 py-1 rounded bg-slate-900/60 border border-slate-800/80 text-slate-400 text-[11px]">
          <Activity className="w-3 h-3 text-slate-500" />
          <span>
            {health.platform.toUpperCase()}/{health.arch}
          </span>
        </div>

        {/* Dark / Light UI Theme Switcher */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to Light UI Theme' : 'Switch to Dark UI Theme'}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 transition cursor-pointer"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>LIGHT</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-indigo-400" />
              <span>DARK</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
