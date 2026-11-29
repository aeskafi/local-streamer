import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Film,
  FolderOpen,
  Gauge,
  Globe,
  Hash,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Link2,
  Lock,
  LogOut,
  Moon,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Sliders,
  Sparkles,
  Terminal,
  Timer,
  Trash2,
  Tv,
  Unlink,
  Upload,
  Wifi,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import {
  AudioLevelsPayload,
  BroadcastMetadata,
  ConnectedAccount,
  ControlRoomTab,
  GlobalEngineSettings,
  InspectRemoteUrlResult,
  LogEntry,
  MediaItem,
  MetadataPreset,
  OAuthClientCredentials,
  OAuthProvider,
  PlaylistMode,
  PostStreamPowerAction,
  PreFlightSyncResult,
  PreviewFramePayload,
  RemoteMediaImportProgress,
  SceneLayoutProfile,
  ScheduleConfig,
  StreamDestination,
  StreamLatencyPreference,
  StreamVisibility,
  TelemetrySnapshot,
  TwitchCategoryOption,
} from '../types/ipc';
import { LivePreviewCanvas } from '../components/hud/LivePreviewCanvas';
import { AudioVUMeter } from '../components/hud/AudioVUMeter';
import { normalizeThumbnailDataUrl } from '../lib/thumbnail';
import { PlaylistManager } from '../components/PlaylistManager';
import { useI18n } from '../i18n';

interface LiveControlRoomViewProps {
  controlRoomTab: ControlRoomTab;
  onSelectControlRoomTab: (tab: ControlRoomTab) => void;
  playlist: MediaItem[];
  playlistMode: PlaylistMode;
  bufferGuard: boolean;
  isProbing: boolean;
  destinations: StreamDestination[];
  schedule: ScheduleConfig;
  metadata: BroadcastMetadata;
  presets: MetadataPreset[];
  accounts: Record<OAuthProvider, ConnectedAccount>;
  oauthCredentials: OAuthClientCredentials;
  telemetry: TelemetrySnapshot;
  previewFrame: PreviewFramePayload | null;
  audioLevels: AudioLevelsPayload | null;
  logs: LogEntry[];
  commandPreview: string;
  settings?: GlobalEngineSettings;
  brbSlateTitle?: string;
  brbSlateSubtitle?: string;
  onAddViaDialog: () => void;
  onDropFiles: (files: FileList | File[]) => void;
  onAddByPath: (rawPath: string) => void;
  onInspectRemoteUrl?: (url: string) => Promise<InspectRemoteUrlResult>;
  onImportRemoteMedia?: (
    entries: Array<{
      url: string;
      title?: string;
      youtubeVideoId?: string;
      youtubePlaylistId?: string;
      thumbnailUrl?: string;
      durationSec?: number;
    }>,
    mode: 'cache' | 'direct'
  ) => Promise<{ ok: boolean; errors: string[] }>;
  remoteImportProgress?: RemoteMediaImportProgress | null;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRemove: (id: string) => void;
  onChangeMode: (mode: PlaylistMode) => void;
  onToggleBufferGuard: (enabled: boolean) => void;
  onUpdateDestination: (id: string, patch: Partial<StreamDestination>) => void;
  onAddCustomDestination: () => void;
  onRemoveDestination: (id: string) => void;
  onConfigureSchedule: (schedule: ScheduleConfig) => void;
  onUpdateMetadata: (patch: Partial<BroadcastMetadata>) => void;
  onUpdateSettings?: (patch: Partial<GlobalEngineSettings>) => void;
  onSavePreset: (name: string) => void;
  onLoadPreset: (presetId: string) => void;
  onDeletePreset: (presetId: string) => void;
  onSelectThumbnail: () => Promise<void>;
  onSyncMetadataNow: () => Promise<PreFlightSyncResult>;
  onSearchTwitchCategories: (query: string) => Promise<TwitchCategoryOption[]>;
  onStartOAuth: (provider: OAuthProvider) => Promise<{
    ok: boolean;
    authUrl?: string;
    error?: string;
  }>;
  onOpenConnectWizard?: (provider: OAuthProvider) => void;
  onDisconnectOAuth: (provider: OAuthProvider) => Promise<void>;
  onRefreshOAuth: (provider: OAuthProvider) => Promise<any>;
  onUpdateCredentials: (patch: Partial<OAuthClientCredentials>) => void;
  onToggleBrbSlate: (active: boolean) => void;
  onClearLogs: () => void;
  layoutProfiles?: SceneLayoutProfile[];
  activeLayoutProfileId?: string;
  onSelectLayoutProfile?: (id: string) => void;
  onUpdateLayoutProfile?: (profile: SceneLayoutProfile) => void;
  onOpenLayoutDesigner?: () => void;
}

const YOUTUBE_CATEGORIES = [
  { id: '28', name: 'Science & Technology' },
  { id: '20', name: 'Gaming' },
  { id: '24', name: 'Entertainment' },
  { id: '10', name: 'Music' },
  { id: '22', name: 'People & Blogs' },
  { id: '27', name: 'Education' },
  { id: '17', name: 'Sports' },
  { id: '25', name: 'News & Politics' },
];

const TWITCH_INGEST_PRESETS = [
  { label: 'Global Auto-Select (Recommended)', url: 'rtmp://live.twitch.tv/app' },
  { label: 'US East — Ashburn, VA (IAD05)', url: 'rtmp://iad05.contribute.live-video.net/app' },
  { label: 'US Central — Chicago, IL (ORD02)', url: 'rtmp://ord02.contribute.live-video.net/app' },
  { label: 'US West — Los Angeles, CA (LAX)', url: 'rtmp://lax.contribute.live-video.net/app' },
  { label: 'EU Central — Frankfurt, DE (FRA02)', url: 'rtmp://fra02.contribute.live-video.net/app' },
  { label: 'EU West — Amsterdam, NL (AMS02)', url: 'rtmp://ams02.contribute.live-video.net/app' },
  { label: 'EU West — London, UK (LHR03)', url: 'rtmp://lhr03.contribute.live-video.net/app' },
  { label: 'Asia — Singapore (SIN01)', url: 'rtmp://sin01.contribute.live-video.net/app' },
  { label: 'Asia — Tokyo, JP (TYO05)', url: 'rtmp://tyo05.contribute.live-video.net/app' },
];

const KICK_CATEGORIES = [
  'Games',
  'Just Chatting',
  'Slots & Casino',
  'IRL',
  'Music',
  'Sports',
  'Creative',
  'Alternative',
];

