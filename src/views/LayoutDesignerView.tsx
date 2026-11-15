import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Grid,
  Layers,
  Lock,
  MessageSquare,
  Monitor,
  Move,
  Plus,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Unlock,
  Video,
} from 'lucide-react';
import {
  ChatAggregatorStatus,
  ChatPlatformOrigin,
  DestinationPlatform,
  PreviewFramePayload,
  SceneAspectRatio,
  SceneElement,
  SceneElementType,
  SceneLayoutProfile,
  StreamDestination,
  UnifiedChatMessage,
} from '../types/ipc';
import { sceneCompositor } from '../lib/sceneCompositor';

interface LayoutDesignerViewProps {
  layoutProfiles: SceneLayoutProfile[];
  activeLayoutProfileId: string;
  destinations: StreamDestination[];
  previewFrame: PreviewFramePayload | null;
  chatMessages: UnifiedChatMessage[];
  chatStatus: ChatAggregatorStatus;
  burnOverlaysIntoStream?: boolean;
  onSelectLayoutProfile: (id: string) => void;
  onUpdateLayoutProfile: (profile: SceneLayoutProfile) => void;
  onAssignDestinationLayout: (destId: string, layoutProfileId: string) => void;
  onStartChatAggregator: (config: {
    twitchChannel?: string;
    youtubeUrlOrId?: string;
    youtubeLiveChatId?: string;
    steamBroadcastId?: string;
    enableDemoPulse?: boolean;
  }) => void;
  onStopChatAggregator: () => void;
  onSendSimulatedChat: (payload: {
    platform: ChatPlatformOrigin;
    username?: string;
    message: string;
  }) => void;
}

const PLATFORM_LABELS: Record<DestinationPlatform, string> = {
  youtube: 'YouTube Live (16:9)',
  twitch: 'Twitch (16:9)',
  kick: 'Kick RTMPS (16:9)',
  instagram: 'Instagram Live (9:16)',
  steam: 'Steam Store Broadcast (16:9)',
  custom: 'Custom RTMP',
};

