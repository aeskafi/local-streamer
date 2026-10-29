import React from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Cpu,
  HardDrive,
  Loader2,
  Moon,
  Play,
  Radio,
  ShieldAlert,
  Square,
  Sun,
  Tv,
  Youtube,
} from 'lucide-react';
import {
  ConnectedAccount,
  MediaItem,
  OAuthProvider,
  ScheduleConfig,
  StartBroadcastResponse,
  StreamDestination,
  SystemHealthInfo,
  TelemetrySnapshot,
} from '../types/ipc';
import type { UiTheme } from '../hooks/useStreamerTelemetry';

interface SystemHeaderProps {
  theme: UiTheme;
  onToggleTheme: () => void;
  health: SystemHealthInfo;
  destinations: StreamDestination[];
  telemetry: TelemetrySnapshot;
  schedule: ScheduleConfig;
  accounts: Record<OAuthProvider, ConnectedAccount>;
  playlist: MediaItem[];
  onStartBroadcast: (skipPreFlight?: boolean) => Promise<StartBroadcastResponse>;
  onStopBroadcast: (force?: boolean) => Promise<{ ok: boolean }>;
  onOpenChannelSettings?: () => void;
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
  accounts,
  playlist,
  onStartBroadcast,
  onStopBroadcast,
  onOpenChannelSettings,
}) => {
  const enabledTargetsCount = destinations.filter((d) => d.enabled && d.rtmpUrl.trim()).length;
  const activeTargetsCount = Object.values(telemetry.destinations).filter((s) => s === 'active').length;
  const isLive = telemetry.state === 'live' || telemetry.state === 'starting';
  const isSyncing = telemetry.state === 'syncing_metadata';
  const canStart = playlist.length > 0 && enabledTargetsCount > 0 && !isLive && !isSyncing;

  // Determine Primary Channel Profile for Header Chip
  const ytAcc = accounts?.youtube;
  const twAcc = accounts?.twitch;
  const primaryAccount = ytAcc?.connected ? ytAcc : twAcc?.connected ? twAcc : null;

  // Stream Health Pill (EXCELLENT / GOOD / NO DATA)
  const netStability = telemetry.networkHealth?.stability || 'offline';
  const streamHealthLabel = !isLive
    ? 'NO DATA'
    : netStability === 'excellent'
      ? 'EXCELLENT'
      : netStability === 'good'
        ? 'GOOD'
        : 'DEGRADED';

  const streamHealthStyle = !isLive
    ? 'bg-zinc-900 border-zinc-800 text-zinc-400'
    : streamHealthLabel === 'EXCELLENT'
      ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-300'
      : streamHealthLabel === 'GOOD'
        ? 'bg-sky-500/12 border-sky-500/40 text-sky-300'
        : 'bg-amber-500/15 border-amber-500/40 text-amber-300';

  const streamHealthDot = !isLive
    ? 'bg-zinc-600'
    : streamHealthLabel === 'EXCELLENT'
      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
      : streamHealthLabel === 'GOOD'
        ? 'bg-sky-400'
        : 'bg-amber-400 animate-pulse';

  // Broadcast State Badge (READY / SYNCING_METADATA / LIVE / ENDED)
  const broadcastStateLabel =
    telemetry.state === 'live' || telemetry.state === 'starting'
      ? 'LIVE'
      : telemetry.state === 'syncing_metadata'
        ? 'SYNCING_METADATA'
        : telemetry.state === 'stopping'
          ? 'ENDED'
          : telemetry.state === 'error'
            ? 'ERROR'
            : 'READY';

  return (
    <header className="h-14 border-b border-zinc-800/90 bg-[#0b0e14] px-4 flex items-center justify-between select-none shrink-0 transition-colors gap-3">
      {/* Left: Brand + Channel Profile Chip */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400 shadow-xs">
            <Radio className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-sans font-bold tracking-tight text-sm text-zinc-100">
                LOCAL<span className="text-emerald-400">STREAMER</span>
              </span>
              <span className="hidden sm:inline-block text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-300 border border-zinc-800">
                LIVE CONTROL ROOM
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 hidden md:block">
              YouTube Studio &amp; Multi-Target Broadcast Suite
            </p>
          </div>
        </div>

        {/* Divider */}
        <div className="h-6 w-px bg-zinc-800 hidden sm:block" />

        {/* Channel Profile Chip (Live Avatar, Channel Title, Connected Status dot) */}
        <button
          type="button"
          onClick={onOpenChannelSettings}
          title={
            primaryAccount
              ? `${primaryAccount.displayName} (${primaryAccount.handle}) • ${primaryAccount.subscriberOrFollowerCount}`
              : 'Click to connect YouTube or Twitch OAuth 2.0 Channel'
          }
          className="flex items-center gap-2.5 px-2.5 py-1 rounded-full bg-zinc-900/90 hover:bg-zinc-800/90 border border-zinc-800 transition-colors cursor-pointer min-w-0"
        >
          {primaryAccount?.avatarUrl ? (
            <img
              src={primaryAccount.avatarUrl}
              alt={primaryAccount.displayName}
              className="w-6 h-6 rounded-full object-cover border border-zinc-700 shrink-0"
            />
          ) : (
            <div className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[10px] font-bold text-zinc-200 shrink-0">
              {primaryAccount ? (
                primaryAccount.displayName.slice(0, 2).toUpperCase()
              ) : (
                <Youtube className="w-3.5 h-3.5 text-zinc-400" />
              )}
            </div>
          )}

          <div className="text-left min-w-0 hidden sm:block">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-zinc-100 truncate max-w-[140px]">
                {primaryAccount ? primaryAccount.displayName : 'No Channel Linked'}
              </span>
              {ytAcc?.connected && <Youtube className="w-3 h-3 text-rose-400 shrink-0" />}
              {twAcc?.connected && <Tv className="w-3 h-3 text-purple-400 shrink-0" />}
            </div>
            <div className="text-[10px] text-zinc-400 font-mono truncate max-w-[140px]">
              {primaryAccount
                ? `${primaryAccount.handle} • ${primaryAccount.subscriberOrFollowerCount}`
                : 'Connect OAuth 2.0'}
            </div>
          </div>

          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              primaryAccount ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]' : 'bg-zinc-600'
            }`}
          />
        </button>
      </div>

      {/* Center / Right: Unified Global Action Bar + System Telemetry */}
      <div className="flex items-center gap-2 font-mono text-xs shrink-0">
        {/* Scheduled Countdown Badge if armed */}
        {schedule.enabled && schedule.remainingSec !== null && (
          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-950/60 border border-indigo-500/40 text-indigo-300">
            <Clock className="w-3.5 h-3.5 text-indigo-400 animate-spin" style={{ animationDuration: '6s' }} />
            <span>T-MINUS {formatSecondsCountdown(schedule.remainingSec)}</span>
          </div>
        )}

        {/* Stream Health Pill (EXCELLENT / GOOD / NO DATA) */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${streamHealthStyle}`}
          title="Real-time RTMP Ingestion & Network Health"
        >
          <span className={`w-2 h-2 rounded-full ${streamHealthDot}`} />
          <span className="text-zinc-400 hidden md:inline">HEALTH:</span>
          <span>{streamHealthLabel}</span>
        </div>

        {/* Broadcast State Badge (READY / SYNCING_METADATA / LIVE / ENDED) */}
        <div
          className={`px-2.5 py-1 rounded-full border text-[11px] font-bold flex items-center gap-1.5 ${
            broadcastStateLabel === 'LIVE'
              ? 'bg-rose-600/20 border-rose-500/60 text-rose-300'
              : broadcastStateLabel === 'SYNCING_METADATA'
                ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                : broadcastStateLabel === 'ERROR'
                  ? 'bg-rose-950/60 border-rose-500/50 text-rose-300'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-300'
          }`}
        >
          {broadcastStateLabel === 'SYNCING_METADATA' ? (
            <Loader2 className="w-3 h-3 text-sky-400 animate-spin" />
          ) : (
            <span
              className={`w-2 h-2 rounded-full ${
                broadcastStateLabel === 'LIVE'
                  ? 'bg-rose-500 animate-pulse'
                  : broadcastStateLabel === 'ERROR'
                    ? 'bg-rose-500'
                    : 'bg-emerald-400'
              }`}
            />
          )}
          <span>{broadcastStateLabel}</span>
        </div>

        {/* Prominent Global "GO LIVE" / "END STREAM" Action Button */}
        {isLive ? (
          <button
            type="button"
            onClick={() => onStopBroadcast(false)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-sans font-semibold uppercase tracking-wide shadow-sm transition cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>End Stream</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={!canStart}
            onClick={() => onStartBroadcast(false)}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-sans font-bold uppercase tracking-wide shadow-sm transition cursor-pointer disabled:cursor-not-allowed"
            title={
              canStart
                ? 'Sync Broadcast Metadata & Start Live FFmpeg Stream'
                : 'Queue a video file and enable at least one RTMP destination to Go Live'
            }
          >
            {isSyncing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Syncing...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Go Live</span>
              </>
            )}
          </button>
        )}

        {/* FFmpeg Binary Status */}
        <div
          title={
            health.ffmpegAvailable
              ? `${health.ffmpegVersion}\nBinary: ${health.ffmpegPath}\nVideo Encoders: ${(health.availableEncoders || []).join(', ') || 'libx264'}`
              : 'FFmpeg not detected in PATH or bundled assets'
          }
          className={`hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded border ${
            health.ffmpegAvailable
              ? 'bg-zinc-900/90 border-zinc-800 text-zinc-200'
              : 'bg-rose-950/60 border-rose-500/50 text-rose-300'
          }`}
        >
          {health.ffmpegAvailable ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
          )}
          <span className="text-zinc-400">FFMPEG:</span>
          <span className={health.ffmpegAvailable ? 'text-emerald-400 font-semibold' : 'text-rose-400'}>
            {health.ffmpegAvailable ? health.ffmpegSource.toUpperCase() : 'MISSING'}
          </span>
        </div>

        {/* CPU & RAM Indicators */}
        <div className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-900/90 border border-zinc-800 text-zinc-300">
          <Cpu className="w-3.5 h-3.5 text-sky-400" />
          <span className="text-zinc-400">CPU:</span>
          <span className="text-sky-300 font-semibold">{health.cpuUsagePercent.toFixed(1)}%</span>
        </div>

        <div className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-900/90 border border-zinc-800 text-zinc-300">
          <HardDrive className="w-3.5 h-3.5 text-purple-400" />
          <span className="text-zinc-400">RAM:</span>
          <span className="text-purple-300 font-semibold">
            {(health.memoryUsedMb / 1024).toFixed(1)}/{(health.memoryTotalMb / 1024).toFixed(0)}GB
          </span>
        </div>

        {/* Active Targets Count */}
        <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-900/90 border border-zinc-800 text-zinc-300">
          <Activity className={`w-3.5 h-3.5 ${isLive ? 'text-emerald-400' : 'text-zinc-400'}`} />
          <span className="text-zinc-400">TARGETS:</span>
          <span className="text-emerald-300 font-semibold">
            {isLive ? `${activeTargetsCount}/${enabledTargetsCount} LIVE` : `${enabledTargetsCount} ARMED`}
          </span>
        </div>

        {/* Dark / Light UI Theme Switcher */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to Light UI Theme' : 'Switch to Dark UI Theme'}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-200 transition cursor-pointer"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">LIGHT</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden sm:inline">DARK</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
