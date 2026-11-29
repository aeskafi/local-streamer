import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Edit3,
  Eye,
  Film,
  Filter,
  FolderOpen,
  Globe,
  HardDrive,
  Link2,
  Loader2,
  Lock,
  MessageSquareText,
  MoreVertical,
  Plus,
  Repeat,
  Repeat1,
  StepForward,
  Trash2,
  UploadCloud,
  X,
  Youtube,
} from 'lucide-react';
import {
  InspectRemoteUrlResult,
  MediaItem,
  PlaylistMode,
  RemoteMediaImportProgress,
  StreamVisibility,
  TelemetrySnapshot,
} from '../types/ipc';
import { RemoteUrlImportModal } from './RemoteUrlImportModal';

interface PlaylistManagerProps {
  playlist: MediaItem[];
  playlistMode: PlaylistMode;
  bufferGuard?: boolean;
  telemetry: TelemetrySnapshot;
  isProbing?: boolean;
  visibility?: StreamVisibility;
  onAddViaDialog: () => void;
  onDropFiles: (files: FileList | File[]) => void;
  onAddByPath: (filePath: string) => void;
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
  onToggleBufferGuard?: (enabled: boolean) => void;
  onEditStreamDetails?: () => void;
  onOpenAnalytics?: () => void;
  onOpenLogs?: () => void;
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '00:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export const PlaylistManager: React.FC<PlaylistManagerProps> = ({
  playlist,
  playlistMode,
  bufferGuard = false,
  telemetry,
  isProbing = false,
  visibility = 'public',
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
  onEditStreamDetails,
  onOpenAnalytics,
  onOpenLogs,
}) => {
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [showPathInput, setShowPathInput] = useState(false);
  const [showRemoteModal, setShowRemoteModal] = useState(false);
  const [manualPath, setManualPath] = useState('');
  const [filterText, setFilterText] = useState('');
  const [codecChipFilter, setCodecChipFilter] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePrimaryBrowseClick = () => {
    if (window.streamerAPI) {
      onAddViaDialog();
    } else if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    } else {
      onAddViaDialog();
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onDropFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleAddManualPath = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualPath.trim()) return;
    onAddByPath(manualPath.trim());
    setManualPath('');
    setShowPathInput(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFiles(e.dataTransfer.files);
    }
  };

  const totalQueueDuration = playlist.reduce((acc, item) => acc + (item.durationSec || 0), 0);

  const filteredPlaylist = playlist.filter((item) => {
    const matchesSearch =
      !filterText.trim() ||
      item.name.toLowerCase().includes(filterText.toLowerCase()) ||
      item.path.toLowerCase().includes(filterText.toLowerCase()) ||
      item.videoCodec.toLowerCase().includes(filterText.toLowerCase());
    const matchesCodec =
      !codecChipFilter ||
      item.videoCodec.toLowerCase().includes(codecChipFilter.toLowerCase());
    return matchesSearch && matchesCodec;
  });

  const VisibilityIcon =
    visibility === 'private' ? Lock : visibility === 'unlisted' ? Link2 : Eye;
  const visibilityColor =
    visibility === 'public'
      ? 'text-[#2BA640]'
      : visibility === 'unlisted'
        ? 'text-[#3EA6FF]'
        : 'text-[var(--yt-text-secondary)]';

  return (
    <section
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`bg-[var(--yt-bg-surface)] border border-[var(--yt-border-card)] rounded-[8px] flex flex-col overflow-hidden transition-colors ${
        isDraggingOver ? 'ring-2 ring-[#3EA6FF]' : ''
      }`}
    >
      {/* Hidden Native File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,.mp4,.mkv,.mov,.flv,.ts,.webm,.avi,.m4v"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* =====================================================================
          TOP HEADER BAR: Title + Playback Mode Pills + Upload Action Buttons
          ===================================================================== */}
      <div className="px-6 py-4 border-b border-[var(--yt-border)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="yt-title-section">Channel content — Broadcast media queue</h2>
          <p className="yt-text-secondary mt-0.5">
            {playlist.length} {playlist.length === 1 ? 'video' : 'videos'} queued • Total runtime{' '}
            {formatDuration(totalQueueDuration)} • Inspected via local FFprobe
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Playback Mode Pills */}
          <div className="flex items-center rounded-[18px] bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] p-0.5">
            {(
              [
                { id: 'single', label: 'Single', icon: Repeat1 },
                { id: 'sequential', label: 'Sequential', icon: StepForward },
                { id: 'loop', label: '24/7 Loop', icon: Repeat },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = playlistMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  className={`h-[30px] px-3 rounded-[16px] text-[12px] font-medium flex items-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'bg-[#3EA6FF] text-[#0D0D0D] font-semibold'
                      : 'text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {/* Pipeline Copy vs Buffer Guard Chip */}
          {onToggleBufferGuard && (
            <button
              type="button"
              onClick={() => onToggleBufferGuard(!bufferGuard)}
              className={`h-[36px] px-4 rounded-[18px] border text-[12px] font-medium transition cursor-pointer ${
                bufferGuard && playlistMode !== 'loop'
                  ? 'border-[#3EA6FF] text-[#3EA6FF] bg-[#3EA6FF]/10'
                  : 'border-[var(--yt-border)] text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)]'
              }`}
              title="Toggle +3s Pre/Post Buffer Guard for short clips (<2 min)"
            >
              {bufferGuard && playlistMode !== 'loop'
                ? 'Pipeline: +3s Guard'
                : 'Pipeline: Direct Copy (-c:v copy)'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPathInput((v) => !v)}
            className="yt-btn-secondary !text-[13px]"
            title="Add video by absolute filesystem path"
          >
            <HardDrive className="w-4 h-4 text-[#3EA6FF]" />
            <span>Add Path</span>
          </button>

          {onInspectRemoteUrl && onImportRemoteMedia && (
            <button
              type="button"
              disabled={isProbing}
              onClick={() => setShowRemoteModal(true)}
              className="yt-btn-secondary !text-[13px] disabled:opacity-50"
              title="Add YouTube video, YouTube playlist, or direct video URL"
            >
              <Youtube className="w-4 h-4 text-[#FF0000]" />
              <span>Add URL / YouTube</span>
            </button>
          )}

          <button
            type="button"
            disabled={isProbing}
            onClick={handlePrimaryBrowseClick}
            className="yt-btn-primary bg-[#3EA6FF] hover:bg-[#3EA6FF]/90 text-[#0D0D0D] !text-[13px] disabled:opacity-50"
          >
            {isProbing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FolderOpen className="w-4 h-4" />
            )}
            <span>{isProbing ? 'Probing...' : 'Select files'}</span>
          </button>
        </div>
      </div>

      {/* Optional Direct Filesystem Path Input */}
      {showPathInput && (
        <form
          onSubmit={handleAddManualPath}
          className="px-6 py-3 bg-[var(--yt-bg-canvas)] border-b border-[var(--yt-border)] flex items-center gap-3"
        >
          <input
            type="text"
            value={manualPath}
            onChange={(e) => setManualPath(e.target.value)}
            placeholder="/absolute/path/to/video.mp4"
            className="flex-1 yt-input px-3 py-2"
          />
          <button
            type="submit"
            className="yt-btn-primary bg-[#3EA6FF] text-[#0D0D0D] !text-[13px]"
          >
            <Plus className="w-4 h-4" />
            <span>Add video</span>
          </button>
        </form>
      )}

      {/* =====================================================================
          4. CORE COMPONENT SPEC: STICKY FILTER BAR (height: 48px)
          Filter icon + search input + active filter chips (border-radius: 16px, padding: 4px 12px, font-size: 12px)
          ===================================================================== */}
      <div
        className="h-[48px] px-6 border-b border-[var(--yt-border)] bg-[var(--yt-bg-surface)] flex items-center gap-3 sticky top-0 z-10"
        style={{ height: 48 }}
      >
        <Filter className="w-4 h-4 text-[var(--yt-text-secondary)] shrink-0" />
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter"
          className="bg-transparent border-none outline-none text-[13px] text-[var(--yt-text-primary)] placeholder:text-[var(--yt-text-secondary)] w-48"
        />

        {/* Active Filter Chips (border-radius: 16px, padding: 4px 12px, font-size: 12px) */}
        <div className="flex items-center gap-2 overflow-x-auto">
          <span className="rounded-[16px] px-[12px] py-[4px] text-[12px] font-medium bg-[var(--yt-active-item)] text-[var(--yt-text-primary)] flex items-center gap-1.5 shrink-0">
            <span>Mode: {playlistMode.toUpperCase()}</span>
          </span>

          {codecChipFilter ? (
            <button
              type="button"
              onClick={() => setCodecChipFilter(null)}
              className="rounded-[16px] px-[12px] py-[4px] text-[12px] font-medium bg-[#3EA6FF]/15 text-[#3EA6FF] border border-[#3EA6FF]/40 flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>Codec: {codecChipFilter.toUpperCase()}</span>
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCodecChipFilter('h264')}
              className="rounded-[16px] px-[12px] py-[4px] text-[12px] text-[var(--yt-text-secondary)] hover:bg-[var(--yt-row-hover)] border border-[var(--yt-border)] cursor-pointer shrink-0"
            >
              + H.264 Filter
            </button>
          )}

          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              className="rounded-[16px] px-[12px] py-[4px] text-[12px] font-medium bg-[var(--yt-active-item)] text-[var(--yt-text-primary)] flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>Query: &ldquo;{filterText}&rdquo;</span>
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* =====================================================================
          4. CORE COMPONENT SPEC: YOUTUBE STUDIO DATA TABLE
          Header: height 48px, 12px medium weight, subtle border-bottom
          Rows: min-height 72px, 100x56px 16:9 thumbnail w/ timestamp badge,
                13px semi-bold title, 12px muted description, hover action bar
          ===================================================================== */}
      {playlist.length === 0 ? (
        <div
          onClick={handlePrimaryBrowseClick}
          className="m-6 border border-dashed border-[var(--yt-border)] hover:border-[#3EA6FF] rounded-[8px] py-12 px-6 text-center cursor-pointer transition group"
        >
          <div className="w-16 h-16 rounded-full bg-[var(--yt-bg-canvas)] flex items-center justify-center mx-auto mb-3 text-[var(--yt-text-secondary)] group-hover:text-[#3EA6FF] transition">
            <UploadCloud className="w-8 h-8" />
          </div>
          <p className="text-[15px] font-medium text-[var(--yt-text-primary)]">
            Drag and drop video files to queue
          </p>
          <p className="yt-text-secondary mt-1">
            Your videos remain 100% local until you start your RTMP broadcast.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              className="yt-btn-primary bg-[#3EA6FF] text-[#0D0D0D]"
            >
              SELECT FILES
            </button>
            {onInspectRemoteUrl && onImportRemoteMedia && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowRemoteModal(true);
                }}
                className="yt-btn-secondary !text-[13px]"
              >
                <Youtube className="w-4 h-4 text-[#FF0000]" />
                <span>ADD YOUTUBE / VIDEO URL</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          {/* Table Header (height: 48px, font-size: 12px, medium weight, subtle border-bottom) */}
          <div
            className="h-[48px] px-6 border-b border-[var(--yt-border)] grid grid-cols-12 items-center text-[12px] font-medium text-[var(--yt-text-secondary)] select-none min-w-[780px]"
            style={{ height: 48 }}
          >
            <div className="col-span-5">Video</div>
            <div className="col-span-2">Visibility</div>
            <div className="col-span-2">Resolution &amp; Codec</div>
            <div className="col-span-2">Bitrate &amp; Size</div>
            <div className="col-span-1 text-right">Order</div>
          </div>

          {/* Table Rows (min-height: 72px) */}
          <div className="divide-y divide-[var(--yt-border)] min-w-[780px]">
            {filteredPlaylist.map((item) => {
              const idx = playlist.findIndex((p) => p.id === item.id);
              const isCurrentlyStreaming =
                (telemetry.state === 'live' || telemetry.state === 'starting') &&
                telemetry.currentFileIndex === idx;

              return (
                <div
                  key={item.id}
                  className={`min-h-[72px] px-6 py-2.5 grid grid-cols-12 items-center yt-row-hover transition-colors group ${
                    isCurrentlyStreaming ? 'bg-[#2BA640]/10' : ''
                  }`}
                  style={{ minHeight: 72 }}
                >
                  {/* Column 1 (5 cols): 100x56px 16:9 Thumbnail + Title (13px semi-bold) + Description/Hover Action Tray */}
                  <div className="col-span-5 flex items-center gap-4 min-w-0 pr-4">
                    {/* 100x56px 16:9 Thumbnail with Timestamp Badge overlaid on bottom-right */}
                    <div
                      className="w-[100px] h-[56px] rounded-[4px] bg-[#161616] border border-[var(--yt-border)] relative overflow-hidden shrink-0 flex items-center justify-center"
                      style={{ width: 100, height: 56 }}
                    >
                      {item.thumbnailUrl ? (
                        <img
                          src={item.thumbnailUrl}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Film
                          className={`w-5 h-5 ${
                            isCurrentlyStreaming
                              ? 'text-[#FF0000] animate-pulse'
                              : 'text-[var(--yt-text-secondary)]'
                          }`}
                        />
                      )}
                      {item.sourceType && item.sourceType !== 'local' && (
                        <span
                          className={`absolute top-1 left-1 px-1 py-0.5 rounded-[2px] text-[9px] font-bold uppercase leading-none ${
                            item.sourceType === 'youtube'
                              ? 'bg-[#FF0000] text-white'
                              : 'bg-[#3EA6FF] text-[#0D0D0D]'
                          }`}
                        >
                          {item.sourceType === 'youtube' ? 'YT' : 'URL'}
                        </span>
                      )}
                      {isCurrentlyStreaming && (
                        <span className="absolute top-1 left-1 px-1.5 py-0.2 rounded-[2px] bg-[#FF0000] text-white text-[9px] font-bold uppercase">
                          LIVE
                        </span>
                      )}
                      <span
                        className="absolute bottom-1 right-1 px-1 py-0.2 rounded-[2px] text-white font-mono text-[10px] leading-[13px] font-medium"
                        style={{ backgroundColor: 'rgba(0, 0, 0, 0.8)' }}
                      >
                        {formatDuration(item.durationSec)}
                      </span>
                    </div>

                    {/* Title (13px semi-bold, 2-line clamp) + Muted Path OR Hover Action Toolbar */}
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] leading-[18px] font-semibold text-[var(--yt-text-primary)] line-clamp-2">
                        {item.name}
                      </div>

                      {/* Default Secondary Metadata (hidden on row hover) */}
                      <div
                        className="text-[12px] leading-[16px] text-[var(--yt-text-secondary)] truncate mt-0.5 group-hover:hidden"
                        title={item.path}
                      >
                        {item.path}
                      </div>

                      {/* Hover Action Bar: Edit, Analytics, Comments/Logs, Options (Remove) */}
                      <div className="hidden group-hover:flex items-center gap-1 mt-1 -ml-1.5">
                        <button
                          type="button"
                          onClick={onEditStreamDetails}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] hover:bg-[var(--yt-active-item)] cursor-pointer"
                          title="Details (Edit Broadcast Metadata)"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={onOpenAnalytics}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] hover:bg-[var(--yt-active-item)] cursor-pointer"
                          title="Analytics"
                        >
                          <BarChart3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={onOpenLogs}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] hover:bg-[var(--yt-active-item)] cursor-pointer"
                          title="Comments & Diagnostic Logs"
                        >
                          <MessageSquareText className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(item.id)}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--yt-text-secondary)] hover:text-[#CC0000] hover:bg-[var(--yt-active-item)] cursor-pointer"
                          title="Remove from queue"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Column 2 (2 cols): Visibility Status Indicator (Public / Unlisted / Private with icons) */}
                  <div className="col-span-2 flex items-center gap-2 text-[13px] text-[var(--yt-text-primary)] capitalize">
                    <VisibilityIcon className={`w-4 h-4 shrink-0 ${visibilityColor}`} />
                    <span>{visibility}</span>
                  </div>

                  {/* Column 3 (2 cols): Resolution & Video/Audio Codec */}
                  <div className="col-span-2">
                    <div className="text-[13px] text-[var(--yt-text-primary)]">
                      {item.width > 0 ? `${item.width}×${item.height}` : '1920×1080'}{' '}
                      <span className="text-[var(--yt-text-secondary)]">({item.fps} fps)</span>
                    </div>
                    <div className="text-[12px] text-[var(--yt-text-secondary)] font-mono">
                      {item.videoCodec.toUpperCase()} / {item.audioCodec.toUpperCase()}
                    </div>
                  </div>

                  {/* Column 4 (2 cols): Bitrate & File Size */}
                  <div className="col-span-2">
                    <div className="text-[13px] text-[var(--yt-text-primary)] font-mono">
                      {item.bitrateKbps > 0 ? `${item.bitrateKbps} kbps` : 'Direct Copy'}
                    </div>
                    <div className="text-[12px] text-[var(--yt-text-secondary)]">
                      {formatFileSize(item.sizeBytes)}
                    </div>
                  </div>

                  {/* Column 5 (1 col): Reorder & Options */}
                  <div className="col-span-1 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      disabled={idx <= 0}
                      onClick={() => onReorder(idx, idx - 1)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] hover:bg-[var(--yt-active-item)] disabled:opacity-30 cursor-pointer"
                      title="Move up"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === playlist.length - 1}
                      onClick={() => onReorder(idx, idx + 1)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] hover:bg-[var(--yt-active-item)] disabled:opacity-30 cursor-pointer"
                      title="Move down"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemove(item.id)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--yt-text-secondary)] hover:text-[#CC0000] hover:bg-[var(--yt-active-item)] cursor-pointer"
                      title="Remove item"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {onInspectRemoteUrl && onImportRemoteMedia && (
        <RemoteUrlImportModal
          open={showRemoteModal}
          onClose={() => setShowRemoteModal(false)}
          onInspectUrl={onInspectRemoteUrl}
          onImportEntries={onImportRemoteMedia}
          importProgress={remoteImportProgress}
        />
      )}
    </section>
  );
};
