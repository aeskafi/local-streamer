import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertOctagon,
  AlertTriangle,
  Loader2,
  LogOut,
  Moon,
  Play,
  Power,
  Radio,
  ShieldAlert,
  Skull,
  Square,
  Timer,
  X,
} from 'lucide-react';
import {
  GlobalEngineSettings,
  MediaItem,
  PlaylistMode,
  PostStreamCountdownPayload,
  PostStreamPowerAction,
  PreFlightSyncResult,
  StartBroadcastResponse,
  StreamDestination,
  TelemetrySnapshot,
} from '../types/ipc';
import { useI18n } from '../i18n';

interface BottomActionBarProps {
  playlist: MediaItem[];
  playlistMode: PlaylistMode;
  destinations: StreamDestination[];
  telemetry: TelemetrySnapshot;
  settings?: GlobalEngineSettings;
  postStreamCountdown?: PostStreamCountdownPayload | null;
  lastError: string | null;
  preFlightWarningPrompt: string | null;
  preFlightResult?: PreFlightSyncResult | null;
  onDismissError: () => void;
  onDismissPreFlightPrompt: () => void;
  onStartBroadcast: (skipPreFlight?: boolean) => Promise<StartBroadcastResponse>;
  onStopBroadcast: (force?: boolean) => Promise<{ ok: boolean }>;
  onToggleBrbSlate: (active: boolean) => Promise<{ ok: boolean; brbActive: boolean }>;
  onUpdateSettings?: (patch: Partial<GlobalEngineSettings>) => void;
  onCancelPostStreamPower?: () => void;
  onExecutePostStreamPowerNow?: (action: PostStreamPowerAction) => void;
}

const POST_STREAM_ACTION_LABELS: Record<PostStreamPowerAction, string> = {
  none: 'Keep Awake',
  sleep: 'Auto Sleep',
  shutdown: 'Auto Shut Down',
  'quit-app': 'Quit App',
};

