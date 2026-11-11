import {
  CompositorTelemetry,
  SceneElement,
  SceneLayoutProfile,
  UnifiedChatMessage,
} from '../types/ipc';

/**
 * High-efficiency fixed-capacity RGBA frame buffer pool to prevent GC stalls
 * during continuous multi-hour 30/60 FPS real-time compositing runs.
 */
export class FrameBufferRingPool {
  private buffers: Uint8ClampedArray[] = [];
  private writeIdx = 0;
  private byteLength: number;

  constructor(width: number, height: number, poolDepth = 3) {
    this.byteLength = Math.max(4, width * height * 4);
    for (let i = 0; i < poolDepth; i++) {
      this.buffers.push(new Uint8ClampedArray(this.byteLength));
    }
  }

  public acquireBuffer(width: number, height: number): Uint8ClampedArray {
    const needed = Math.max(4, width * height * 4);
    if (needed !== this.byteLength) {
      this.byteLength = needed;
      this.buffers = this.buffers.map(() => new Uint8ClampedArray(this.byteLength));
      this.writeIdx = 0;
    }
    const buf = this.buffers[this.writeIdx];
    this.writeIdx = (this.writeIdx + 1) % this.buffers.length;
    return buf;
  }

  public getPoolSizeMb(): number {
    return Number(((this.buffers.length * this.byteLength) / (1024 * 1024)).toFixed(2));
  }
}

export class SceneCompositorEngine {
  private running = false;
  private rafId: number | null = null;
  private framesRendered = 0;
  private droppedFrames = 0;
  private lastTickMs = 0;
  private measuredFps = 0;
  private ringPool: FrameBufferRingPool;

  constructor() {
    // Allocate a lightweight preview-scaled ring pool (360x640 or 640x360) for zero-GC stalls
    this.ringPool = new FrameBufferRingPool(640, 360, 3);
  }