function formatTotalSeconds(sec: number): string {
  if (!sec || sec <= 0) return '00:00:00';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

function renderSimpleMarkdown(md: string): React.ReactNode {
  const lines = md.split(/\r?\n/);
  return lines.map((line, idx) => {
    if (line.startsWith('### ')) {
      return (
        <h4 key={idx} className="text-sm font-semibold text-emerald-300 mt-2 mb-1">
          {line.slice(4)}
        </h4>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h3 key={idx} className="text-base font-semibold text-zinc-100 mt-2 mb-1">
          {line.slice(3)}
        </h3>
      );
    }
    if (line.startsWith('- ')) {
      return (
        <li key={idx} className="ml-4 list-disc text-[13px] text-zinc-300">
          {line.slice(2)}
        </li>
      );
    }
    if (!line.trim()) {
      return <div key={idx} className="h-2" />;
    }
    return (
      <p key={idx} className="text-[13px] text-zinc-300 leading-relaxed">
        {line}
      </p>
    );
  });
}

export const LiveControlRoomView: React.FC<LiveControlRoomViewProps> = ({
  controlRoomTab,
  onSelectControlRoomTab,
  playlist,
  playlistMode,
  bufferGuard,
  isProbing,
  destinations,
  schedule,
  metadata,
  presets,
  accounts,
  oauthCredentials,
  telemetry,
  previewFrame,
  audioLevels,
  logs,
  commandPreview,
  settings,
  brbSlateTitle = 'BE RIGHT BACK',
  brbSlateSubtitle = 'STREAM INTERMISSION • STAND BY',
  onAddViaDialog,
  onDropFiles,
  onAddByPath,
  onInspectRemoteUrl,
  onImportRemoteMedia,
  remoteImportProgress,
  onReorder,
  onRemove,
  onChangeMode,
  onToggleBufferGuard,
  onUpdateDestination,
  onAddCustomDestination,
  onRemoveDestination,
  onConfigureSchedule,
  onUpdateMetadata,
  onUpdateSettings,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  onSelectThumbnail,
  onSyncMetadataNow,
  onSearchTwitchCategories,
  onStartOAuth,
  onOpenConnectWizard,
  onDisconnectOAuth,
  onRefreshOAuth,
  onUpdateCredentials,
  onToggleBrbSlate,
  onClearLogs,
  layoutProfiles = [],
  activeLayoutProfileId,
  onSelectLayoutProfile,
  onUpdateLayoutProfile,
  onOpenLayoutDesigner,
}) => {
  const { t, n } = useI18n();
  const activeLayoutProfile =
    layoutProfiles.find((p) => p.id === activeLayoutProfileId) || layoutProfiles[0];
  const isLayoutOverlayActive = Boolean(
    activeLayoutProfile &&
      (activeLayoutProfile.aspectRatio === '9:16' ||
        (activeLayoutProfile.burnOverlaysIntoStream ?? true))
  );
  // Tab 1: Stream Details state
  const [markdownPreview, setMarkdownPreview] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [categoryQuery, setCategoryQuery] = useState(metadata.twitchCategoryName || '');
  const [categoryResults, setCategoryResults] = useState<TwitchCategoryOption[]>([]);
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<PreFlightSyncResult | null>(null);
  const [isThumbDragOver, setIsThumbDragOver] = useState(false);

  // Tab 2: Stream Settings & RTMP Ingestion state
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);
  const [connectingProvider, setConnectingProvider] = useState<OAuthProvider | null>(null);
  const [refreshingProvider, setRefreshingProvider] = useState<OAuthProvider | null>(null);
  const [lastAuthUrl, setLastAuthUrl] = useState<string | null>(null);
  const [devDrawerOpen, setDevDrawerOpen] = useState(false);
  const [showSecrets, setShowSecrets] = useState(false);

  // Tab 4: Stream Health & Real-time Telemetry state
  const [logFilter, setLogFilter] = useState<'ALL' | 'FFMPEG' | 'API' | 'ERRORS'>('ALL');
  const [autoScroll, setAutoScroll] = useState(true);
  const [copiedLogs, setCopiedLogs] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const terminalEndRef = useRef<HTMLDivElement | null>(null);

  const isLive = telemetry.state === 'live' || telemetry.state === 'starting';
  const brbActive = Boolean(telemetry.brbActive);

  useEffect(() => {
    setCategoryQuery(metadata.twitchCategoryName || '');
  }, [metadata.twitchCategoryName]);

  // Measure loaded thumbnail dimensions for 16:9 aspect ratio validation
  useEffect(() => {
    if (!metadata.thumbnailDataUrl) return;
    if (metadata.thumbnailWidth && metadata.thumbnailHeight) return;
    const img = new Image();
    img.onload = () => {
      onUpdateMetadata({
        thumbnailWidth: img.naturalWidth,
        thumbnailHeight: img.naturalHeight,
      });
    };
    img.src = metadata.thumbnailDataUrl;
  }, [metadata.thumbnailDataUrl, metadata.thumbnailWidth, metadata.thumbnailHeight, onUpdateMetadata]);

  const handleLoadImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      try {
        const norm = await normalizeThumbnailDataUrl(dataUrl);
        onUpdateMetadata({
          thumbnailPath: (file as any).path || file.name,
          thumbnailDataUrl: norm.dataUrl,
          thumbnailWidth: norm.width,
          thumbnailHeight: norm.height,
        });
      } catch {
        // Undecodable image: ignore selection
      }
    };
    reader.readAsDataURL(file);
  };

  const handleBrowserThumbnailSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    handleLoadImageFile(file);
  };

  const handleThumbnailDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsThumbDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    handleLoadImageFile(file);
  };

  const handleTriggerThumbnailSelect = async () => {
    if (window.streamerAPI?.selectImageFile) {
      await onSelectThumbnail();
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleCategorySearch = async (q: string) => {
    setCategoryQuery(q);
    setShowCategoryDropdown(true);
    const items = await onSearchTwitchCategories(q);
    setCategoryResults(items);
  };

  const handleAddTag = () => {
    const clean = tagInput.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!clean) return;
    if ((metadata.twitchTags || []).length >= 10) return;
    if (!metadata.twitchTags.includes(clean)) {
      onUpdateMetadata({ twitchTags: [...(metadata.twitchTags || []), clean] });
    }
    setTagInput('');
  };

  const handleRemoveTag = (tag: string) => {
    onUpdateMetadata({
      twitchTags: (metadata.twitchTags || []).filter((t) => t !== tag),
    });
  };

  const handleManualSync = async () => {
    setIsSyncing(true);
    setSyncResult(null);
    try {
      const res = await onSyncMetadataNow();
      setSyncResult(res);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCopyStreamKey = (id: string, key: string) => {
    navigator.clipboard.writeText(key || '');
    setCopiedKeyId(id);
    setTimeout(() => setCopiedKeyId(null), 1800);
  };

  const handleConnectOAuth = async (provider: OAuthProvider) => {
    setConnectingProvider(provider);
    setLastAuthUrl(null);
    try {
      const res = await onStartOAuth(provider);
      if (res?.authUrl) {
        setLastAuthUrl(res.authUrl);
      }
    } finally {
      setTimeout(() => setConnectingProvider(null), 1000);
    }
  };

  const handleRefreshOAuth = async (provider: OAuthProvider) => {
    setRefreshingProvider(provider);
    try {
      await onRefreshOAuth(provider);
    } finally {
      setRefreshingProvider(null);
    }
  };

  // Filtered logs for Tab 4
  const filteredLogs = logs.filter((entry) => {
    if (logFilter === 'ALL') return true;
    if (logFilter === 'API') return entry.level === 'api' || entry.message.includes('[API]');
    if (logFilter === 'ERRORS') return entry.level === 'warn' || entry.level === 'error';
    if (logFilter === 'FFMPEG')
      return entry.level === 'stderr' || entry.level === 'cmd' || entry.level === 'info';
    return true;
  });

  useEffect(() => {
    if (autoScroll && controlRoomTab === 'stream-health') {
      terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [filteredLogs.length, autoScroll, controlRoomTab]);

  const handleCopyLogs = () => {
    const text = filteredLogs
      .map((l) => `[${l.timestamp}] [${l.level.toUpperCase()}] ${l.message}`)
      .join('\n');
    navigator.clipboard.writeText(text || 'No terminal logs captured yet.');
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 1800);
  };

  // Thumbnail aspect ratio validation
  const thumbW = metadata.thumbnailWidth || 0;
  const thumbH = metadata.thumbnailHeight || 0;
  const thumbRatio = thumbW > 0 && thumbH > 0 ? thumbW / thumbH : 16 / 9;
  const is16By9 = thumbW > 0 && thumbH > 0 ? Math.abs(thumbRatio - 16 / 9) < 0.06 : true;

  const titleLen = (metadata.title || '').length;
  const ytLimitExceeded = titleLen > 100;
  const twLimitExceeded = titleLen > 140;

  const ytCategoryName =
    YOUTUBE_CATEGORIES.find((c) => c.id === metadata.youtubeCategoryId)?.name ||
    'Science & Technology';

  const latencyPreference: StreamLatencyPreference =
    metadata.youtubeLatencyPreference || 'normal';

  const bitrateGaugePercent = Math.min(100, Math.round((telemetry.bitrateKbps / 8000) * 100));
  const fpsGaugePercent = Math.min(100, Math.round((telemetry.fps / 60) * 100));
  const net = telemetry.networkHealth || {
    rttMs: 0,
    packetLossPercent: 0,
    jitterMs: 0,
    stability: 'offline',
  };

  const apiLogCount = logs.filter(
    (l) => l.level === 'api' || l.message.includes('[API]')
  ).length;
  const errLogCount = logs.filter((l) => l.level === 'warn' || l.level === 'error').length;

  return (
    <div className="h-full flex flex-col overflow-hidden yt-canvas font-sans">
      {/* =====================================================================
          TOP VIEW HEADER: Page Title (20px/24px/600) + Contextual Sub-Tabs (48px height, 2px active bar)
          ===================================================================== */}
      <div className="border-b border-[var(--yt-border)] bg-[var(--yt-bg-surface)] px-[32px] pt-[18px] shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-2">
          <div>
            <h1 className="yt-title-page">
              {controlRoomTab === 'media-queue'
                ? t('studio.title.content')
                : controlRoomTab === 'stream-health'
                  ? t('studio.title.health')
                  : t('studio.title.dashboard')}
            </h1>
            <p className="yt-text-secondary mt-0.5">
              {metadata.title || 'Untitled Broadcast'} • {ytCategoryName}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeLayoutProfile && (
              <div className="flex items-center gap-1.5 rounded-full bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] px-2.5 py-1 text-xs">
                <Layers className="w-3.5 h-3.5 text-[#0066ff]" />
                {onSelectLayoutProfile && layoutProfiles.length > 1 ? (
                  <select
                    aria-label="Active Scene Layout Profile"
                    value={activeLayoutProfile.id}
                    onChange={(e) => onSelectLayoutProfile(e.target.value)}
                    className="bg-transparent text-[var(--yt-text-primary)] font-medium focus:outline-none cursor-pointer"
                  >
                    {layoutProfiles.map((prof) => (
                      <option
                        key={prof.id}
                        value={prof.id}
                        className="bg-[#181818] text-zinc-100"
                      >
                        {prof.aspectRatio} • {prof.name.split('(')[0].trim()}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-[var(--yt-text-primary)] font-medium">
                    {activeLayoutProfile.name}
                  </span>
                )}
                {onUpdateLayoutProfile && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateLayoutProfile({
                        ...activeLayoutProfile,
                        burnOverlaysIntoStream: !(
                          activeLayoutProfile.burnOverlaysIntoStream ?? true
                        ),
                      })
                    }
                    className={`ms-1 px-2 py-0.5 rounded-full text-[11px] font-bold cursor-pointer transition ${
                      isLayoutOverlayActive
                        ? 'bg-[#2BA640]/20 text-[#2BA640] border border-[#2BA640]/40'
                        : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                    }`}
                    title="Toggle burning custom layout, video placement, banner, and real-time chat overlays directly into the outgoing live broadcast stream"
                  >
                    {isLayoutOverlayActive ? t('studio.overlayOn') : t('studio.rawCopy')}
                  </button>
                )}
                {onOpenLayoutDesigner && (
                  <button
                    type="button"
                    onClick={onOpenLayoutDesigner}
                    className="ms-0.5 text-[11px] text-[#0066ff] hover:underline cursor-pointer font-medium"
                  >
                    {t('studio.customize')}
                  </button>
                )}
              </div>
            )}

            {metadata.activeBroadcastId && (
              <div className="hidden xl:flex items-center gap-1.5 yt-badge text-[#2BA640] bg-[#2BA640]/10 border border-[#2BA640]/30 px-3 py-1.5 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#2BA640]" />
                <span>Broadcast ID: {metadata.activeBroadcastId}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => onSelectControlRoomTab('stream-details')}
              className="yt-btn-secondary !text-[13px]"
            >
              <Edit3 className="w-4 h-4 text-[#0066ff]" />
              <span>{t('studio.editDetails')}</span>
            </button>

            <button
              type="button"
              disabled={isSyncing}
              onClick={handleManualSync}
              className="yt-btn-primary bg-[#0066ff] hover:bg-blue-700 text-white !text-[13px] disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? t('studio.syncing') : t('studio.syncMetadata')}</span>
            </button>

            <button
              type="button"
              disabled={!isLive}
              onClick={() => onToggleBrbSlate(!brbActive)}
              className={`yt-btn-secondary !text-[13px] disabled:opacity-40 disabled:cursor-not-allowed ${
                brbActive ? '!bg-[#FF0000] !text-white !border-[#FF0000]' : ''
              }`}
              title="Emergency BRB Intermission Slate"
            >
              <AlertOctagon className="w-4 h-4 text-[#FF0000]" />
              <span className="hidden xl:inline">{brbActive ? t('studio.resumeLive') : t('studio.brbSlate')}</span>
            </button>
          </div>
        </div>

        {/* Contextual Horizontal Sub-Tabs (Underline style, active bar height: 2px, padding: 0 16px, height: 48px) */}
        <div className="flex items-center gap-1 -mb-px overflow-x-auto">
          {(
            [
              {
                id: 'stream-details',
                label: t('studio.tab.stream'),
              },
              {
                id: 'media-queue',
                label: t('studio.tab.uploads', { count: playlist.length }),
              },
              {
                id: 'stream-settings',
                label: t('studio.tab.settings'),
              },
              {
                id: 'stream-health',
                label: t('studio.tab.health', { count: logs.length }),
              },
            ] as const
          ).map((tab) => {
            const active = controlRoomTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectControlRoomTab(tab.id)}
                className={`h-[48px] px-[16px] border-b-2 text-[14px] leading-[20px] font-medium transition-colors cursor-pointer shrink-0 ${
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
          UPPER DECK: YOUTUBE STUDIO LIVE CONTROL ROOM MONITOR & SUMMARY CARD
          ===================================================================== */}
      <div className="border-b border-[var(--yt-border)] bg-[var(--yt-bg-canvas)] px-[32px] py-4 shrink-0">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Left 4 Cols: 16:9 Live Video Preview Monitor + Timecode Bar */}
          <div className="lg:col-span-4 flex flex-col justify-between gap-2">
            <LivePreviewCanvas
              streamState={telemetry.state}
              previewFrame={previewFrame}
              fallbackFrameBase64={telemetry.previewFrameBase64}
              sourceWidth={telemetry.sourceWidth}
              sourceHeight={telemetry.sourceHeight}
              outTimeFormatted={telemetry.outTimeFormatted}
              brbActive={brbActive}
              brbSlateTitle={brbSlateTitle}
              brbSlateSubtitle={brbSlateSubtitle}
            />

            <div className="px-3 py-1.5 rounded-[4px] bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] flex items-center justify-between font-mono text-[11px]">
              <div className="flex items-center gap-2">
                <span className="text-[var(--yt-text-secondary)]">{t('studio.timecode')}:</span>
                <span className="text-[#2BA640] font-bold">{telemetry.outTimeFormatted}</span>
                <span className="text-[var(--yt-text-secondary)]">/</span>
                <span className="text-[var(--yt-text-secondary)]">
                  {formatTotalSeconds(telemetry.totalDurationSec)}
                </span>
              </div>
              <span className="text-[#0066ff] font-bold">
                {n(telemetry.progressPercent.toFixed(1))}%
              </span>
            </div>
          </div>

          {/* Right 8 Cols: YouTube Studio Stream Metadata Summary & Real-Time Mini HUD */}
          <div className="lg:col-span-8 flex flex-col justify-between bg-[var(--yt-bg-surface)] border border-[var(--yt-border-card)] rounded-xl p-5 gap-3">
            {/* Top Row: Stream Title, Category, Privacy, Latency */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--yt-border)] pb-3">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <div className="yt-text-secondary">{t('studio.label.title')}</div>
                    <div className="text-[14px] font-medium text-[var(--yt-text-primary)] truncate mt-0.5">
                      {metadata.title || 'Untitled Broadcast'}
                    </div>
                  </div>
                  <div>
                    <div className="yt-text-secondary">{t('studio.label.category')}</div>
                    <div className="text-[13px] text-[var(--yt-text-primary)] truncate mt-0.5">
                      {ytCategoryName} / {metadata.twitchCategoryName || 'Gaming'}
                    </div>
                  </div>
                  <div>
                    <div className="yt-text-secondary">{t('studio.label.privacyLatency')}</div>
                    <div className="flex items-center gap-2 text-[13px] text-[var(--yt-text-primary)] capitalize mt-0.5">
                      {metadata.visibility === 'private' ? (
                        <Lock className="w-3.5 h-3.5 text-[var(--yt-text-secondary)]" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 text-[#2BA640]" />
                      )}
                      <span>{metadata.visibility}</span>
                      <span className="text-[var(--yt-text-secondary)]">•</span>
                      <span className="text-[#0066ff] text-[12px]">
                        {latencyPreference === 'ultraLow'
                          ? 'Ultra-low'
                          : latencyPreference === 'low'
                            ? 'Low latency'
                            : 'Normal latency'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Row: Compact Telemetry Strip + Dual-Channel Audio VU Meter */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-center">
              <div className="xl:col-span-6 grid grid-cols-4 gap-2">
                <div className="p-2.5 rounded-xl bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)]">
                  <div className="yt-text-secondary">{t('studio.label.bitrate')}</div>
                  <div className="text-[16px] font-semibold text-[#2BA640] font-mono mt-0.5">
                    {n(telemetry.bitrateKbps.toFixed(0))}{' '}
                    <span className="text-[11px] font-normal text-[var(--yt-text-secondary)]">kbps</span>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)]">
                  <div className="yt-text-secondary">{t('studio.label.fps')}</div>
                  <div className="text-[16px] font-semibold text-[#0066ff] font-mono mt-0.5">
                    {n(telemetry.fps.toFixed(1))}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)]">
                  <div className="yt-text-secondary">{t('studio.label.speed')}</div>
                  <div className="text-[16px] font-semibold text-[var(--yt-text-primary)] font-mono mt-0.5">
                    {n(telemetry.speed.toFixed(2))}x
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)]">
                  <div className="yt-text-secondary">{t('studio.label.dropped')}</div>
                  <div
                    className={`text-[16px] font-semibold font-mono mt-0.5 ${
                      telemetry.droppedFrames > 0 ? 'text-[#CC0000]' : 'text-[var(--yt-text-primary)]'
                    }`}
                  >
                    {n(telemetry.droppedFrames)}
                  </div>
                </div>
              </div>

              <div className="xl:col-span-6">
                <AudioVUMeter
                  streamState={telemetry.state}
                  audioLevels={audioLevels}
                  fallbackLeftDb={telemetry.audioVu?.leftDb}
                  fallbackRightDb={telemetry.audioVu?.rightDb}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          MAIN WORK AREA (padding: 24px 32px)
          ===================================================================== */}
      <div className="flex-1 overflow-y-auto px-[32px] py-[24px] min-h-0">
        {/* -------------------------------------------------------------------
            TAB 1: STREAM DETAILS (Metadata & Assets — YouTube Studio Style)
            ------------------------------------------------------------------- */}
        {controlRoomTab === 'stream-details' && (
          <div className="max-w-7xl mx-auto space-y-5">
            {/* Preset Selector & Atomic Sync Action Bar */}
            <div className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Stream Details — YouTube Studio &amp; Twitch Helix Metadata
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Synchronizes title, description, category, tags, privacy, and custom 16:9
                    thumbnail directly before FFmpeg starts.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedPresetId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedPresetId(id);
                    if (id) onLoadPreset(id);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700/80 text-xs text-zinc-200 cursor-pointer"
                >
                  <option value="">Load Preset...</option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>

                {selectedPresetId && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePreset(selectedPresetId);
                      setSelectedPresetId('');
                    }}
                    className="p-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/60 border border-zinc-700/80 text-zinc-300 hover:text-rose-300 cursor-pointer"
                    title="Delete preset"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                <input
                  type="text"
                  value={presetNameInput}
                  onChange={(e) => setPresetNameInput(e.target.value)}
                  placeholder="New preset name..."
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 w-36"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!presetNameInput.trim()) return;
                    onSavePreset(presetNameInput);
                    setPresetNameInput('');
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 text-xs font-medium cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Save Preset</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left 7 Cols: Title, Description (Markdown), and Interactive 16:9 Thumbnail Upload Card */}
              <div className="lg:col-span-7 space-y-5">
                <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
                  {/* Title Input with Live Character Counter (100 max YouTube, 140 max Twitch) */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-zinc-200 uppercase tracking-wide">
                        Title (required)
                      </label>
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            ytLimitExceeded
                              ? 'bg-rose-950/70 border-rose-500/50 text-rose-300'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                          }`}
                        >
                          YouTube: {titleLen}/100
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            twLimitExceeded
                              ? 'bg-rose-950/70 border-rose-500/50 text-rose-300'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                          }`}
                        >
                          Twitch: {titleLen}/140
                        </span>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={metadata.title}
                      onChange={(e) => onUpdateMetadata({ title: e.target.value })}
                      placeholder="Add a title that describes your stream..."
                      className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  {/* Description Editor supporting Markdown Preview */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-zinc-200 uppercase tracking-wide flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Description (Markdown Supported)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setMarkdownPreview((v) => !v)}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border cursor-pointer transition-colors ${
                          markdownPreview
                            ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:text-zinc-100'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{markdownPreview ? 'Edit Raw Markdown' : 'Markdown Preview'}</span>
                      </button>
                    </div>

                    {markdownPreview ? (
                      <div className="min-h-[140px] p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-1">
                        {renderSimpleMarkdown(metadata.description || '_No description entered._')}
                      </div>
                    ) : (
                      <textarea
                        rows={5}
                        value={metadata.description}
                        onChange={(e) => onUpdateMetadata({ description: e.target.value })}
                        placeholder="Tell viewers more about your live broadcast..."
                        className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-200 focus:border-emerald-500 focus:outline-none leading-relaxed font-mono"
                      />
                    )}
                  </div>
                </section>

                {/* Interactive 16:9 Thumbnail Upload Card */}
                <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <ImageIcon className="w-4 h-4 text-purple-400" />
                        <h3 className="text-sm font-semibold text-zinc-100">
                          Thumbnail Upload Card (16:9 Key Art)
                        </h3>
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Upload a picture that represents your stream.{' '}
                        <strong className="text-zinc-200">1280×720 recommended</strong> (16:9
                        aspect ratio, JPG or PNG).
                      </p>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleBrowserThumbnailSelect}
                      className="hidden"
                    />

                    <div className="flex items-center gap-2">
                      {metadata.thumbnailDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateMetadata({
                              thumbnailPath: null,
                              thumbnailDataUrl: null,
                              thumbnailWidth: undefined,
                              thumbnailHeight: undefined,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/50 border border-zinc-700/80 text-xs text-zinc-300 hover:text-rose-300 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleTriggerThumbnailSelect}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 text-xs font-medium cursor-pointer transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-purple-400" />
                        <span>Upload Thumbnail</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                    {/* Interactive 16:9 Drag-and-Drop Zone */}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsThumbDragOver(true);
                      }}
                      onDragLeave={() => setIsThumbDragOver(false)}
                      onDrop={handleThumbnailDrop}
                      onClick={handleTriggerThumbnailSelect}
                      className={`sm:col-span-6 aspect-video rounded-xl border-2 border-dashed overflow-hidden flex items-center justify-center relative cursor-pointer transition-all ${
                        isThumbDragOver
                          ? 'border-emerald-400 bg-emerald-950/20'
                          : metadata.thumbnailDataUrl
                            ? 'border-zinc-700 bg-zinc-950'
                            : 'border-zinc-800 hover:border-zinc-600 bg-zinc-950/80'
                      }`}
                    >
                      {metadata.thumbnailDataUrl ? (
                        <>
                          <img
                            src={metadata.thumbnailDataUrl}
                            alt="Broadcast Thumbnail Preview"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/80 border border-zinc-700 font-mono text-[10px] text-zinc-200">
                            {thumbW > 0 && thumbH > 0 ? `${thumbW}×${thumbH}` : '16:9 PREVIEW'}
                          </div>
                        </>
                      ) : (
                        <div className="text-center p-4 text-zinc-400">
                          <Upload className="w-6 h-6 mx-auto mb-1.5 text-purple-400" />
                          <span className="text-xs font-semibold block text-zinc-200">
                            Drag &amp; drop 16:9 thumbnail or click to browse
                          </span>
                          <span className="text-[11px] text-zinc-400 block mt-0.5">
                            1280×720 recommended (.JPG / .PNG, max 2MB)
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Aspect Ratio Validation & Resolution Indicator */}
                    <div className="sm:col-span-6 space-y-2.5 text-xs">
                      <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400 font-medium">ASPECT RATIO CHECK:</span>
                          {metadata.thumbnailDataUrl ? (
                            is16By9 ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>16:9 Validated</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>Non-16:9 ({thumbW}×{thumbH})</span>
                              </span>
                            )
                          ) : (
                            <span className="text-zinc-400 font-mono">16:9 Standard</span>
                          )}
                        </div>

                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400 font-medium">RESOLUTION:</span>
                          <span className="font-mono text-zinc-200">
                            {thumbW > 0 && thumbH > 0
                              ? `${thumbW}×${thumbH} px`
                              : '1280×720 recommended'}
                          </span>
                        </div>

                        <div className="pt-1 border-t border-zinc-800/80">
                          <span className="text-zinc-400 block mb-0.5">TARGET REST ENDPOINT:</span>
                          <code className="font-mono text-[11px] text-purple-300 break-all">
                            POST /upload/youtube/v3/thumbnails/set?videoId=
                            {metadata.activeBroadcastId || '{broadcastId}'}
                          </code>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              {/* Right 5 Cols: Privacy Dropdown, YouTube Category + Made For Kids, Twitch Category + Tags, and Sync Button */}
              <div className="lg:col-span-5 space-y-5">
                {/* Privacy & YouTube Audience / Category Card */}
                <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2.5">
                    <div className="flex items-center gap-2">
                      <Youtube className="w-4 h-4 text-rose-400" />
                      <h3 className="text-sm font-semibold text-zinc-100">
                        Visibility, Category &amp; COPPA Audience
                      </h3>
                    </div>
                    <span className="text-xs font-mono text-zinc-400">YouTube Studio</span>
                  </div>

                  {/* Privacy Dropdown (Public, Unlisted, Private) */}
                  <div>
                    <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                      Privacy Visibility (<code className="font-mono">status.privacyStatus</code>)
                    </label>
                    <select
                      value={metadata.visibility}
                      onChange={(e) =>
                        onUpdateMetadata({ visibility: e.target.value as StreamVisibility })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-100 cursor-pointer"
                    >
                      <option value="public">Public — Anyone can search for and view</option>
                      <option value="unlisted">
                        Unlisted — Anyone with the link can view
                      </option>
                      <option value="private">Private — Only you and people you choose</option>
                    </select>
                  </div>

                  {/* YouTube Category Selection */}
                  <div>
                    <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                      YouTube Stream Category
                    </label>
                    <select
                      value={metadata.youtubeCategoryId}
                      onChange={(e) => onUpdateMetadata({ youtubeCategoryId: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-100 cursor-pointer"
                    >
                      {YOUTUBE_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} (Category ID: {c.id})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* "Made for kids" Compliance Radio Toggle */}
                  <div>
                    <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                      Audience Compliance (<code className="font-mono">selfDeclaredMadeForKids</code>)
                    </label>
                    <div className="space-y-2">
                      <label className="flex items-center gap-2.5 p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 cursor-pointer text-xs text-zinc-200">
                        <input
                          type="radio"
                          name="madeForKids"
                          checked={!metadata.youtubeMadeForKids}
                          onChange={() => onUpdateMetadata({ youtubeMadeForKids: false })}
                          className="accent-emerald-500"
                        />
                        <span>No, it&apos;s not made for kids (Default)</span>
                      </label>
                      <label className="flex items-center gap-2.5 p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 cursor-pointer text-xs text-zinc-200">
                        <input
                          type="radio"
                          name="madeForKids"
                          checked={metadata.youtubeMadeForKids}
                          onChange={() => onUpdateMetadata({ youtubeMadeForKids: true })}
                          className="accent-emerald-500"
                        />
                        <span>Yes, it&apos;s made for kids</span>
                      </label>
                    </div>
                  </div>
                </section>

                {/* Twitch Category Autocomplete & Tags Card */}
                <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2.5">
                    <div className="flex items-center gap-2">
                      <Tv className="w-4 h-4 text-purple-400" />
                      <h3 className="text-sm font-semibold text-zinc-100">
                        Twitch Category &amp; Stream Tags
                      </h3>
                    </div>
                    <span className="text-xs font-mono text-zinc-400">PATCH /helix/channels</span>
                  </div>

                  <div className="relative">
                    <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                      Twitch Game / Category Search
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={categoryQuery}
                        onFocus={() => handleCategorySearch(categoryQuery)}
                        onChange={(e) => handleCategorySearch(e.target.value)}
                        placeholder="Search Twitch categories..."
                        className="w-full pl-9 pr-8 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-100 focus:border-purple-500 focus:outline-none"
                      />
                      {showCategoryDropdown && (
                        <button
                          type="button"
                          onClick={() => setShowCategoryDropdown(false)}
                          className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-200"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {showCategoryDropdown && categoryResults.length > 0 && (
                      <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg bg-zinc-950 border border-zinc-700 shadow-xl divide-y divide-zinc-800/60">
                        {categoryResults.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              onUpdateMetadata({
                                twitchCategoryId: cat.id,
                                twitchCategoryName: cat.name,
                              });
                              setCategoryQuery(cat.name);
                              setShowCategoryDropdown(false);
                            }}
                            className="w-full px-3.5 py-2 text-left text-[13px] hover:bg-zinc-900 flex items-center justify-between text-zinc-200 cursor-pointer"
                          >
                            <span>{cat.name}</span>
                            <span className="font-mono text-xs text-zinc-400">ID: {cat.id}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Dynamic Tag Chips */}
                  <div>
                    <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                      Stream Tags ({(metadata.twitchTags || []).length}/10)
                    </label>
                    <div className="flex items-center gap-2 mb-2">
                      <div className="relative flex-1">
                        <Hash className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={tagInput}
                          onChange={(e) => setTagInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddTag();
                            }
                          }}
                          placeholder="Add tag chip..."
                          className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleAddTag}
                        className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 text-xs font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-purple-400" />
                        <span>Add</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(metadata.twitchTags || []).map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                        >
                          <span>#{tag}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveTag(tag)}
                            className="text-zinc-400 hover:text-rose-400 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Kick Live Stream Settings & AWS IVS RTMPS Card */}
                <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-3.5">
                  <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2.5">
                    <div className="flex items-center gap-2">
                      <Radio className="w-4 h-4 text-[#53FC18]" />
                      <h3 className="text-sm font-semibold text-zinc-100">
                        Kick Live Stream Details &amp; AWS IVS RTMPS
                      </h3>
                    </div>
                    <a
                      href="https://kick.com/dashboard/settings/stream"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-mono text-[#53FC18] hover:underline"
                    >
                      <span>Kick Dashboard</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-zinc-300 block mb-1">
                        Kick Stream Category
                      </label>
                      <select
                        value={metadata.kickCategoryName || 'Games'}
                        onChange={(e) => onUpdateMetadata({ kickCategoryName: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 cursor-pointer"
                      >
                        {KICK_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-medium text-zinc-300 block mb-1">
                        Stream Language
                      </label>
                      <select
                        value={metadata.kickLanguage || 'English'}
                        onChange={(e) => onUpdateMetadata({ kickLanguage: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 cursor-pointer"
                      >
                        <option value="English">English</option>
                        <option value="Persian">Persian (فارسی)</option>
                        <option value="Spanish">Spanish</option>
                        <option value="Portuguese">Portuguese</option>
                        <option value="German">German</option>
                        <option value="French">French</option>
                        <option value="Turkish">Turkish</option>
                        <option value="Arabic">Arabic</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-zinc-400 bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
                    <span>
                      Max CBR Ingest: <strong className="text-[#53FC18]">8,000 kbps</strong> (1080p60, Keyframe 2s)
                    </span>
                    <label className="flex items-center gap-1.5 text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(metadata.kickMatureContent)}
                        onChange={(e) =>
                          onUpdateMetadata({ kickMatureContent: e.target.checked })
                        }
                        className="accent-[#53FC18] w-3.5 h-3.5"
                      />
                      <span>18+ Mature Stream</span>
                    </label>
                  </div>
                </section>

                {/* Push Metadata Action Card */}
                <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-4 space-y-3">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={handleManualSync}
                    className="w-full py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 text-zinc-950 font-bold text-xs uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-all"
                  >
                    <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>
                      {isSyncing
                        ? 'Synchronizing Metadata & Thumbnail...'
                        : 'Save & Push Metadata to Channels Now'}
                    </span>
                  </button>

                  {syncResult && (
                    <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2 text-xs font-mono">
                      {syncResult.platformResults.map((pr, idx) => (
                        <div key={idx} className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="uppercase text-zinc-300 font-bold shrink-0">
                              {pr.platform} {pr.httpStatus ? `(HTTP ${pr.httpStatus})` : ''}:
                            </span>
                            <span className={pr.ok ? 'text-emerald-400 text-right' : 'text-rose-300 text-right'}>
                              {pr.ok
                                ? `Synced "${pr.syncedTitle}"${pr.broadcastId ? ` (${pr.broadcastId})` : ''}`
                                : pr.warning}
                            </span>
                          </div>
                          {pr.ok && pr.thumbnailWarning && (
                            <div className="text-amber-300 font-sans text-[11px] leading-snug">
                              Thumbnail: {pr.thumbnailWarning}
                            </div>
                          )}
                          {pr.ok && pr.thumbnailUploaded && (
                            <div className="text-emerald-400/80 font-sans text-[11px]">
                              Custom thumbnail uploaded to YouTube.
                            </div>
                          )}
                          {!pr.ok && (pr.platform === 'youtube' || pr.platform === 'twitch') && (
                            <button
                              type="button"
                              onClick={() => onOpenConnectWizard?.(pr.platform as OAuthProvider)}
                              className="w-full py-1.5 px-3 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-sans font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <span>Reconnect {pr.platform === 'youtube' ? 'YouTube' : 'Twitch'} Access Token</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}

        {/* -------------------------------------------------------------------
            TAB 2: STREAM SETTINGS & RTMP INGESTION
            ------------------------------------------------------------------- */}
        {controlRoomTab === 'stream-settings' && (
          <div className="max-w-7xl mx-auto space-y-5">
            {/* Stream Latency, Auto-Start & Auto-Stop Settings */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left 6 Cols: Stream Latency & Broadcast Lifecycle Flags */}
              <section className="lg:col-span-6 bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-sky-400" />
                    <h3 className="text-sm font-semibold text-zinc-100">
                      Stream Latency &amp; Broadcast Lifecycle Controls
                    </h3>
                  </div>
                  <span className="text-xs font-mono text-zinc-400">contentDetails</span>
                </div>

                {/* Stream Latency Selector (Normal, Low, Ultra-low) */}
                <div>
                  <label className="text-xs font-semibold text-zinc-200 uppercase tracking-wide block mb-2">
                    Stream Latency Preference (<code className="font-mono">latencyPreference</code>)
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          id: 'normal',
                          label: 'Normal latency',
                          desc: 'Highest quality & resilience (1080p60/4K)',
                        },
                        {
                          id: 'low',
                          label: 'Low latency',
                          desc: 'Near real-time interaction (~5s buffer)',
                        },
                        {
                          id: 'ultraLow',
                          label: 'Ultra-low latency',
                          desc: 'Sub-2s live Q&A interaction',
                        },
                      ] as const
                    ).map((opt) => {
                      const active = latencyPreference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateMetadata({ youtubeLatencyPreference: opt.id })
                          }
                          className={`p-3 rounded-lg border text-left transition cursor-pointer ${
                            active
                              ? 'bg-emerald-500/12 border-emerald-500/50 text-emerald-300'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.label}</div>
                          <p className="text-[11px] text-zinc-400 mt-1 leading-snug">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Auto-start & Auto-stop Toggles */}
                <div className="space-y-2.5 pt-1">
                  <label className="flex items-center justify-between p-3 rounded-lg bg-zinc-950 border border-zinc-800 cursor-pointer">
                    <div className="pr-3">
                      <span className="text-xs font-semibold text-zinc-100 block">
                        Enable Auto-Start (<code className="font-mono">enableAutoStart</code>)
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Automatically start YouTube broadcast as soon as FFmpeg sends RTMP packets
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={metadata.youtubeAutoStart}
                      onChange={(e) => onUpdateMetadata({ youtubeAutoStart: e.target.checked })}
                      className="accent-emerald-500 w-4 h-4 shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-lg bg-zinc-950 border border-zinc-800 cursor-pointer">
                    <div className="pr-3">
                      <span className="text-xs font-semibold text-zinc-100 block">
                        Enable Auto-Stop (<code className="font-mono">enableAutoStop</code>)
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Automatically end YouTube live stream when LocalStreamer finishes or stops
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={metadata.youtubeAutoStop}
                      onChange={(e) => onUpdateMetadata({ youtubeAutoStop: e.target.checked })}
                      className="accent-emerald-500 w-4 h-4 shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-lg bg-zinc-950 border border-zinc-800 cursor-pointer">
                    <div className="pr-3">
                      <span className="text-xs font-semibold text-zinc-100 block">
                        Atomic Pre-Flight Metadata Sync
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Automatically push metadata, thumbnail &amp; bind stream keys before
                        spawning FFmpeg
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={metadata.enablePreFlightSync}
                      onChange={(e) =>
                        onUpdateMetadata({ enablePreFlightSync: e.target.checked })
                      }
                      className="accent-emerald-500 w-4 h-4 shrink-0"
                    />
                  </label>

                  {/* Post-Stream Power Automation (Auto Sleep / Auto Shut Down) */}
                  {onUpdateSettings && (
                    <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Gauge className="w-3.5 h-3.5 text-[#3EA6FF]" />
                          <span className="text-xs font-semibold text-zinc-100">
                            Platform CBR Bitrate Optimizer (YouTube / Twitch / Kick)
                          </span>
                        </div>
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[#2BA640]">
                          {settings?.videoBitrateKbps || 6000} kbps CBR
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        YouTube supports 8,000–35,000+ kbps, Kick supports up to 8,000 kbps, and
                        Twitch requires 6,000 kbps CBR. Auto-Cap keeps multi-streams within safe
                        Twitch/Kick limits.
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {(
                          [
                            {
                              id: 'multistream-safe',
                              label: 'Multi-Stream (6,000k)',
                              kbps: 6000,
                            },
                            {
                              id: 'twitch-1080p60',
                              label: 'Twitch Max (6,000k)',
                              kbps: 6000,
                            },
                            {
                              id: 'kick-1080p60',
                              label: 'Kick Max (8,000k)',
                              kbps: 8000,
                            },
                            {
                              id: 'youtube-1080p60',
                              label: 'YouTube HD (10,000k)',
                              kbps: 10000,
                            },
                          ] as const
                        ).map((bp) => {
                          const isCurrent =
                            settings?.bitrateProfile === bp.id ||
                            (!settings?.bitrateProfile && settings?.videoBitrateKbps === bp.kbps);
                          return (
                            <button
                              key={bp.id}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  bitrateProfile: bp.id,
                                  videoBitrateKbps: bp.kbps,
                                  keyframeIntervalSec: 2,
                                })
                              }
                              className={`p-2 rounded-lg border text-center transition cursor-pointer text-[11px] font-semibold ${
                                isCurrent
                                  ? 'bg-[#3EA6FF]/15 border-[#3EA6FF] text-[#3EA6FF]'
                                  : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {bp.label}
                            </button>
                          );
                        })}
                      </div>
                      <label className="flex items-center justify-between pt-1 text-[11px] text-zinc-300 cursor-pointer">
                        <span>
                          Auto-cap &amp; transcode videos &gt;8,000 kbps when Twitch or Kick is
                          enabled
                        </span>
                        <input
                          type="checkbox"
                          checked={settings?.enforcePlatformBitrateCap ?? true}
                          onChange={(e) =>
                            onUpdateSettings({ enforcePlatformBitrateCap: e.target.checked })
                          }
                          className="accent-emerald-500 w-3.5 h-3.5"
                        />
                      </label>
                    </div>
                  )}

                  {onUpdateSettings && (
                    <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Power className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-xs font-semibold text-zinc-100">
                            Post-Stream Power Automation (Late-Night Auto Sleep / Shut Down)
                          </span>
                        </div>
                        <select
                          aria-label="Post-Stream Safety Countdown Delay"
                          value={settings?.postStreamDelaySec || 60}
                          onChange={(e) =>
                            onUpdateSettings({ postStreamDelaySec: Number(e.target.value) })
                          }
                          className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-200 font-mono cursor-pointer"
                        >
                          <option value={15}>15s delay</option>
                          <option value={30}>30s delay</option>
                          <option value={60}>60s delay</option>
                          <option value={120}>120s delay</option>
                          <option value={300}>300s delay</option>
                        </select>
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Automatically put your computer to sleep or shut down the OS after a Single
                        or Sequential stream finishes (works on Linux/SteamOS, Windows &amp; macOS).
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
                        {(
                          [
                            { id: 'none', label: 'Keep Awake', icon: Timer },
                            { id: 'sleep', label: 'Auto Sleep', icon: Moon },
                            { id: 'shutdown', label: 'Auto Shut Down', icon: Power },
                            { id: 'quit-app', label: 'Quit App', icon: LogOut },
                          ] as const
                        ).map((opt) => {
                          const active = (settings?.postStreamAction || 'none') === opt.id;
                          const Icon = opt.icon;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  postStreamAction: opt.id as PostStreamPowerAction,
                                })
                              }
                              className={`p-2 rounded-lg border text-left transition cursor-pointer flex items-center gap-1.5 ${
                                active
                                  ? opt.id === 'shutdown'
                                    ? 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                                    : opt.id === 'sleep'
                                      ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                                      : 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                                  : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span className="text-[11px] font-semibold truncate">{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Right 6 Cols: OAuth 2.0 Channel Connections (Google/YouTube & Twitch) */}
              <section className="lg:col-span-6 bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-sm font-semibold text-zinc-100">
                      OAuth 2.0 Channel Authorization (Loopback 127.0.0.1:
                      {oauthCredentials.loopbackPort || 8989})
                    </h3>
                  </div>
                  <span className="text-xs font-mono text-emerald-400">safeStorage Vault</span>
                </div>

                {lastAuthUrl && (
                  <div className="p-3 rounded-lg bg-zinc-950 border border-sky-500/40 flex items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-200">
                      Waiting for browser OAuth consent callback...
                    </span>
                    <a
                      href={lastAuthUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-sky-300 font-medium"
                    >
                      <span>Open Consent URL</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                {/* YouTube OAuth Connection Row */}
                <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-rose-400">
                      <Youtube className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-zinc-100">
                          {accounts.youtube?.connected
                            ? accounts.youtube.displayName
                            : 'YouTube Live Data API v3'}
                        </span>
                        <span
                          className={`w-2 h-2 rounded-full ${
                            accounts.youtube?.connected ? 'bg-emerald-500' : 'bg-zinc-600'
                          }`}
                        />
                      </div>
                      <span className="text-[11px] text-zinc-400 font-mono">
                        {accounts.youtube?.connected
                          ? `${accounts.youtube.handle} • ${accounts.youtube.subscriberOrFollowerCount}`
                          : 'Scopes: youtube, youtube.force-ssl, youtube.upload'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {accounts.youtube?.connected ? (
                      <>
                        {onOpenConnectWizard && (
                          <button
                            type="button"
                            onClick={() => onOpenConnectWizard('youtube')}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs text-emerald-300 font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Switch Channel</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRefreshOAuth('youtube')}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-200 flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              refreshingProvider === 'youtube' ? 'animate-spin text-emerald-400' : ''
                            }`}
                          />
                          <span>Refresh</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDisconnectOAuth('youtube')}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/50 border border-zinc-700 text-xs text-zinc-300 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                          <span>Disconnect</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={connectingProvider === 'youtube'}
                        onClick={() =>
                          onOpenConnectWizard
                            ? onOpenConnectWizard('youtube')
                            : handleConnectOAuth('youtube')
                        }
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-zinc-950 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Connect YouTube Channel</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Twitch OAuth Connection Row */}
                <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-purple-400">
                      <Tv className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-zinc-100">
                          {accounts.twitch?.connected
                            ? accounts.twitch.displayName
                            : 'Twitch Helix API'}
                        </span>
                        <span
                          className={`w-2 h-2 rounded-full ${
                            accounts.twitch?.connected ? 'bg-emerald-500' : 'bg-zinc-600'
                          }`}
                        />
                      </div>
                      <span className="text-[11px] text-zinc-400 font-mono">
                        {accounts.twitch?.connected
                          ? `${accounts.twitch.handle} • ${accounts.twitch.subscriberOrFollowerCount}`
                          : 'Scopes: channel:manage:broadcast, channel:read:stream_key'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {accounts.twitch?.connected ? (
                      <>
                        {onOpenConnectWizard && (
                          <button
                            type="button"
                            onClick={() => onOpenConnectWizard('twitch')}
                            className="px-2.5 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/40 text-xs text-purple-300 font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Switch Channel</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRefreshOAuth('twitch')}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-200 flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              refreshingProvider === 'twitch' ? 'animate-spin text-emerald-400' : ''
                            }`}
                          />
                          <span>Refresh</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDisconnectOAuth('twitch')}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/50 border border-zinc-700 text-xs text-zinc-300 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                          <span>Disconnect</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={connectingProvider === 'twitch'}
                        onClick={() =>
                          onOpenConnectWizard
                            ? onOpenConnectWizard('twitch')
                            : handleConnectOAuth('twitch')
                        }
                        className="px-3.5 py-1.5 rounded-lg bg-purple-500 hover:bg-purple-400 text-xs font-bold text-zinc-950 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Connect Twitch Channel</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Collapsible Developer Client Credentials Override */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setDevDrawerOpen((v) => !v)}
                    className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    {devDrawerOpen ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    <span>Configure Custom OAuth 2.0 Client ID / Secret Overrides</span>
                  </button>

                  {devDrawerOpen && (
                    <div className="mt-2.5 p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] text-zinc-400 block mb-1">
                          Google Client ID
                        </label>
                        <input
                          type="text"
                          value={oauthCredentials.youtubeClientId}
                          onChange={(e) =>
                            onUpdateCredentials({ youtubeClientId: e.target.value })
                          }
                          placeholder="xxxx.apps.googleusercontent.com"
                          className="w-full px-2.5 py-1.5 rounded bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-zinc-400 block mb-1">
                          Google Client Secret
                        </label>
                        <input
                          type={showSecrets ? 'text' : 'password'}
                          value={oauthCredentials.youtubeClientSecret}
                          onChange={(e) =>
                            onUpdateCredentials({ youtubeClientSecret: e.target.value })
                          }
                          placeholder="GOCSPX-..."
                          className="w-full px-2.5 py-1.5 rounded bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-zinc-400 block mb-1">
                          Twitch Client ID
                        </label>
                        <input
                          type="text"
                          value={oauthCredentials.twitchClientId}
                          onChange={(e) =>
                            onUpdateCredentials({ twitchClientId: e.target.value })
                          }
                          placeholder="Twitch Client ID"
                          className="w-full px-2.5 py-1.5 rounded bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] text-zinc-400">Twitch Client Secret</label>
                          <button
                            type="button"
                            onClick={() => setShowSecrets((v) => !v)}
                            className="text-[10px] text-sky-400 cursor-pointer"
                          >
                            {showSecrets ? 'Hide' : 'Show'}
                          </button>
                        </div>
                        <input
                          type={showSecrets ? 'text' : 'password'}
                          value={oauthCredentials.twitchClientSecret}
                          onChange={(e) =>
                            onUpdateCredentials({ twitchClientSecret: e.target.value })
                          }
                          placeholder="Twitch Secret"
                          className="w-full px-2.5 py-1.5 rounded bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* RTMP Stream Keys & Ingestion Endpoints Card (with Reveal & Copy) */}
            <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Server className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-sm font-semibold text-zinc-100">
                      RTMP Ingestion URLs &amp; Stream Keys (Auto-Fetched or Manual)
                    </h3>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Stream keys are masked by default. Click the eye icon to reveal or copy icon to
                    copy to clipboard.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onAddCustomDestination}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Add Custom RTMP Target</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {destinations.map((dest) => {
                  const revealed = Boolean(revealedKeys[dest.id]);
                  const copied = copiedKeyId === dest.id;
                  return (
                    <div
                      key={dest.id}
                      className="p-4 rounded-lg bg-zinc-950/90 border border-zinc-800/90 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={dest.enabled}
                            onChange={(e) =>
                              onUpdateDestination(dest.id, { enabled: e.target.checked })
                            }
                            className="accent-emerald-500 w-4 h-4 cursor-pointer"
                          />
                          <span className="text-sm font-semibold text-zinc-100">{dest.name}</span>
                          <span className="font-mono text-[11px] uppercase px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                            {dest.platform}
                          </span>
                        </div>

                        {dest.platform === 'custom' && (
                          <button
                            type="button"
                            onClick={() => onRemoveDestination(dest.id)}
                            className="text-zinc-400 hover:text-rose-400 p-1 rounded cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-medium text-zinc-300">
                            Stream URL (RTMP/RTMPS Ingestion Server)
                          </label>
                          {dest.platform === 'twitch' && (
                            <select
                              aria-label="Twitch Regional Ingest Server"
                              value={dest.rtmpUrl}
                              onChange={(e) =>
                                onUpdateDestination(dest.id, { rtmpUrl: e.target.value })
                              }
                              className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[11px] text-purple-300 cursor-pointer"
                            >
                              {TWITCH_INGEST_PRESETS.map((ing) => (
                                <option key={ing.url} value={ing.url}>
                                  {ing.label}
                                </option>
                              ))}
                            </select>
                          )}
                          {dest.platform === 'kick' && (
                            <a
                              href="https://kick.com/dashboard/settings/stream"
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[#53FC18] hover:underline"
                            >
                              <span>Get Kick RTMPS URL &amp; Key</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {dest.platform === 'instagram' && (
                            <a
                              href="https://www.instagram.com/"
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[#E1306C] hover:underline"
                            >
                              <span>Instagram Live Producer (9:16 RTMPS)</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {dest.platform === 'steam' && (
                            <a
                              href="https://steamcommunity.com/broadcast/upload"
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[#1A9FFF] hover:underline"
                            >
                              <span>Get Steam RTMP Upload Token</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <input
                          type="text"
                          value={dest.rtmpUrl}
                          onChange={(e) =>
                            onUpdateDestination(dest.id, { rtmpUrl: e.target.value })
                          }
                          placeholder={
                            dest.platform === 'kick'
                              ? 'rtmps://fa723fc1b171.global-contribute.live-video.net/app'
                              : 'rtmp://...'
                          }
                          className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-medium text-zinc-300 block mb-1">
                          Stream Key (Paste or Auto-Bound via OAuth)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type={revealed ? 'text' : 'password'}
                            value={dest.streamKey}
                            onChange={(e) =>
                              onUpdateDestination(dest.id, { streamKey: e.target.value })
                            }
                            placeholder="Paste stream key or connect OAuth..."
                            className="flex-1 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedKeys((prev) => ({ ...prev, [dest.id]: !prev[dest.id] }))
                            }
                            className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                            title={revealed ? 'Mask stream key' : 'Reveal stream key'}
                          >
                            {revealed ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyStreamKey(dest.id, dest.streamKey)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-200 flex items-center gap-1 cursor-pointer"
                            title="Copy stream key"
                          >
                            {copied ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span className="text-emerald-300">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Generated FFmpeg Command Preview */}
              <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-1.5 font-mono">
                <div className="text-[11px] text-zinc-400 uppercase font-semibold">
                  Generated FFmpeg Tee-Muxer Pipeline Command Preview:
                </div>
                <div className="text-xs text-emerald-300 break-all select-all">
                  {commandPreview}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* -------------------------------------------------------------------
            TAB 3: MEDIA QUEUE & ASSET MANAGER
            ------------------------------------------------------------------- */}
        {controlRoomTab === 'media-queue' && (
          <div className="max-w-7xl mx-auto">
            <PlaylistManager
              playlist={playlist}
              playlistMode={playlistMode}
              bufferGuard={bufferGuard}
              telemetry={telemetry}
              isProbing={isProbing}
              visibility={metadata.visibility}
              onAddViaDialog={onAddViaDialog}
              onDropFiles={onDropFiles}
              onAddByPath={onAddByPath}
              onInspectRemoteUrl={onInspectRemoteUrl}
              onImportRemoteMedia={onImportRemoteMedia}
              remoteImportProgress={remoteImportProgress}
              onReorder={onReorder}
              onRemove={onRemove}
              onChangeMode={onChangeMode}
              onToggleBufferGuard={onToggleBufferGuard}
              onEditStreamDetails={() => onSelectControlRoomTab('stream-details')}
              onOpenLogs={() => onSelectControlRoomTab('stream-health')}
            />
          </div>
        )}

        {/* -------------------------------------------------------------------
            TAB 4: STREAM HEALTH & REAL-TIME TELEMETRY
            ------------------------------------------------------------------- */}
        {controlRoomTab === 'stream-health' && (
          <div className="max-w-7xl mx-auto space-y-4">
            {/* Real-Time Metrics Grid + Network Telemetry */}
            <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-4 space-y-4 font-mono">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                    Stream Health &amp; Real-Time FFmpeg Telemetry Metrics
                  </h3>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <span className="text-zinc-400">
                    RTT: <strong className="text-zinc-100">{isLive ? `${net.rttMs} ms` : '--'}</strong>
                  </span>
                  <span className="text-zinc-400">
                    JITTER:{' '}
                    <strong className="text-zinc-100">{isLive ? `${net.jitterMs} ms` : '--'}</strong>
                  </span>
                  <span className="text-zinc-400">
                    LOSS:{' '}
                    <strong
                      className={net.packetLossPercent > 0 ? 'text-rose-400' : 'text-emerald-300'}
                    >
                      {isLive ? `${net.packetLossPercent.toFixed(1)}%` : '0.0%'}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span>VIDEO/AUDIO BITRATE</span>
                    <Zap className="w-3.5 h-3.5 text-emerald-400" />
                  </div>
                  <div className="text-lg font-bold text-emerald-300">
                    {telemetry.bitrateKbps.toFixed(0)}{' '}
                    <span className="text-xs font-normal text-zinc-400">kbps</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-300"
                      style={{ width: `${bitrateGaugePercent}%` }}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span>FRAME RATE (FPS)</span>
                    <Gauge className="w-3.5 h-3.5 text-sky-400" />
                  </div>
                  <div className="text-lg font-bold text-sky-300">
                    {telemetry.fps.toFixed(1)}{' '}
                    <span className="text-xs font-normal text-zinc-400">fps</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-400 transition-all duration-300"
                      style={{ width: `${fpsGaugePercent}%` }}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span>ENCODING SPEED</span>
                    <Activity className="w-3.5 h-3.5 text-purple-400" />
                  </div>
                  <div className="text-lg font-bold text-purple-300">
                    {telemetry.speed.toFixed(2)}x
                  </div>
                  <div className="mt-1.5 text-[11px] text-zinc-400">
                    TOTAL FRAMES: <span className="text-zinc-200">{telemetry.frame}</span>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span>DROPPED FRAMES</span>
                    <Layers className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                  <div
                    className={`text-lg font-bold ${
                      telemetry.droppedFrames > 0 ? 'text-rose-400' : 'text-zinc-100'
                    }`}
                  >
                    {telemetry.droppedFrames}
                  </div>
                  <div className="mt-1.5 text-[11px] text-zinc-400">
                    PIPELINE: <span className="text-emerald-400">FLV TEE MUXER</span>
                  </div>
                </div>
              </div>

              {/* Per-Destination Status Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {destinations.map((dest) => {
                  const dotColor =
                    dest.status === 'active'
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                      : dest.status === 'connecting'
                        ? 'bg-amber-400 animate-pulse'
                        : dest.status === 'dropped'
                          ? 'bg-rose-500'
                          : 'bg-zinc-600';
                  return (
                    <div
                      key={dest.id}
                      className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                        <span className="truncate text-zinc-200 font-medium">{dest.name}</span>
                      </div>
                      <span className="text-[10px] uppercase text-zinc-400">
                        {dest.enabled ? dest.status : 'OFF'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Terminal Logs Drawer with Severity Filters (ALL, FFMPEG, API, ERRORS) */}
            <section className="bg-[#080a0f] border border-zinc-800/90 rounded-xl flex flex-col overflow-hidden font-mono h-[360px]">
              <div className="px-4 py-2.5 bg-[#0b0e15] border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                    Diagnostic Terminal &amp; API Log Drawer
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                    {filteredLogs.length} EVENTS
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {(
                    [
                      { id: 'ALL', label: `ALL (${logs.length})` },
                      { id: 'FFMPEG', label: 'FFMPEG' },
                      { id: 'API', label: `API (${apiLogCount})` },
                      { id: 'ERRORS', label: `ERRORS (${errLogCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setLogFilter(f.id)}
                      className={`px-2.5 py-1 rounded uppercase border cursor-pointer font-semibold ${
                        logFilter === f.id
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setAutoScroll((v) => !v)}
                    className={`ml-1 px-2.5 py-1 rounded border cursor-pointer ${
                      autoScroll
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    Auto-Scroll: {autoScroll ? 'ON' : 'OFF'}
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyLogs}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                  >
                    {copiedLogs ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedLogs ? 'Copied' : 'Copy'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onClearLogs}
                    className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                    title="Clear log buffer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 p-3.5 overflow-y-auto space-y-1 text-xs leading-relaxed select-text">
                {filteredLogs.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-zinc-400 py-10">
                    <Terminal className="w-7 h-7 mb-2 text-zinc-600" />
                    <p>No log entries match filter [{logFilter}].</p>
                  </div>
                ) : (
                  filteredLogs.map((entry) => {
                    const colorClass =
                      entry.level === 'error'
                        ? 'text-rose-400'
                        : entry.level === 'warn'
                          ? 'text-amber-300'
                          : entry.level === 'api'
                            ? 'text-purple-300 font-semibold'
                            : entry.level === 'cmd'
                              ? 'text-emerald-300 font-semibold'
                              : entry.level === 'info'
                                ? 'text-sky-300'
                                : 'text-zinc-300';

                    return (
                      <div
                        key={entry.id}
                        className="flex items-start gap-2 hover:bg-zinc-900/50 px-1.5 py-0.5 rounded"
                      >
                        <span className="text-zinc-500 shrink-0">[{entry.timestamp}]</span>
                        <span
                          className={`text-[10px] uppercase px-1.5 rounded shrink-0 mt-0.5 ${
                            entry.level === 'api'
                              ? 'bg-purple-950/80 border border-purple-500/40 text-purple-300'
                              : 'bg-zinc-900 text-zinc-400'
                          }`}
                        >
                          {entry.level}
                        </span>
                        <span className={`break-all ${colorClass}`}>{entry.message}</span>
                      </div>
                    );
                  })
                )}
                <div ref={terminalEndRef} />
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
