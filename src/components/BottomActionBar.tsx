import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertOctagon,
  AlertTriangle,
  Play,
  Radio,
  ShieldAlert,
  Skull,
  Square,
  X,
} from 'lucide-react';
import {
  MediaItem,
  PlaylistMode,
  StartBroadcastResponse,
  StreamDestination,
  TelemetrySnapshot,
} from '../types/ipc';

interface BottomActionBarProps {
  playlist: MediaItem[];
  playlistMode: PlaylistMode;
  destinations: StreamDestination[];
  telemetry: TelemetrySnapshot;
  lastError: string | null;
  preFlightWarningPrompt: string | null;
  onDismissError: () => void;
  onDismissPreFlightPrompt: () => void;
  onStartBroadcast: (skipPreFlight?: boolean) => Promise<StartBroadcastResponse>;
  onStopBroadcast: (force?: boolean) => Promise<{ ok: boolean }>;
  onToggleBrbSlate: (active: boolean) => Promise<{ ok: boolean; brbActive: boolean }>;
}

export const BottomActionBar: React.FC<BottomActionBarProps> = ({
  playlist,
  playlistMode,
  destinations,
  telemetry,
  lastError,
  preFlightWarningPrompt,
  onDismissError,
  onDismissPreFlightPrompt,
  onStartBroadcast,
  onStopBroadcast,
  onToggleBrbSlate,
}) => {
  const [modalMode, setModalMode] = useState<'start' | 'stop' | null>(null);

  const isRunning = telemetry.state === 'live' || telemetry.state === 'starting';
  const brbActive = Boolean(telemetry.brbActive);
  const enabledDestinations = destinations.filter((d) => d.enabled && d.rtmpUrl.trim().length > 0);
  const canStart = playlist.length > 0 && enabledDestinations.length > 0 && !isRunning;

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
      <footer className="h-16 border-t border-slate-800/90 bg-[#0b0e14] px-5 flex items-center justify-between font-mono shrink-0">
        {/* Left: Status Summary & Error Banner */}
        <div className="flex items-center gap-3 min-w-0">
          {lastError ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-rose-950/70 border border-rose-500/50 text-rose-300 text-xs">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="truncate max-w-xl">{lastError}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="text-rose-400 hover:text-rose-200 ml-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="text-xs text-slate-400 flex items-center gap-3">
              <span>
                QUEUE: <strong className="text-slate-200">{playlist.length} files</strong>
              </span>
              <span className="text-slate-700">•</span>
              <span>
                MODE: <strong className="text-emerald-300 uppercase">{playlistMode}</strong>
              </span>
              <span className="text-slate-700">•</span>
              <span>
                TARGETS:{' '}
                <strong className="text-cyan-300">{enabledDestinations.length} enabled</strong>
              </span>
            </div>
          )}
        </div>

        {/* Right: Primary Broadcast Controls */}
        <div className="flex items-center gap-2.5">
          {isRunning ? (
            <>
              <button
                type="button"
                onClick={() => onToggleBrbSlate(!brbActive)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-md border text-xs font-bold uppercase transition cursor-pointer ${
                  brbActive
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-amber-950/40 hover:bg-amber-950/80 border-amber-500/40 text-amber-300'
                }`}
                title="Emergency Panic Slate: Seamlessly switch to loopable BRB Intermission Slate"
              >
                <AlertOctagon className="w-3.5 h-3.5" />
                <span>{brbActive ? 'Exit BRB Slate' : 'BRB Slate'}</span>
              </button>

              <button
                type="button"
                onClick={() => onStopBroadcast(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-slate-900 hover:bg-rose-950/80 border border-slate-700 hover:border-rose-500/60 text-slate-300 hover:text-rose-300 text-xs font-semibold transition cursor-pointer"
                title="Immediate SIGKILL termination"
              >
                <Skull className="w-3.5 h-3.5" />
                <span>Force Kill (SIGKILL)</span>
              </button>

              <button
                type="button"
                onClick={() => setModalMode('stop')}
                className="flex items-center gap-2 px-5 py-2.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold uppercase tracking-wider shadow-lg shadow-rose-600/25 transition cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>Stop Broadcast</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!canStart}
              onClick={() => setModalMode('start')}
              className="flex items-center gap-2 px-6 py-2.5 rounded-md bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold uppercase tracking-wider shadow-lg shadow-emerald-500/20 disabled:shadow-none transition cursor-pointer disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Go Live Now</span>
            </button>
          )}
        </div>
      </footer>

      {/* Pre-Flight API Sync Failure Fallback HUD Modal */}
      <AnimatePresence>
        {preFlightWarningPrompt && (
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
              className="w-full max-w-lg rounded-lg bg-[#0d1119] border border-amber-500/50 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 bg-amber-950/30 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                  <h3 className="text-sm font-bold text-slate-100 uppercase">
                    Pre-Flight Metadata Sync Warning
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onDismissPreFlightPrompt}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3 text-xs text-slate-300">
                <p className="text-amber-300 font-semibold">{preFlightWarningPrompt}</p>
                <p className="text-slate-400">
                  Your local FFmpeg pipeline and configured RTMP stream keys are ready. You can
                  bypass the external API metadata step and start streaming directly via RTMP.
                </p>
              </div>

              <div className="px-5 py-3 bg-[#090c12] border-t border-slate-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onDismissPreFlightPrompt}
                  className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Abort
                </button>
                <button
                  type="button"
                  onClick={handleFallbackStart}
                  className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold uppercase cursor-pointer"
                >
                  Fall Back to Manual RTMP Stream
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
              className="w-full max-w-lg rounded-lg bg-[#0d1119] border border-slate-700 shadow-2xl overflow-hidden"
            >
              {modalMode === 'start' ? (
                <>
                  <div className="px-5 py-4 bg-emerald-950/30 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Radio className="w-5 h-5 text-emerald-400" />
                      <h3 className="text-sm font-bold text-slate-100 uppercase">
                        Confirm Multi-Target Broadcast Initiation
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setModalMode(null)}
                      className="text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-5 space-y-4 text-xs text-slate-300">
                    <p>
                      You are about to execute the Pre-Flight Metadata Hook and launch a local
                      FFmpeg tee-muxer pipeline to <strong>{enabledDestinations.length}</strong>{' '}
                      live RTMP/RTMPS endpoints:
                    </p>

                    <div className="p-3 rounded bg-slate-950 border border-slate-800 space-y-1.5">
                      {enabledDestinations.map((dest) => (
                        <div key={dest.id} className="flex items-center justify-between">
                          <span className="font-semibold text-emerald-300">{dest.name}</span>
                          <span className="text-slate-500 truncate max-w-[260px]">
                            {dest.rtmpUrl}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-900/60 p-3 rounded border border-slate-800">
                      <div>
                        <span className="text-slate-500 block">STARTING MEDIA</span>
                        <span className="text-slate-200 font-semibold truncate block">
                          {playlist[0]?.name}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">PLAYBACK BEHAVIOR</span>
                        <span className="text-cyan-300 font-semibold uppercase">
                          {playlistMode} (Auto-EOF)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 py-3 bg-[#090c12] border-t border-slate-800 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setModalMode(null)}
                      className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmStart}
                      className="px-5 py-2 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold uppercase cursor-pointer"
                    >
                      Launch Pre-Flight & Stream
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="px-5 py-4 bg-rose-950/30 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <ShieldAlert className="w-5 h-5 text-rose-400" />
                      <h3 className="text-sm font-bold text-slate-100 uppercase">
                        Terminate Active Broadcast?
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setModalMode(null)}
                      className="text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-5 space-y-3 text-xs text-slate-300">
                    <p>Choose how to terminate the active FFmpeg broadcast process:</p>
                    <ul className="space-y-2 text-[11px] text-slate-400 bg-slate-950 p-3 rounded border border-slate-800">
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

                  <div className="px-5 py-3 bg-[#090c12] border-t border-slate-800 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setModalMode(null)}
                      className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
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
    </>
  );
};