export const BottomActionBar: React.FC<BottomActionBarProps> = ({
  playlist,
  playlistMode,
  destinations,
  telemetry,
  settings,
  postStreamCountdown,
  lastError,
  preFlightWarningPrompt,
  preFlightResult,
  onDismissError,
  onDismissPreFlightPrompt,
  onStartBroadcast,
  onStopBroadcast,
  onToggleBrbSlate,
  onUpdateSettings,
  onCancelPostStreamPower,
  onExecutePostStreamPowerNow,
}) => {
  const { t, n } = useI18n();
  const [modalMode, setModalMode] = useState<'start' | 'stop' | null>(null);

  const isRunning = telemetry.state === 'live' || telemetry.state === 'starting';
  const isSyncing = telemetry.state === 'syncing_metadata';
  const brbActive = Boolean(telemetry.brbActive);
  const enabledDestinations = destinations.filter((d) => d.enabled && d.rtmpUrl.trim().length > 0);
  const canStart = playlist.length > 0 && enabledDestinations.length > 0 && !isRunning && !isSyncing;
  const activePostAction: PostStreamPowerAction = settings?.postStreamAction || 'none';
  const activePostDelaySec = settings?.postStreamDelaySec || 60;

  const handleConfirmStart = async () => {
    setModalMode(null);
    await onStartBroadcast(false);
  };

  const handleConfirmStop = async (force: boolean) => {
    setModalMode(null);
    await onStopBroadcast(force);
  };

  const handleFallbackStart = async () => {
    onDismissPreFlightPrompt();
    await onStartBroadcast(true);
  };

  return (
    <>
      <footer className="h-[56px] border-t border-[var(--yt-border)] bg-[var(--yt-bg-header)] px-6 flex items-center justify-between shrink-0">
        {/* Left: Status Summary & Error Banner */}
        <div className="flex items-center gap-3 min-w-0">
          {lastError ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-[4px] bg-[#CC0000]/15 border border-[#CC0000]/50 text-[#FF0000] text-[12px]">
              <AlertTriangle className="w-4 h-4 text-[#FF0000] shrink-0" />
              <span className="truncate max-w-xl">{lastError}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="text-[#FF0000] hover:opacity-80 ml-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="text-[12px] text-[var(--yt-text-secondary)] flex items-center gap-3 flex-wrap">
              <span>
                {t('footer.queue')}{' '}
                <strong className="text-[var(--yt-text-primary)]">
                  {t('footer.videosCount', { count: playlist.length })}
                </strong>
              </span>
              <span>•</span>
              <span>
                {t('footer.mode')} <strong className="text-[#2BA640] uppercase">{playlistMode}</strong>
              </span>
              <span>•</span>
              <span>
                {t('footer.targets')}{' '}
                <strong className="text-[#0066ff]">
                  {t('footer.enabledCount', { count: enabledDestinations.length })}
                </strong>
              </span>
              {onUpdateSettings && (
                <>
                  <span>•</span>
                  <div className="flex items-center gap-1.5">
                    {activePostAction === 'sleep' ? (
                      <Moon className="w-3.5 h-3.5 text-[#0066ff]" />
                    ) : activePostAction === 'shutdown' ? (
                      <Power className="w-3.5 h-3.5 text-[#FF0000]" />
                    ) : activePostAction === 'quit-app' ? (
                      <LogOut className="w-3.5 h-3.5 text-[#2BA640]" />
                    ) : (
                      <Timer className="w-3.5 h-3.5 text-[var(--yt-text-secondary)]" />
                    )}
                    <span>{t('footer.afterStream')}</span>
                    <select
                      aria-label="Post-Stream Power Action"
                      value={activePostAction}
                      onChange={(e) =>
                        onUpdateSettings({
                          postStreamAction: e.target.value as PostStreamPowerAction,
                        })
                      }
                      className={`px-2 py-0.5 rounded-[4px] border text-[11px] font-semibold cursor-pointer transition-colors ${
                        activePostAction === 'shutdown'
                          ? 'bg-[#CC0000]/15 border-[#FF0000]/50 text-[#FF0000]'
                          : activePostAction === 'sleep'
                            ? 'bg-[#0066ff]/15 border-[#0066ff]/50 text-[#0066ff]'
                            : activePostAction === 'quit-app'
                              ? 'bg-[#2BA640]/15 border-[#2BA640]/50 text-[#2BA640]'
                              : 'bg-[var(--yt-bg-surface)] border-[var(--yt-border-card)] text-[var(--yt-text-primary)]'
                      }`}
                    >
                      <option value="none">{t('footer.keepAwake')}</option>
                      <option value="sleep">
                        {t('footer.autoSleep', { sec: n(activePostDelaySec) })}
                      </option>
                      <option value="shutdown">
                        {t('footer.autoShutdown', { sec: n(activePostDelaySec) })}
                      </option>
                      <option value="quit-app">
                        {t('footer.quitApp', { sec: n(activePostDelaySec) })}
                      </option>
                    </select>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right: Primary Broadcast Controls (36px height, 18px border-radius) */}
        <div className="flex items-center gap-2.5">
          {isRunning ? (
            <>
              <button
                type="button"
                onClick={() => onToggleBrbSlate(!brbActive)}
                className={`yt-btn-secondary !text-[13px] ${
                  brbActive
                    ? '!bg-[#FF0000] !text-white !border-[#FF0000]'
                    : ''
                }`}
                title="Emergency Panic Slate: Seamlessly switch to loopable BRB Intermission Slate"
              >
                <AlertOctagon className="w-4 h-4 text-[#FF0000]" />
                <span>{brbActive ? t('footer.exitBrb') : t('studio.brbSlate')}</span>
              </button>

              <button
                type="button"
                onClick={() => onStopBroadcast(true)}
                className="yt-btn-secondary !text-[13px] hover:!text-[#CC0000]"
                title="Immediate SIGKILL termination"
              >
                <Skull className="w-4 h-4" />
                <span>{t('footer.forceKill')}</span>
              </button>

              <button
                type="button"
                onClick={() => setModalMode('stop')}
                className="yt-btn-primary bg-[#CC0000] hover:bg-[#FF0000] text-white"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{t('footer.endStream')}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!canStart}
              onClick={() => setModalMode('start')}
              className="yt-btn-primary bg-[#0066ff] hover:bg-blue-700 disabled:opacity-40 text-white disabled:cursor-not-allowed"
            >
              {isSyncing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('footer.syncingMetadata')}</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t('footer.goLiveNow')}</span>
                </>
              )}
            </button>
          )}
        </div>
      </footer>

      {/* Pre-Flight API Sync Failure Diagnostic Modal */}
      <AnimatePresence>
        {preFlightWarningPrompt && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 font-sans"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-xl rounded-xl bg-[#0d1119] border border-amber-500/50 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 bg-amber-950/30 border-b border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                  <h3 className="text-sm font-bold text-zinc-100 uppercase tracking-wide">
                    API Metadata Sync Diagnostic Warning
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onDismissPreFlightPrompt}
                  className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3.5 text-[13px] text-zinc-300">
                <p className="text-amber-300 font-medium leading-relaxed">
                  {preFlightWarningPrompt}
                </p>

                {preFlightResult?.platformResults && preFlightResult.platformResults.length > 0 && (
                  <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2 font-mono text-xs">
                    <div className="text-[11px] font-semibold uppercase text-zinc-400">
                      REST API Diagnostic Breakdown
                    </div>
                    {preFlightResult.platformResults.map((pr, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded bg-zinc-900/90 border border-zinc-800/90 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="uppercase font-bold text-zinc-200">{pr.platform}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              pr.ok
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                                : 'bg-rose-500/15 text-rose-300 border border-rose-500/40'
                            }`}
                          >
                            {pr.httpStatus ? `HTTP ${pr.httpStatus}` : pr.ok ? 'HTTP 200' : 'API WARNING'}
                          </span>
                        </div>
                        {pr.endpoint && (
                          <div className="text-[11px] text-zinc-400 truncate">
                            Endpoint: <span className="text-zinc-200">{pr.endpoint}</span>
                          </div>
                        )}
                        <div className={pr.ok ? 'text-emerald-300' : 'text-amber-300'}>
                          {pr.ok ? `Synced "${pr.syncedTitle}"` : pr.warning}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-zinc-400 text-xs leading-relaxed">
                  Your local FFmpeg pipeline and configured RTMP stream keys are ready. You can
                  bypass the external API metadata step and continue streaming directly via Raw RTMP.
                </p>
              </div>

              <div className="px-5 py-3.5 bg-[#090c12] border-t border-zinc-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onDismissPreFlightPrompt}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium cursor-pointer"
                >
                  Abort
                </button>
                <button
                  type="button"
                  onClick={handleFallbackStart}
                  className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold uppercase cursor-pointer"
                >
                  Continue Stream via Raw RTMP
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirmation Safety Modal */}
      <AnimatePresence>
        {modalMode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 font-mono"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-lg rounded-lg bg-[#0d1119] border border-zinc-700 shadow-2xl overflow-hidden"
            >
              {modalMode === 'start' ? (
                <>
                  <div className="px-5 py-4 bg-emerald-950/30 border-b border-zinc-800 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Radio className="w-5 h-5 text-emerald-400" />
                      <h3 className="text-sm font-bold text-zinc-100 uppercase">
                        Confirm Multi-Target Broadcast Initiation
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setModalMode(null)}
                      className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-5 space-y-4 text-xs text-zinc-300">
                    <p>
                      You are about to execute the Pre-Flight Metadata Hook and launch a local
                      FFmpeg tee-muxer pipeline to <strong>{enabledDestinations.length}</strong>{' '}
                      live RTMP/RTMPS endpoints:
                    </p>

                    <div className="p-3 rounded bg-zinc-950 border border-zinc-800 space-y-1.5">
                      {enabledDestinations.map((dest) => (
                        <div key={dest.id} className="flex items-center justify-between">
                          <span className="font-semibold text-emerald-300">{dest.name}</span>
                          <span className="text-zinc-400 truncate max-w-[260px]">
                            {dest.rtmpUrl}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] bg-zinc-900/60 p-3 rounded border border-zinc-800">
                      <div>
                        <span className="text-zinc-400 block">STARTING MEDIA</span>
                        <span className="text-zinc-100 font-semibold truncate block">
                          {playlist[0]?.name}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-400 block">PLAYBACK BEHAVIOR</span>
                        <span className="text-sky-300 font-semibold uppercase">
                          {playlistMode} (Auto-EOF)
                        </span>
                      </div>
                    </div>

                    {onUpdateSettings && (
                      <div className="p-3 rounded bg-zinc-950 border border-zinc-800 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-zinc-300 uppercase">
                            After Stream Ends (Late-Night Power Automation)
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            Delay: {activePostDelaySec}s
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                          {(['none', 'sleep', 'shutdown', 'quit-app'] as const).map((act) => {
                            const selected = activePostAction === act;
                            return (
                              <button
                                key={act}
                                type="button"
                                onClick={() => onUpdateSettings({ postStreamAction: act })}
                                className={`py-1.5 px-2 rounded text-[11px] font-semibold border transition cursor-pointer ${
                                  selected
                                    ? act === 'shutdown'
                                      ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                                      : act === 'sleep'
                                        ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                                        : 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                {POST_STREAM_ACTION_LABELS[act]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="px-5 py-3 bg-[#090c12] border-t border-zinc-800 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setModalMode(null)}
                      className="px-4 py-2 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmStart}
                      className="px-5 py-2 rounded bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold uppercase cursor-pointer"
                    >
                      Launch Pre-Flight &amp; Stream
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="px-5 py-4 bg-rose-950/30 border-b border-zinc-800 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <ShieldAlert className="w-5 h-5 text-rose-400" />
                      <h3 className="text-sm font-bold text-zinc-100 uppercase">
                        Terminate Active Broadcast?
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setModalMode(null)}
                      className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-5 space-y-3 text-xs text-zinc-300">
                    <p>Choose how to terminate the active FFmpeg broadcast process:</p>
                    <ul className="space-y-2 text-[11px] text-zinc-300 bg-zinc-950 p-3 rounded border border-zinc-800">
                      <li>
                        • <strong className="text-emerald-300">Graceful Shutdown (q / SIGINT):</strong>{' '}
                        Flushes buffered packets and writes FLV trailers cleanly before disconnecting
                        (auto-escalates to SIGKILL after 5s if unresponsive).
                      </li>
                      <li>
                        • <strong className="text-rose-400">Force Kill (SIGKILL):</strong> Immediately
                        destroys the OS process without flushing RTMP buffers.
                      </li>
                    </ul>
                  </div>

                  <div className="px-5 py-3 bg-[#090c12] border-t border-zinc-800 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setModalMode(null)}
                      className="px-4 py-2 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer"
                    >
                      Keep Streaming
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmStop(true)}
                      className="px-4 py-2 rounded bg-rose-950 hover:bg-rose-900 border border-rose-500/40 text-rose-300 text-xs font-semibold cursor-pointer"
                    >
                      Force Kill (SIGKILL)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmStop(false)}
                      className="px-5 py-2 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold uppercase cursor-pointer"
                    >
                      Graceful Stop (Recommended)
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Post-Stream Auto Sleep / Auto Shut Down Safety Countdown Modal */}
      <AnimatePresence>
        {postStreamCountdown?.active && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 font-sans"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="w-full max-w-lg rounded-[12px] bg-[#212121] border border-white/15 shadow-2xl overflow-hidden"
            >
              <div
                className={`px-6 py-4 border-b border-white/10 flex items-center justify-between ${
                  postStreamCountdown.action === 'shutdown'
                    ? 'bg-[#CC0000]/20'
                    : postStreamCountdown.action === 'sleep'
                      ? 'bg-[#3EA6FF]/15'
                      : 'bg-[#2BA640]/15'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {postStreamCountdown.action === 'shutdown' ? (
                    <Power className="w-5 h-5 text-[#FF0000]" />
                  ) : postStreamCountdown.action === 'sleep' ? (
                    <Moon className="w-5 h-5 text-[#3EA6FF]" />
                  ) : (
                    <LogOut className="w-5 h-5 text-[#2BA640]" />
                  )}
                  <h3 className="text-[16px] font-semibold text-white">
                    {postStreamCountdown.action === 'shutdown'
                      ? 'Post-Stream System Shut Down Scheduled'
                      : postStreamCountdown.action === 'sleep'
                        ? 'Post-Stream System Sleep / Suspend Scheduled'
                        : 'Post-Stream Application Exit Scheduled'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onCancelPostStreamPower}
                  className="text-[#AAAAAA] hover:text-white cursor-pointer"
                  title="Cancel and keep system awake"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                <p className="text-[13px] text-[#AAAAAA] leading-relaxed">
                  Broadcast queue reached end-of-file
                  {postStreamCountdown.lastFile ? (
                    <>
                      {' '}
                      (<strong className="text-white">{postStreamCountdown.lastFile}</strong>)
                    </>
                  ) : null}
                  . Your operating system will automatically execute{' '}
                  <strong className="text-white uppercase">
                    {POST_STREAM_ACTION_LABELS[postStreamCountdown.action]}
                  </strong>{' '}
                  when the safety countdown finishes.
                </p>

                {/* Big Countdown Display + Progress Bar */}
                <div className="p-4 rounded-[8px] bg-[#1F1F1F] border border-white/10 space-y-3 text-center">
                  <div className="text-[11px] uppercase tracking-wider text-[#AAAAAA] font-medium">
                    Executing in
                  </div>
                  <div className="yt-kpi-number font-mono text-white">
                    {postStreamCountdown.remainingSec}
                    <span className="text-[14px] font-normal text-[#AAAAAA] ml-1">seconds</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-700 ${
                        postStreamCountdown.action === 'shutdown'
                          ? 'bg-[#FF0000]'
                          : postStreamCountdown.action === 'sleep'
                            ? 'bg-[#3EA6FF]'
                            : 'bg-[#2BA640]'
                      }`}
                      style={{
                        width: `${Math.max(
                          0,
                          Math.min(
                            100,
                            (postStreamCountdown.remainingSec /
                              Math.max(1, postStreamCountdown.totalDelaySec)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-[#181818] border-t border-white/10 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onCancelPostStreamPower}
                  className="yt-btn-secondary !px-5 !text-[13px] !border-white/25 hover:!bg-white/10"
                >
                  Cancel — Keep System Awake
                </button>
                <button
                  type="button"
                  onClick={() => onExecutePostStreamPowerNow?.(postStreamCountdown.action)}
                  className={`yt-btn-primary !px-5 !text-[13px] text-white ${
                    postStreamCountdown.action === 'shutdown'
                      ? 'bg-[#CC0000] hover:bg-[#FF0000]'
                      : postStreamCountdown.action === 'sleep'
                        ? 'bg-[#3EA6FF] hover:bg-[#3EA6FF]/90 !text-[#0D0D0D]'
                        : 'bg-[#2BA640] hover:bg-[#2BA640]/90'
                  }`}
                >
                  {postStreamCountdown.action === 'shutdown'
                    ? 'Shut Down Now'
                    : postStreamCountdown.action === 'sleep'
                      ? 'Sleep System Now'
                      : 'Quit App Now'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