export const LayoutDesignerView: React.FC<LayoutDesignerViewProps> = ({
  layoutProfiles,
  activeLayoutProfileId,
  destinations,
  previewFrame,
  chatMessages,
  chatStatus,
  burnOverlaysIntoStream = false,
  onSelectLayoutProfile,
  onUpdateLayoutProfile,
  onAssignDestinationLayout,
  onStartChatAggregator,
  onStopChatAggregator,
  onSendSimulatedChat,
}) => {
  const activeProfile =
    layoutProfiles.find((p) => p.id === activeLayoutProfileId) || layoutProfiles[0];

  const [selectedElementId, setSelectedElementId] = useState<string | null>(
    activeProfile?.elements[0]?.id || null
  );
  const [draggingState, setDraggingState] = useState<{
    id: string;
    startMouseX: number;
    startMouseY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Chat simulator & aggregator input states
  const [twitchChannelInput, setTwitchChannelInput] = useState(
    chatStatus.twitchChannel || ''
  );
  const [youtubeUrlInput, setYoutubeUrlInput] = useState(
    chatStatus.youtubeVideoId || chatStatus.youtubeLiveChatId || ''
  );
  const [steamBroadcastInput, setSteamBroadcastInput] = useState(
    chatStatus.steamBroadcastId || ''
  );
  const [enableDemoPulse, setEnableDemoPulse] = useState<boolean>(
    chatStatus.demoModeEnabled ?? false
  );
  const [simPlatform, setSimPlatform] = useState<ChatPlatformOrigin>('twitch');
  const [simUsername, setSimUsername] = useState('SteamDeck_Pro');
  const [simMessage, setSimMessage] = useState(
    'Testing real-time chat overlay on the 60fps compositor canvas!'
  );
  const [chatFilterPlatform, setChatFilterPlatform] = useState<'all' | ChatPlatformOrigin>('all');

  const filteredChatMessages =
    chatFilterPlatform === 'all'
      ? chatMessages
      : chatMessages.filter((m) => m.platform === chatFilterPlatform);

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const compositorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoImageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (previewFrame?.frameDataUrl) {
      const img = new Image();
      img.src = previewFrame.frameDataUrl;
      videoImageRef.current = img;
    }
  }, [previewFrame?.frameDataUrl]);

  // Real-time 30/60 FPS Compositor Render Loop
  useEffect(() => {
    const canvas = compositorCanvasRef.current;
    if (!canvas || !activeProfile) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    const renderTick = () => {
      sceneCompositor.renderFrameToCanvas(
        ctx,
        canvas.width,
        canvas.height,
        activeProfile,
        chatMessages,
        videoImageRef.current,
        selectedElementId,
        Date.now()
      );
      animId = requestAnimationFrame(renderTick);
    };
    animId = requestAnimationFrame(renderTick);
    return () => cancelAnimationFrame(animId);
  }, [activeProfile, chatMessages, selectedElementId]);

  if (!activeProfile) return null;

  const selectedElement =
    activeProfile.elements.find((e) => e.id === selectedElementId) ||
    activeProfile.elements[0] ||
    null;

  const snapValue = (val: number): number => {
    if (!activeProfile.snapToGrid) return Math.round(val * 10) / 10;
    const step = activeProfile.gridSizePercent || 2;
    return Math.round(val / step) * step;
  };

  const updateElement = (id: string, patch: Partial<SceneElement>) => {
    const updated: SceneLayoutProfile = {
      ...activeProfile,
      elements: activeProfile.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    };
    onUpdateLayoutProfile(updated);
  };

  const handleAddElement = (type: SceneElementType) => {
    const newEl: SceneElement = {
      id: `el-${type}-${Date.now().toString(36)}`,
      type,
      label:
        type === 'banner'
          ? 'Custom Brand Banner'
          : type === 'chat-overlay'
            ? 'Live Chat Overlay Box'
            : 'Video Feed Layer',
      x: 10,
      y: 15,
      width: type === 'banner' ? 60 : 40,
      height: type === 'banner' ? 10 : 45,
      zIndex: activeProfile.elements.length + 1,
      opacity: 0.95,
      visible: true,
      paddingPx: 8,
      borderRadiusPx: 8,
      autoHideSec: 0,
      textContent: type === 'banner' ? '🔴 LIVE STREAMING NOW' : undefined,
      accentColor: type === 'banner' ? '#FF0000' : '#3EA6FF',
    };
    onUpdateLayoutProfile({
      ...activeProfile,
      elements: [...activeProfile.elements, newEl],
    });
    setSelectedElementId(newEl.id);
  };

  const handleRemoveElement = (id: string) => {
    if (activeProfile.elements.length <= 1) return;
    const remaining = activeProfile.elements.filter((e) => e.id !== id);
    onUpdateLayoutProfile({
      ...activeProfile,
      elements: remaining,
    });
    if (selectedElementId === id) {
      setSelectedElementId(remaining[0]?.id || null);
    }
  };

  const handleSwitchAspectRatio = (aspect: SceneAspectRatio) => {
    const matchingPreset = layoutProfiles.find((p) => p.aspectRatio === aspect);
    if (matchingPreset) {
      onSelectLayoutProfile(matchingPreset.id);
      setSelectedElementId(matchingPreset.elements[0]?.id || null);
      return;
    }
    const isVert = aspect === '9:16';
    onUpdateLayoutProfile({
      ...activeProfile,
      aspectRatio: aspect,
      canvasWidth: isVert ? 1080 : 1920,
      canvasHeight: isVert ? 1920 : 1080,
      blurredBackgroundFill: isVert,
    });
  };

  const handleMouseMoveCanvas = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!draggingState || !canvasContainerRef.current) return;
    const rect = canvasContainerRef.current.getBoundingClientRect();
    const dxPct = ((e.clientX - draggingState.startMouseX) / rect.width) * 100;
    const dyPct = ((e.clientY - draggingState.startMouseY) / rect.height) * 100;

    const targetEl = activeProfile.elements.find((el) => el.id === draggingState.id);
    if (!targetEl || targetEl.locked) return;

    const nextX = Math.max(
      0,
      Math.min(100 - targetEl.width, snapValue(draggingState.origX + dxPct))
    );
    const nextY = Math.max(
      0,
      Math.min(100 - targetEl.height, snapValue(draggingState.origY + dyPct))
    );
    updateElement(draggingState.id, { x: nextX, y: nextY });
  };

  const isVertical = activeProfile.aspectRatio === '9:16';
  const compositorTelemetry = sceneCompositor.getTelemetry(activeProfile);

  return (
    <div
      className="h-full overflow-y-auto px-[32px] py-[24px] space-y-6 yt-canvas font-sans"
      onMouseMove={handleMouseMoveCanvas}
      onMouseUp={() => setDraggingState(null)}
    >
      {/* Top View Header */}
      <div className="border-b border-[var(--yt-border)] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-[#3EA6FF]" />
            <h1 className="yt-title-page">
              Dynamic Scene &amp; Layout Designer + Live Multi-Chat Compositor
            </h1>
            {burnOverlaysIntoStream ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-medium text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Stream Auto-Sync Active
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-[11px] font-medium text-zinc-400" title="Enable 'Burn Overlays Into Broadcast Stream' in Settings to push layout changes live">
                Preview Only (Burn-in Off)
              </span>
            )}
          </div>
          <p className="yt-text-secondary mt-1">
            Visually position, scale, and snap Video layers, Unified Chat Overlays (Twitch IRC,
            YouTube Live &amp; Steam Broadcast), and 9:16 Instagram Live vertical backdrops.
          </p>
        </div>

        {/* Aspect Ratio & Preset Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          {layoutProfiles.map((prof) => {
            const active = prof.id === activeProfile.id;
            return (
              <button
                key={prof.id}
                type="button"
                onClick={() => {
                  onSelectLayoutProfile(prof.id);
                  setSelectedElementId(prof.elements[0]?.id || null);
                }}
                className={`px-3.5 py-2 rounded-[8px] border text-xs font-semibold flex items-center gap-2 cursor-pointer transition ${
                  active
                    ? 'bg-[#3EA6FF]/15 border-[#3EA6FF] text-[var(--yt-text-primary)]'
                    : 'bg-[var(--yt-bg-surface)] border-[var(--yt-border)] text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)]'
                }`}
              >
                {prof.aspectRatio === '9:16' ? (
                  <Smartphone className="w-4 h-4 text-[#E1306C]" />
                ) : (
                  <Monitor className="w-4 h-4 text-[#3EA6FF]" />
                )}
                <span>{prof.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 12-Column Studio Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT 7 COLS: Interactive Visual Scene Canvas & Alignment Toolbar */}
        <div className="xl:col-span-7 space-y-4">
          <div className="yt-card p-4 space-y-4">
            {/* Canvas Top Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--yt-border)]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSwitchAspectRatio('16:9')}
                  className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    !isVertical
                      ? 'bg-[#3EA6FF] text-zinc-950'
                      : 'bg-zinc-900 text-zinc-300 border border-zinc-800'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>16:9 Horizontal (1920×1080)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchAspectRatio('9:16')}
                  className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    isVertical
                      ? 'bg-[#E1306C] text-white'
                      : 'bg-zinc-900 text-zinc-300 border border-zinc-800'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>9:16 Vertical (1080×1920 Instagram)</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-[var(--yt-text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeProfile.snapToGrid}
                    onChange={(e) =>
                      onUpdateLayoutProfile({ ...activeProfile, snapToGrid: e.target.checked })
                    }
                    className="accent-[#3EA6FF]"
                  />
                  <Grid className="w-3.5 h-3.5" />
                  <span>Snap Grid ({activeProfile.gridSizePercent}%)</span>
                </label>

                <label className="flex items-center gap-1.5 text-xs text-[var(--yt-text-secondary)] cursor-pointer ml-2">
                  <input
                    type="checkbox"
                    checked={activeProfile.blurredBackgroundFill}
                    onChange={(e) =>
                      onUpdateLayoutProfile({
                        ...activeProfile,
                        blurredBackgroundFill: e.target.checked,
                      })
                    }
                    className="accent-[#E1306C]"
                  />
                  <Sparkles className="w-3.5 h-3.5 text-[#E1306C]" />
                  <span>Blurred Fill</span>
                </label>

                <label
                  className="flex items-center gap-1.5 text-xs text-[var(--yt-text-primary)] font-semibold cursor-pointer ml-2 px-2.5 py-1 rounded bg-[#2BA640]/15 border border-[#2BA640]/50"
                  title="Burns the custom layout, video placement, real-time live chat overlay & banner directly into the outgoing FFmpeg RTMP video stream using drawtext=reload=1 so viewers watching your pre-recorded broadcast see the custom layout and live chat on-screen."
                >
                  <input
                    type="checkbox"
                    checked={Boolean(activeProfile.burnOverlaysIntoStream ?? true)}
                    onChange={(e) =>
                      onUpdateLayoutProfile({
                        ...activeProfile,
                        burnOverlaysIntoStream: e.target.checked,
                      })
                    }
                    className="accent-[#2BA640]"
                  />
                  <span>Burn Custom Layout &amp; Live Chat into Outgoing Stream</span>
                </label>
              </div>
            </div>

            {/* Interactive Stage Container */}
            <div className="flex justify-center bg-[#090b10] rounded-xl p-5 border border-zinc-800/90 relative overflow-hidden">
              <div
                ref={canvasContainerRef}
                style={{
                  aspectRatio: isVertical ? '9 / 16' : '16 / 9',
                  width: isVertical ? '330px' : '100%',
                  maxWidth: isVertical ? '330px' : '720px',
                }}
                className="relative rounded-lg overflow-hidden border border-zinc-700 shadow-2xl select-none bg-black"
              >
                {/* Hardware-Accelerated Real-Time Compositor Surface */}
                <canvas
                  ref={compositorCanvasRef}
                  width={isVertical ? 540 : 960}
                  height={isVertical ? 960 : 540}
                  className="w-full h-full block pointer-events-none"
                />

                {/* Interactive Drag/Snap Hit-Boxes for Scene Elements */}
                {activeProfile.elements
                  .filter((el) => el.visible)
                  .sort((a, b) => a.zIndex - b.zIndex)
                  .map((el) => {
                    const isSelected = el.id === selectedElementId;
                    return (
                      <div
                        key={el.id}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setSelectedElementId(el.id);
                          if (!el.locked) {
                            setDraggingState({
                              id: el.id,
                              startMouseX: e.clientX,
                              startMouseY: e.clientY,
                              origX: el.x,
                              origY: el.y,
                            });
                          }
                        }}
                        style={{
                          left: `${el.x}%`,
                          top: `${el.y}%`,
                          width: `${el.width}%`,
                          height: `${el.height}%`,
                          zIndex: el.zIndex + 10,
                        }}
                        className={`absolute transition-shadow ${
                          el.locked ? 'cursor-default' : 'cursor-move'
                        } ${
                          isSelected
                            ? 'ring-2 ring-[#3EA6FF] bg-[#3EA6FF]/5'
                            : 'hover:ring-1 hover:ring-white/40'
                        }`}
                        title={`${el.label} (x:${el.x}%, y:${el.y}%, w:${el.width}%, h:${el.height}%)`}
                      >
                        {isSelected && (
                          <div className="absolute -top-6 left-0 px-2 py-0.5 rounded bg-[#3EA6FF] text-zinc-950 font-mono text-[10px] font-bold whitespace-nowrap flex items-center gap-1 shadow">
                            <Move className="w-2.5 h-2.5" />
                            <span>
                              {el.label} ({el.x}%, {el.y}%)
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Quick Add Layer & Compositor Telemetry Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--yt-border)] text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAddElement('banner')}
                  className="px-3 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#FF0000]" />
                  <span>Add Banner / Ticker</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddElement('chat-overlay')}
                  className="px-3 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#3EA6FF]" />
                  <span>Add Chat Zone</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddElement('video')}
                  className="px-3 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5 text-[#2BA640]" />
                  <span>Add PIP Video Layer</span>
                </button>
              </div>

              <div className="font-mono text-[11px] text-[var(--yt-text-secondary)]">
                Compositor: <strong className="text-[#2BA640]">{activeProfile.targetFps} FPS</strong>{' '}
                • Ring Pool: <strong>{compositorTelemetry.bufferPoolSizeMb} MB</strong> •{' '}
                {activeProfile.canvasWidth}×{activeProfile.canvasHeight}
              </div>
            </div>
          </div>

          {/* Per-Platform Layout Profile Assignment Matrix */}
          <div className="yt-card p-5 space-y-3">
            <h2 className="yt-title-section">
              Per-Platform Scene Assignment &amp; Destination Routing
            </h2>
            <p className="yt-text-secondary">
              Assign a dedicated layout profile to each broadcast platform (e.g., 9:16 Vertical for
              Instagram Live and 16:9 Horizontal for YouTube, Twitch, and Steam Store Broadcast).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {destinations.map((dest) => (
                <div
                  key={dest.id}
                  className="p-3 rounded-lg bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--yt-text-primary)] truncate">
                      {dest.name}
                    </div>
                    <div className="text-[11px] text-[var(--yt-text-secondary)]">
                      {PLATFORM_LABELS[dest.platform] || dest.platform}
                    </div>
                  </div>
                  <select
                    value={dest.layoutProfileId || activeProfile.id}
                    onChange={(e) => onAssignDestinationLayout(dest.id, e.target.value)}
                    className="px-2.5 py-1.5 rounded bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] text-xs text-[var(--yt-text-primary)] cursor-pointer"
                  >
                    {layoutProfiles.map((lp) => (
                      <option key={lp.id} value={lp.id}>
                        {lp.aspectRatio} — {lp.name.slice(0, 24)}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT 5 COLS: Granular Layer Inspector + Unified Multi-Platform Chat Bus */}
        <div className="xl:col-span-5 space-y-4">
          {/* Layer Stack & Granular Alignment Inspector */}
          <div className="yt-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--yt-border)] pb-3">
              <h2 className="yt-title-section">Scene Layers &amp; Granular Alignment</h2>
              <span className="yt-badge px-2 py-0.5 rounded bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] text-[#3EA6FF]">
                {activeProfile.elements.length} Layers
              </span>
            </div>

            {/* Layer List */}
            <div className="space-y-1.5">
              {[...activeProfile.elements]
                .sort((a, b) => b.zIndex - a.zIndex)
                .map((el) => {
                  const active = el.id === selectedElement?.id;
                  return (
                    <div
                      key={el.id}
                      onClick={() => setSelectedElementId(el.id)}
                      className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition ${
                        active
                          ? 'bg-[#3EA6FF]/15 border-[#3EA6FF] text-[var(--yt-text-primary)]'
                          : 'bg-[var(--yt-bg-canvas)] border-[var(--yt-border)] text-[var(--yt-text-secondary)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/40 text-zinc-300">
                          z:{el.zIndex}
                        </span>
                        <span className="text-xs font-medium truncate text-[var(--yt-text-primary)]">
                          {el.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateElement(el.id, { zIndex: el.zIndex + 1 });
                          }}
                          title="Bring Forward (Z-Index +1)"
                          className="p-1 rounded hover:bg-white/10 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateElement(el.id, { zIndex: Math.max(1, el.zIndex - 1) });
                          }}
                          title="Send Backward (Z-Index -1)"
                          className="p-1 rounded hover:bg-white/10 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateElement(el.id, { visible: !el.visible });
                          }}
                          title="Toggle Visibility"
                          className="p-1 rounded hover:bg-white/10 cursor-pointer"
                        >
                          {el.visible ? (
                            <Eye className="w-3.5 h-3.5 text-[#2BA640]" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-zinc-500" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateElement(el.id, { locked: !el.locked });
                          }}
                          title="Lock / Unlock Layer Position"
                          className="p-1 rounded hover:bg-white/10 cursor-pointer"
                        >
                          {el.locked ? (
                            <Lock className="w-3.5 h-3.5 text-amber-400" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5 text-zinc-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveElement(el.id);
                          }}
                          title="Delete Layer"
                          className="p-1 rounded hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* Selected Layer Property Controls */}
            {selectedElement && (
              <div className="p-3.5 rounded-lg bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--yt-text-primary)]">
                    Editing: {selectedElement.label}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateElement(selectedElement.id, {
                          x: Math.round((100 - selectedElement.width) / 2),
                        })
                      }
                      className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer"
                      title="Center Horizontally"
                    >
                      <AlignCenterHorizontal className="w-3 h-3 text-[#3EA6FF]" />
                      <span>Center X</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateElement(selectedElement.id, {
                          y: Math.round((100 - selectedElement.height) / 2),
                        })
                      }
                      className="px-2 py-1 rounded bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer"
                      title="Center Vertically"
                    >
                      <AlignCenterVertical className="w-3 h-3 text-[#3EA6FF]" />
                      <span>Center Y</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 text-xs">
                  <div>
                    <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                      X (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={95}
                      value={selectedElement.x}
                      onChange={(e) =>
                        updateElement(selectedElement.id, { x: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 font-mono text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                      Y (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={95}
                      value={selectedElement.y}
                      onChange={(e) =>
                        updateElement(selectedElement.id, { y: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 font-mono text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                      Width (%)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={100}
                      value={selectedElement.width}
                      onChange={(e) =>
                        updateElement(selectedElement.id, { width: Number(e.target.value) || 20 })
                      }
                      className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 font-mono text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                      Height (%)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={100}
                      value={selectedElement.height}
                      onChange={(e) =>
                        updateElement(selectedElement.id, { height: Number(e.target.value) || 20 })
                      }
                      className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 font-mono text-zinc-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                      Opacity ({Math.round(selectedElement.opacity * 100)}%)
                    </label>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedElement.opacity}
                      onChange={(e) =>
                        updateElement(selectedElement.id, { opacity: Number(e.target.value) })
                      }
                      className="w-full accent-[#3EA6FF]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                      Padding (px)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={64}
                      value={selectedElement.paddingPx || 0}
                      onChange={(e) =>
                        updateElement(selectedElement.id, {
                          paddingPx: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 font-mono text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                      Auto-Hide (s)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={300}
                      value={selectedElement.autoHideSec || 0}
                      onChange={(e) =>
                        updateElement(selectedElement.id, {
                          autoHideSec: Number(e.target.value) || 0,
                        })
                      }
                      placeholder="0 = off"
                      className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 font-mono text-zinc-100"
                    />
                  </div>
                </div>

                {selectedElement.type === 'banner' && (
                  <div>
                    <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                      Banner Headline Text
                    </label>
                    <input
                      type="text"
                      value={selectedElement.textContent || ''}
                      onChange={(e) =>
                        updateElement(selectedElement.id, { textContent: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Multi-Platform Chat Aggregator Control & Live Feed */}
          <div className="yt-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--yt-border)] pb-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#2BA640]" />
                <h2 className="yt-title-section">Multi-Platform Chat Aggregator Bus</h2>
              </div>
              {chatStatus.running ? (
                <button
                  type="button"
                  onClick={onStopChatAggregator}
                  className="px-3 py-1 rounded-full bg-[#CC0000] text-white text-[11px] font-semibold cursor-pointer"
                >
                  Stop Chat Bus
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    onStartChatAggregator({
                      twitchChannel: twitchChannelInput,
                      youtubeUrlOrId: youtubeUrlInput,
                      steamBroadcastId: steamBroadcastInput,
                      enableDemoPulse,
                    })
                  }
                  className="px-3 py-1 rounded-full bg-[#2BA640] text-zinc-950 text-[11px] font-bold cursor-pointer"
                >
                  Start Live Chat Bus
                </button>
              )}
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                  YouTube Live Stream URL or Video ID (Auto-resolves active LiveChatId via connected OAuth)
                </label>
                <input
                  type="text"
                  value={youtubeUrlInput}
                  onChange={(e) => setYoutubeUrlInput(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... or leave blank to auto-detect active live broadcast"
                  className="w-full px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                    Twitch Channel URL or Username (Zero-Token IRC TLS)
                  </label>
                  <input
                    type="text"
                    value={twitchChannelInput}
                    onChange={(e) => setTwitchChannelInput(e.target.value)}
                    placeholder="https://twitch.tv/your_channel or username"
                    className="w-full px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--yt-text-secondary)] block mb-1">
                    Steam Broadcast URL / SteamID64 / AppID
                  </label>
                  <input
                    type="text"
                    value={steamBroadcastInput}
                    onChange={(e) => setSteamBroadcastInput(e.target.value)}
                    placeholder="Steam 64-bit ID or AppID"
                    className="w-full px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 text-[11px] text-[var(--yt-text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableDemoPulse}
                    onChange={(e) => setEnableDemoPulse(e.target.checked)}
                    className="accent-[#3EA6FF]"
                  />
                  <span>Include Demo Preview Messages (uncheck for 100% real live viewer chat only)</span>
                </label>
              </div>
            </div>

            {/* Unified Chat Inbox Platform Filter Pills */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'twitch', label: 'Twitch' },
                    { id: 'youtube', label: 'YouTube' },
                    { id: 'instagram', label: 'Instagram' },
                    { id: 'steam', label: 'Steam' },
                    { id: 'kick', label: 'Kick' },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setChatFilterPlatform(pill.id)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition cursor-pointer ${
                      chatFilterPlatform === pill.id
                        ? 'bg-[#3EA6FF] text-[#0D0D0D]'
                        : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
              <span className="text-[10px] font-mono text-zinc-400">
                {filteredChatMessages.length} msg(s)
              </span>
            </div>

            {/* Live Normalized Chat Stream */}
            <div className="h-44 overflow-y-auto rounded-lg bg-[#090b10] border border-zinc-800 p-3 space-y-2 text-xs">
              {filteredChatMessages.length === 0 ? (
                <div className="text-zinc-500 text-center py-10">
                  Click &ldquo;Start Live Chat Bus&rdquo; or inject a test message below to preview
                  animated chat overlays on the canvas.
                </div>
              ) : (
                filteredChatMessages.slice(-25).map((m) => (
                  <div key={m.id} className="flex items-start gap-2 leading-snug">
                    <span
                      style={{ backgroundColor: `${m.color}25`, color: m.color }}
                      className="px-1.5 py-0.5 rounded font-mono text-[10px] font-bold uppercase shrink-0"
                    >
                      {m.badges?.[0]?.label || m.platform}
                    </span>
                    <div className="min-w-0">
                      <strong style={{ color: m.color }} className="mr-1.5">
                        {m.displayName}:
                      </strong>
                      <span className="text-zinc-200 break-words">{m.message}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Test Chat Overlay Message Injector */}
            <div className="pt-2 border-t border-[var(--yt-border)] space-y-2">
              <div className="text-[11px] font-medium text-[var(--yt-text-secondary)]">
                Send Test Overlay Message to Canvas
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={simPlatform}
                  onChange={(e) => setSimPlatform(e.target.value as ChatPlatformOrigin)}
                  className="px-2 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                >
                  <option value="twitch">Twitch</option>
                  <option value="youtube">YouTube</option>
                  <option value="steam">Steam</option>
                  <option value="instagram">Instagram</option>
                  <option value="kick">Kick</option>
                </select>
                <input
                  type="text"
                  value={simUsername}
                  onChange={(e) => setSimUsername(e.target.value)}
                  placeholder="Username"
                  className="w-28 px-2 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                />
                <input
                  type="text"
                  value={simMessage}
                  onChange={(e) => setSimMessage(e.target.value)}
                  placeholder="Message payload..."
                  className="flex-1 px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  onClick={() =>
                    onSendSimulatedChat({
                      platform: simPlatform,
                      username: simUsername,
                      message: simMessage,
                    })
                  }
                  className="px-3 py-1.5 rounded bg-[#3EA6FF] text-zinc-950 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Push</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
