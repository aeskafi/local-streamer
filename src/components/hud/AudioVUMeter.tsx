import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { AudioLevelsPayload, StreamState } from '../../types/ipc';

interface AudioVUMeterProps {
  streamState: StreamState;
  audioLevels: AudioLevelsPayload | null;
  fallbackLeftDb?: number;
  fallbackRightDb?: number;
}

const SEGMENT_COUNT = 32;

function dbToNormalized(db: number): number {
  const clamped = Math.max(-60, Math.min(0, db));
  return (clamped + 60) / 60; // 0.0 (-60 dB) to 1.0 (0 dB)
}

function segmentIndexToDb(index: number, total: number): number {
  return -60 + ((index + 1) / total) * 60;
}

function formatDbReadout(db: number, isLive: boolean, muted: boolean): string {
  if (!isLive || muted || db <= -59.5) return '-inf dB';
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

export const AudioVUMeter: React.FC<AudioVUMeterProps> = ({
  streamState,
  audioLevels,
  fallbackLeftDb = -60,
  fallbackRightDb = -60,
}) => {
  const [mutePreview, setMutePreview] = useState<boolean>(true);
  const [displayLevels, setDisplayLevels] = useState<{
    left: number;
    right: number;
    peakLeft: number;
    peakRight: number;
  }>({
    left: -60,
    right: -60,
    peakLeft: -60,
    peakRight: -60,
  });

  const targetRef = useRef({
    left: -60,
    right: -60,
    peakLeft: -60,
    peakRight: -60,
  });

  const isLive = streamState === 'live' || streamState === 'starting';

  // Update target levels whenever new IPC audioLevels or telemetry arrives
  useEffect(() => {
    if (!isLive) {
      targetRef.current = { left: -60, right: -60, peakLeft: -60, peakRight: -60 };
      setDisplayLevels({ left: -60, right: -60, peakLeft: -60, peakRight: -60 });
      return;
    }

    const l = audioLevels?.left ?? fallbackLeftDb ?? -60;
    const r = audioLevels?.right ?? fallbackRightDb ?? -60;
    const pl = Math.max(audioLevels?.peakLeft ?? l, targetRef.current.peakLeft);
    const pr = Math.max(audioLevels?.peakRight ?? r, targetRef.current.peakRight);

    targetRef.current = {
      left: l,
      right: r,
      peakLeft: pl,
      peakRight: pr,
    };
  }, [isLive, audioLevels, fallbackLeftDb, fallbackRightDb]);

  // Smooth 60 Hz requestAnimationFrame interpolation & slow peak-hold decay
  useEffect(() => {
    if (!isLive) return;

    let rafId = 0;
    const tick = () => {
      setDisplayLevels((prev) => {
        const tgt = targetRef.current;
        // Fast attack (0.45), smooth release (0.18)
        const lerpLeft =
          tgt.left > prev.left
            ? prev.left + (tgt.left - prev.left) * 0.45
            : prev.left + (tgt.left - prev.left) * 0.18;
        const lerpRight =
          tgt.right > prev.right
            ? prev.right + (tgt.right - prev.right) * 0.45
            : prev.right + (tgt.right - prev.right) * 0.18;

        // Slow decay on peak hold tick marks (~3.5 dB / sec at 60fps)
        const nextPeakL = Math.max(lerpLeft, prev.peakLeft - 0.06, tgt.peakLeft - 0.06);
        const nextPeakR = Math.max(lerpRight, prev.peakRight - 0.06, tgt.peakRight - 0.06);
        targetRef.current.peakLeft = nextPeakL;
        targetRef.current.peakRight = nextPeakR;

        return {
          left: Math.max(-60, Math.min(0, lerpLeft)),
          right: Math.max(-60, Math.min(0, lerpRight)),
          peakLeft: Math.max(-60, Math.min(0, nextPeakL)),
          peakRight: Math.max(-60, Math.min(0, nextPeakR)),
        };
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isLive]);

  const renderChannelRow = (label: 'L' | 'R', levelDb: number, peakDb: number) => {
    const activeCount = isLive ? Math.round(dbToNormalized(levelDb) * SEGMENT_COUNT) : 0;
    const peakIndex = isLive
      ? Math.min(
          SEGMENT_COUNT - 1,
          Math.max(0, Math.round(dbToNormalized(peakDb) * SEGMENT_COUNT) - 1)
        )
      : -1;

    return (
      <div className="flex items-center gap-2">
        <span className="w-4 text-[10px] font-bold text-slate-400">{label}</span>

        {/* 32 Discrete LED Segments */}
        <div className="flex-1 grid grid-cols-32 gap-[2px] h-2.5 bg-slate-950 p-0.5 rounded border border-slate-800/90">
          {Array.from({ length: SEGMENT_COUNT }).map((_, idx) => {
            const segDb = segmentIndexToDb(idx, SEGMENT_COUNT);
            const isLit = idx < activeCount;
            const isPeakHold = isLive && peakDb > -58 && idx === peakIndex;

            // Color Zones:
            // Green: -60 dB to -12 dB (Safe)
            // Amber: -12 dB to -3 dB (Optimal broadcast range)
            // Red: -3 dB to 0 dB (Peak / Clipping warning)
            const zoneColorLit =
              segDb > -3
                ? 'bg-rose-500 shadow-[0_0_5px_rgba(244,63,94,0.85)]'
                : segDb > -12
                  ? 'bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.6)]'
                  : 'bg-emerald-400';

            const zoneColorDim =
              segDb > -3
                ? 'bg-rose-950/45'
                : segDb > -12
                  ? 'bg-amber-950/40'
                  : 'bg-emerald-950/35';

            return (
              <div
                key={idx}
                className={`h-full rounded-[1px] transition-colors duration-75 ${
                  isPeakHold
                    ? 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.95)]'
                    : isLit
                      ? zoneColorLit
                      : zoneColorDim
                }`}
              />
            );
          })}
        </div>

        <span
          className={`w-16 text-right text-[10px] font-bold tabular-nums ${
            levelDb > -3
              ? 'text-rose-400'
              : levelDb > -12
                ? 'text-amber-300'
                : isLive && levelDb > -59
                  ? 'text-emerald-300'
                  : 'text-slate-500'
          }`}
        >
          {formatDbReadout(levelDb, isLive, false)}
        </span>
      </div>
    );
  };

  return (
    <div className="p-2.5 rounded-md bg-slate-950/90 border border-slate-800/90 font-mono space-y-1.5">
      {/* Header Row + Mute Preview Acoustic Feedback Protection Toggle */}
      <div className="flex items-center justify-between text-[10px]">
        <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
          <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>REAL-TIME DUAL-CHANNEL AUDIO VU METER (L/R dBFS)</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[9px] text-slate-500 hidden sm:inline">
            PEAK:{' '}
            <strong className="text-slate-300">
              {isLive
                ? `${Math.max(displayLevels.peakLeft, displayLevels.peakRight).toFixed(1)} dB`
                : '-inf dB'}
            </strong>
          </span>

          <button
            type="button"
            onClick={() => setMutePreview((v) => !v)}
            className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[9px] font-bold uppercase cursor-pointer transition ${
              mutePreview
                ? 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
                : 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
            }`}
            title="Mute local preview speaker output to prevent acoustic feedback loops while broadcasting"
          >
            {mutePreview ? (
              <>
                <VolumeX className="w-3 h-3 text-amber-400" />
                <span>Mute Preview: ON</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3 h-3 text-emerald-400" />
                <span>Mute Preview: OFF</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Left & Right Segmented LED Bars */}
      <div className="space-y-1">
        {renderChannelRow('L', displayLevels.left, displayLevels.peakLeft)}
        {renderChannelRow('R', displayLevels.right, displayLevels.peakRight)}
      </div>

      {/* dBFS Scale Legend */}
      <div className="flex items-center justify-between text-[9px] text-slate-500 pl-6 pr-16 pt-0.5">
        <span>-60 dB</span>
        <span>-36 dB</span>
        <span className="text-emerald-400/80">-18 dB</span>
        <span className="text-amber-400/90">-12 dB</span>
        <span className="text-rose-400/90">-3 dB</span>
        <span className="text-rose-500 font-bold">0 dB</span>
      </div>
    </div>
  );
};
