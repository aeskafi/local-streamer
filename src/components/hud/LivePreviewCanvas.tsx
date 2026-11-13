import React, { useEffect, useRef } from 'react';
import { Radio, Tv } from 'lucide-react';
import { PreviewFramePayload, StreamState } from '../../types/ipc';

interface LivePreviewCanvasProps {
  streamState: StreamState;
  previewFrame: PreviewFramePayload | null;
  fallbackFrameBase64?: string | null;
  sourceWidth?: number;
  sourceHeight?: number;
  outTimeFormatted: string;
  brbActive?: boolean;
  brbSlateTitle?: string;
  brbSlateSubtitle?: string;
}

export const LivePreviewCanvas: React.FC<LivePreviewCanvasProps> = ({
  streamState,
  previewFrame,
  fallbackFrameBase64,
  sourceWidth = 1920,
  sourceHeight = 1080,
  outTimeFormatted,
  brbActive = false,
  brbSlateTitle = 'BE RIGHT BACK',
  brbSlateSubtitle = 'STREAM INTERMISSION • STAND BY',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isLive = streamState === 'live' || streamState === 'starting';
  const activeFrameUrl = previewFrame?.frameDataUrl || fallbackFrameBase64 || null;

  const srcW = previewFrame?.sourceWidth || sourceWidth || 1920;
  const srcH = previewFrame?.sourceHeight || sourceHeight || 1080;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!isLive || !activeFrameUrl) {
      // Clear canvas when idle/standby so the retro scanline overlay shows cleanly
      ctx.fillStyle = '#05070b';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const img = new Image();
    img.onload = () => {
      if (!canvasRef.current) return;
      const cw = canvas.width;
      const ch = canvas.height;

      // Letterbox fill
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, cw, ch);

      const scale = Math.min(cw / img.width, ch / img.height);
      const drawW = Math.round(img.width * scale);
      const drawH = Math.round(img.height * scale);
      const offsetX = Math.round((cw - drawW) / 2);
      const offsetY = Math.round((ch - drawH) / 2);

      ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
    };
    img.src = activeFrameUrl;
  }, [isLive, activeFrameUrl]);

  return (
    <div className="relative w-full aspect-video rounded-md bg-[#05070b] border border-slate-800/90 overflow-hidden select-none font-mono shadow-inner">
      {/* HTML5 Low-Overhead Canvas Target (320x180 16:9) */}
      <canvas
        ref={canvasRef}
        width={320}
        height={180}
        className="w-full h-full object-contain block"
      />

      {/* Retro Cyberpunk Scanline Overlay (Always subtle, prominent on Standby) */}
      <div
        className="absolute inset-0 pointer-events-none opacity-25"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(0,0,0,0.55) 0px, rgba(0,0,0,0.55) 1px, transparent 1px, transparent 3px)',
        }}
      />

      {/* Center Standby / No Signal Placeholder OR BRB Slate Banner */}
      {!isLive ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-[radial-gradient(circle_at_center,rgba(15,23,42,0.55)_0%,rgba(5,7,11,0.92)_100%)]">
          <div className="w-9 h-9 rounded-full bg-slate-900/90 border border-slate-800 flex items-center justify-center mb-2 text-slate-500">
            <Tv className="w-4 h-4" />
          </div>
          <div className="text-xs font-bold tracking-[0.2em] text-slate-300 uppercase">
            STANDBY / NO SIGNAL
          </div>
          <div className="text-[10px] text-slate-500 mt-1">
            pipe:3 MJPEG Confidence Monitor • Zero-Reencode Tee
          </div>
        </div>
      ) : brbActive && !activeFrameUrl ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-black/75 backdrop-blur-[1px]">
          <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold uppercase mb-1.5">
            BRB INTERMISSION ON AIR
          </span>
          <div className="text-sm font-bold text-amber-300 tracking-wider">{brbSlateTitle}</div>
          <div className="text-[10px] text-slate-300 mt-0.5">{brbSlateSubtitle}</div>
        </div>
      ) : !activeFrameUrl ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
          <Radio className="w-5 h-5 text-emerald-400 animate-pulse mb-1.5" />
          <div className="text-[11px] font-bold tracking-wider text-slate-300 uppercase">
            LOCKING CONFIDENCE MONITOR...
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Awaiting first MJPEG pipe:3 keyframe</div>
        </div>
      ) : null}

      {/* Floating BRB On-Air Badge when live frame is rendering */}
      {isLive && brbActive && (
        <div className="absolute bottom-2 left-2 flex items-center gap-1.5 pointer-events-none">
          <span className="px-2 py-0.5 rounded bg-amber-500/90 text-slate-950 text-[10px] font-bold uppercase shadow tracking-wider">
            BRB INTERMISSION LOOP ON AIR
          </span>
        </div>
      )}

      {/* Top-Left: Red Pulsing Confidence Monitor Badge */}
      <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
        <div
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase border backdrop-blur-xs ${
            isLive
              ? 'bg-rose-950/85 border-rose-500/60 text-rose-200 shadow-[0_0_10px_rgba(244,63,94,0.35)]'
              : 'bg-slate-900/85 border-slate-800 text-slate-400'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isLive ? 'bg-rose-500 animate-pulse' : 'bg-slate-600'
            }`}
          />
          <span>CONFIDENCE MONITOR (2 FPS)</span>
        </div>

        <span className="px-2 py-0.5 rounded bg-black/80 border border-slate-800 text-[10px] text-emerald-300 font-bold">
          {outTimeFormatted}
        </span>
      </div>

      {/* Bottom-Right: Aspect Ratio & Source Resolution Tag */}
      <div className="absolute bottom-2 right-2 pointer-events-none">
        <span className="px-2 py-0.5 rounded bg-black/80 border border-slate-800/90 text-[10px] text-slate-300">
          {srcW}x{srcH} <span className="text-emerald-400">→</span> 320p Preview
        </span>
      </div>
    </div>
  );
};