  public renderFrameToCanvas(
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number,
    profile: SceneLayoutProfile,
    chatMessages: UnifiedChatMessage[],
    videoFrameImg: HTMLImageElement | null,
    selectedElementId: string | null,
    nowMs = Date.now()
  ): void {
    ctx.save();
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    // Sort visible elements by zIndex ascending
    const sorted = [...profile.elements]
      .filter((el) => el.visible)
      .sort((a, b) => a.zIndex - b.zIndex);

    for (const el of sorted) {
      this.drawSceneElement(
        ctx,
        canvasWidth,
        canvasHeight,
        el,
        profile,
        chatMessages,
        videoFrameImg,
        el.id === selectedElementId,
        nowMs
      );
    }

    // Draw Snap Grid overlay when enabled
    if (profile.snapToGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      const stepX = (canvasWidth * (profile.gridSizePercent || 5)) / 100;
      const stepY = (canvasHeight * (profile.gridSizePercent || 5)) / 100;
      if (stepX >= 12 && stepY >= 12) {
        for (let x = stepX; x < canvasWidth; x += stepX) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, canvasHeight);
          ctx.stroke();
        }
        for (let y = stepY; y < canvasHeight; y += stepY) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(canvasWidth, y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    ctx.restore();
    this.framesRendered += 1;
  }

  private drawSceneElement(
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    cw: number,
    ch: number,
    el: SceneElement,
    profile: SceneLayoutProfile,
    chatMessages: UnifiedChatMessage[],
    videoFrameImg: HTMLImageElement | null,
    isSelected: boolean,
    nowMs: number
  ): void {
    const x = (el.x / 100) * cw;
    const y = (el.y / 100) * ch;
    const w = (el.width / 100) * cw;
    const h = (el.height / 100) * ch;
    const pad = el.paddingPx || 0;

    // Auto-hide check for chat overlay when no recent messages arrived within autoHideSec
    if (
      el.type === 'chat-overlay' &&
      el.autoHideSec &&
      el.autoHideSec > 0 &&
      chatMessages.length > 0
    ) {
      const latestMsg = chatMessages[chatMessages.length - 1];
      if (nowMs - latestMsg.timestamp > el.autoHideSec * 1000) {
        return;
      }
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0.1, Math.min(1, el.opacity));

    if (el.type === 'background-fill') {
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, el.accentColor || '#0f172a');
      grad.addColorStop(0.5, profile.aspectRatio === '9:16' ? '#1e1b4b' : '#111827');
      grad.addColorStop(1, '#090b10');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      if (videoFrameImg && profile.blurredBackgroundFill) {
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.drawImage(videoFrameImg, x, y, w, h);
        ctx.restore();
      }
    } else if (el.type === 'video') {
      const innerX = x + pad;
      const innerY = y + pad;
      const innerW = Math.max(10, w - pad * 2);
      const innerH = Math.max(10, h - pad * 2);

      ctx.fillStyle = '#05070b';
      ctx.fillRect(innerX, innerY, innerW, innerH);

      if (videoFrameImg && videoFrameImg.complete && videoFrameImg.naturalWidth > 0) {
        ctx.drawImage(videoFrameImg, innerX, innerY, innerW, innerH);
      } else {
        // Stylized live video feed simulation
        const videoGrad = ctx.createLinearGradient(innerX, innerY, innerX + innerW, innerY + innerH);
        videoGrad.addColorStop(0, '#0f172a');
        videoGrad.addColorStop(0.5, '#1e293b');
        videoGrad.addColorStop(1, '#090d16');
        ctx.fillStyle = videoGrad;
        ctx.fillRect(innerX, innerY, innerW, innerH);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.font = '600 13px Roboto, sans-serif';
        ctx.fillText('🎬 VIDEO LAYER (1080p60 DIRECT FEED)', innerX + 14, innerY + 26);

        ctx.fillStyle = 'rgba(62, 166, 255, 0.9)';
        ctx.font = '500 11px monospace';
        ctx.fillText(
          `${profile.canvasWidth}×${profile.canvasHeight} (${profile.aspectRatio}) • ${el.cropMode || 'contain'}`,
          innerX + 14,
          innerY + 46
        );
      }
    } else if (el.type === 'chat-overlay') {
      ctx.fillStyle = 'rgba(13, 17, 25, 0.86)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = el.accentColor || '#3EA6FF';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);

      // Header bar
      ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.fillRect(x, y, w, 26);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 11px Roboto, sans-serif';
      ctx.fillText('💬 LIVE MULTI-CHAT OVERLAY', x + 10, y + 17);

      const visibleMsgs = chatMessages.slice(-6);
      let cursorY = y + 44;
      for (const msg of visibleMsgs) {
        if (cursorY > y + h - 12) break;
        const badgeTag = msg.badges?.[0]?.label || msg.platform.toUpperCase();
        ctx.fillStyle = msg.color || '#3EA6FF';
        ctx.font = '700 10px monospace';
        ctx.fillText(`[${badgeTag}] ${msg.displayName}:`, x + 10, cursorY);

        ctx.fillStyle = '#E2E8F0';
        ctx.font = '400 11px Roboto, sans-serif';
        const clipped =
          msg.message.length > 44 ? `${msg.message.slice(0, 42)}…` : msg.message;
        ctx.fillText(clipped, x + 10, cursorY + 14);
        cursorY += 32;
      }
    } else if (el.type === 'banner' || el.type === 'badge') {
      ctx.fillStyle = el.accentColor || '#FF0000';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 12px Roboto, sans-serif';
      ctx.fillText(
        el.textContent || el.label,
        x + 12,
        y + Math.min(h - 6, Math.max(16, h / 2 + 4))
      );
    }

    if (isSelected) {
      ctx.strokeStyle = '#3EA6FF';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    }

    ctx.restore();
  }

  public getTelemetry(profile: SceneLayoutProfile): CompositorTelemetry {
    return {
      active: this.running,
      fps: this.measuredFps || profile.targetFps,
      framesRendered: this.framesRendered,
      droppedFrames: this.droppedFrames,
      canvasWidth: profile.canvasWidth,
      canvasHeight: profile.canvasHeight,
      aspectRatio: profile.aspectRatio,
      bufferPoolSizeMb: this.ringPool.getPoolSizeMb(),
    };
  }
}

export const sceneCompositor = new SceneCompositorEngine();
