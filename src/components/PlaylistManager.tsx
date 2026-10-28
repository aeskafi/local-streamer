import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FileVideo,
  FolderOpen,
  HardDrive,
  ListMusic,
  Loader2,
  Plus,
  Repeat,
  Repeat1,
  StepForward,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { MediaItem, PlaylistMode, TelemetrySnapshot } from '../types/ipc';

interface PlaylistManagerProps {
  playlist: MediaItem[];
  playlistMode: PlaylistMode;
  bufferGuard?: boolean;
  telemetry: TelemetrySnapshot;
  isProbing?: boolean;
  onAddViaDialog: () => void;
  onDropFiles: (files: FileList | File[]) => void;
  onAddByPath: (filePath: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRemove: (id: string) => void;
  onChangeMode: (mode: PlaylistMode) => void;
  onToggleBufferGuard?: (enabled: boolean) => void;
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
  onAddViaDialog,
  onDropFiles,
  onAddByPath,
  onReorder,
  onRemove,
  onChangeMode,
  onToggleBufferGuard,
}) => {
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [showPathInput, setShowPathInput] = useState(false);
  const [manualPath, setManualPath] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePrimaryBrowseClick = () => {
    // In Electron with native dialog bridge, use native dialog; in browser or fallback, trigger <input type="file">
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

  return (
    <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg flex flex-col overflow-hidden transition-colors">
      {/* Hidden Native File Input for guaranteed cross-browser & desktop file selection */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,.mp4,.mkv,.mov,.flv,.ts,.webm,.avi,.m4v"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Section Header */}
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between bg-[#0b0e15] gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <ListMusic className="w-4 h-4 text-emerald-400" />
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-200">
            Media Queue & FFprobe Inspector
          </h2>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400">
            {playlist.length} {playlist.length === 1 ? 'FILE' : 'FILES'} • {formatDuration(totalQueueDuration)}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowPathInput((v) => !v)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-mono text-xs transition cursor-pointer"
            title="Add video by absolute filesystem path"
          >
            <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
            <span>Add Path</span>
          </button>

          <button
            type="button"
            disabled={isProbing}
            onClick={handlePrimaryBrowseClick}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-mono text-xs font-medium transition cursor-pointer disabled:opacity-50"
          >
            {isProbing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5" />
            )}
            <span>{isProbing ? 'Probing...' : 'Add Local Videos'}</span>
          </button>
        </div>
      </div>

      {/* Optional Direct Filesystem Path Input */}
      {showPathInput && (
        <form
          onSubmit={handleAddManualPath}
          className="px-3 py-2 bg-slate-900/80 border-b border-slate-800/80 flex items-center gap-2 font-mono text-xs"
        >
          <input
            type="text"
            value={manualPath}
            onChange={(e) => setManualPath(e.target.value)}
            placeholder="/absolute/path/to/video.mp4 (e.g. /home/deck/Projects/cli/local-streamer/sample.mp4)"
            className="flex-1 bg-slate-950 border border-slate-800 rounded px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            className="flex items-center gap-1 px-3 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Probe & Add</span>
          </button>
        </form>
      )}

      {/* Playlist Mode Selector Bar */}
      <div className="px-4 py-2 bg-slate-900/50 border-b border-slate-800/70 flex items-center justify-between gap-2 text-xs font-mono">
        <span className="text-slate-400 text-[11px]">PLAYBACK MODE:</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeMode('single')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] transition cursor-pointer ${
              playlistMode === 'single'
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
            title="Stream the first video and auto-stop on EOF"
          >
            <Repeat1 className="w-3 h-3" />
            <span>Single (EOF Stop)</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode('sequential')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] transition cursor-pointer ${
              playlistMode === 'sequential'
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
            title="Play all queued videos sequentially and auto-stop after the last video finishes"
          >
            <StepForward className="w-3 h-3" />
            <span>Sequential (Auto-EOF)</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode('loop')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] transition cursor-pointer ${
              playlistMode === 'loop'
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
            title="Continuously loop the playlist 24/7 until manually stopped"
          >
            <Repeat className="w-3 h-3" />
            <span>24/7 Loop</span>
          </button>
        </div>
      </div>

      {/* Stream Copy vs Transcode + Pad Pipeline Mode Bar */}
      <div className="px-4 py-2.5 bg-zinc-900/80 border-b border-zinc-800/80 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-zinc-200 font-semibold text-xs">
              VIDEO PIPELINE MODE:
            </span>
            <span
              className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold ${
                bufferGuard && playlistMode !== 'loop'
                  ? 'bg-amber-500/15 border border-amber-500/40 text-amber-300'
                  : 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
              }`}
            >
              {bufferGuard && playlistMode !== 'loop'
                ? 'TRANSCODE + PAD (+3s Guard — Uses CPU)'
                : 'STREAM COPY (-c:v copy)'}
            </span>
          </div>
          <p className="text-xs text-zinc-300 truncate mt-0.5">
            {bufferGuard && playlistMode !== 'loop'
              ? 'Re-encodes video with +3s pre/post frame padding (uses CPU/GPU encoder).'
              : 'Pure -c:v copy: Zero video re-encoding on the primary broadcast stream.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onToggleBufferGuard?.(!bufferGuard)}
          className={`px-3 py-1.5 rounded-lg border text-xs font-medium shrink-0 transition cursor-pointer ${
            bufferGuard && playlistMode !== 'loop'
              ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/50 text-amber-200'
              : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700/80 text-zinc-100'
          }`}
          title="Switch between pure -c:v copy and Transcode + Pad (+3s Guard)"
        >
          {bufferGuard && playlistMode !== 'loop'
            ? 'Switch to Stream Copy'
            : 'Enable +3s Guard (Transcode)'}
        </button>
      </div>

      {/* Short Clip Notice for RTMP Ingest Buffering */}
      {totalQueueDuration > 0 && totalQueueDuration < 20 && playlistMode !== 'loop' && (
        <div className="px-3 py-2 bg-amber-950/60 border-b border-amber-500/40 flex items-center justify-between gap-2 font-mono text-[11px] text-amber-300">
          <span>
            Short clip ({totalQueueDuration.toFixed(1)}s): Stream will auto-stop at EOF in {totalQueueDuration.toFixed(1)}s. Use <strong>24/7 Loop</strong> (`-stream_loop -1`) to keep RTMP live continuously.
          </span>
          <button
            type="button"
            onClick={() => onChangeMode('loop')}
            className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 font-semibold shrink-0 cursor-pointer"
          >
            Enable 24/7 Loop
          </button>
        </div>
      )}

      {/* Drag & Drop Zone + Queue List */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`p-3 space-y-2 transition-colors ${
          isDraggingOver ? 'bg-emerald-950/20 ring-2 ring-inset ring-emerald-500/50' : ''
        }`}
      >
        {playlist.length === 0 ? (
          <div
            onClick={handlePrimaryBrowseClick}
            className="border-2 border-dashed border-slate-800 hover:border-emerald-500/40 rounded-lg p-6 text-center cursor-pointer transition group"
          >
            <UploadCloud className="w-8 h-8 text-slate-500 group-hover:text-emerald-400 mx-auto mb-2 transition" />
            <p className="font-mono text-xs text-slate-300 font-medium">
              Drag & drop local video files here, or click to open file picker
            </p>
            <p className="font-mono text-[11px] text-slate-500 mt-1">
              Preserves full absolute filesystem paths • Auto-inspected via FFprobe
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {playlist.map((item, idx) => {
                const isCurrentlyStreaming =
                  (telemetry.state === 'live' || telemetry.state === 'starting') &&
                  telemetry.currentFileIndex === idx;

                return (
                  <div
                    key={item.id}
                    className={`p-2.5 rounded-md border font-mono transition ${
                      isCurrentlyStreaming
                        ? 'bg-emerald-950/25 border-emerald-500/50'
                        : 'bg-slate-900/70 border-slate-800/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`mt-0.5 w-6 h-6 rounded flex items-center justify-center text-xs font-bold shrink-0 ${
                            isCurrentlyStreaming
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {idx + 1}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <FileVideo className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {item.name}
                            </span>
                            {isCurrentlyStreaming && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 animate-pulse">
                                STREAMING
                              </span>
                            )}
                          </div>
                          <p
                            className="text-[10px] text-slate-500 truncate mt-0.5"
                            title={item.path}
                          >
                            {item.path}
                          </p>
                        </div>
                      </div>

                      {/* Queue Reorder & Delete Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onReorder(idx, idx - 1)}
                          className="p-1 rounded bg-slate-800/80 hover:bg-slate-700 disabled:opacity-30 text-slate-300 cursor-pointer"
                          title="Move Up"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === playlist.length - 1}
                          onClick={() => onReorder(idx, idx + 1)}
                          className="p-1 rounded bg-slate-800/80 hover:bg-slate-700 disabled:opacity-30 text-slate-300 cursor-pointer"
                          title="Move Down"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(item.id)}
                          className="p-1 rounded bg-slate-800/80 hover:bg-rose-950/80 hover:text-rose-300 text-slate-400 cursor-pointer"
                          title="Remove from Queue"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* FFprobe Metadata Badges */}
                    <div className="mt-2 pt-2 border-t border-slate-800/70 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                        {item.format.toUpperCase()}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300">
                        V: {item.videoCodec}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-purple-300">
                        A: {item.audioCodec} → AAC 160k
                      </span>
                      {item.width > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          {item.width}×{item.height} @ {item.fps}fps
                        </span>
                      )}
                      {item.bitrateKbps > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300">
                          {item.bitrateKbps} kbps
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {formatDuration(item.durationSec)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 ml-auto">
                        {formatFileSize(item.sizeBytes)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Compact Dropzone Footer */}
            <div
              onClick={handlePrimaryBrowseClick}
              className="border border-dashed border-slate-800 hover:border-emerald-500/40 rounded py-1.5 px-3 text-center font-mono text-[11px] text-slate-400 hover:text-emerald-300 cursor-pointer transition"
            >
              + Drop additional video files here or click to browse
            </div>
          </>
        )}
      </div>
    </section>
  );
};
