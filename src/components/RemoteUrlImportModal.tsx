import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Globe,
  ListVideo,
  Loader2,
  Play,
  Radio,
  X,
  Youtube,
} from 'lucide-react';
import {
  InspectRemoteUrlResult,
  RemoteMediaImportProgress,
  RemotePlaylistEntry,
} from '../types/ipc';

interface RemoteUrlImportModalProps {
  open: boolean;
  onClose: () => void;
  onInspectUrl: (url: string) => Promise<InspectRemoteUrlResult>;
  onImportEntries: (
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
  importProgress?: RemoteMediaImportProgress | null;
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '--:--';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const RemoteUrlImportModal: React.FC<RemoteUrlImportModalProps> = ({
  open,
  onClose,
  onInspectUrl,
  onImportEntries,
  importProgress,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [isInspecting, setIsInspecting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [inspectResult, setInspectResult] = useState<InspectRemoteUrlResult | null>(null);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [importMode, setImportMode] = useState<'cache' | 'direct'>('cache');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
    }
  }, [open]);

  if (!open) return null;

  const handleInspect = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = urlInput.trim();
    if (!clean) return;
    setErrorMsg(null);
    setIsInspecting(true);
    setInspectResult(null);
    try {
      const res = await onInspectUrl(clean);
      setInspectResult(res);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not inspect this URL.');
        return;
      }
      const nextSelected: Record<string, boolean> = {};
      for (const ent of res.entries) {
        nextSelected[ent.id] = true;
      }
      setSelectedIds(nextSelected);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to inspect URL.');
    } finally {
      setIsInspecting(false);
    }
  };

  const toggleEntry = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const selectAll = (checked: boolean) => {
    if (!inspectResult) return;
    const next: Record<string, boolean> = {};
    for (const ent of inspectResult.entries) {
      next[ent.id] = checked;
    }
    setSelectedIds(next);
  };

  const selectedEntries: RemotePlaylistEntry[] = inspectResult
    ? inspectResult.entries.filter((e) => selectedIds[e.id])
    : [];

  const handleImport = async () => {
    if (selectedEntries.length === 0) return;
    setErrorMsg(null);
    setIsImporting(true);
    try {
      const res = await onImportEntries(
        selectedEntries.map((ent) => ({
          url: ent.url,
          title: ent.title,
          youtubeVideoId:
            inspectResult?.kind !== 'direct-url' ? ent.id : undefined,
          youtubePlaylistId: inspectResult?.youtubePlaylistId,
          thumbnailUrl: ent.thumbnailUrl,
          durationSec: ent.durationSec,
        })),
        importMode
      );
      if (res.errors.length > 0) {
        setErrorMsg(res.errors[0]);
      } else {
        setUrlInput('');
        setInspectResult(null);
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to import remote video(s).');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[var(--yt-bg-surface)] border border-[var(--yt-border-card)] rounded-[10px] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--yt-border)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#FF0000]/15 flex items-center justify-center">
              <Youtube className="w-4 h-4 text-[#FF0000]" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-[var(--yt-text-primary)]">
                Add YouTube Link, Playlist, or Video URL
              </h3>
              <p className="text-[12px] text-[var(--yt-text-secondary)]">
                Re-stream your existing online videos, YouTube playlists, or direct MP4/M3U8 URLs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            className="p-1.5 rounded hover:bg-[var(--yt-row-hover)] text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          <form onSubmit={handleInspect} className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[260px]">
              <Globe className="w-4 h-4 text-[var(--yt-text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or playlist?list=... or https://.../video.mp4"
                className="w-full h-[38px] pl-9 pr-3 rounded-[6px] bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] text-[13px] text-[var(--yt-text-primary)] placeholder:text-[var(--yt-text-muted)] focus:outline-none focus:border-[#3EA6FF]"
                autoFocus
              />
            </div>
            <button
              type="submit"
              disabled={!urlInput.trim() || isInspecting || isImporting}
              className="h-[38px] px-4 rounded-[6px] bg-[#3EA6FF] hover:bg-[#3EA6FF]/90 text-[#0D0D0D] text-[13px] font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isInspecting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Inspecting...</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Inspect URL</span>
                </>
              )}
            </button>
          </form>

          {isInspecting && (
            <p className="text-[11px] text-[var(--yt-text-secondary)]">
              Fetching metadata (if <code className="text-[#3EA6FF]">yt-dlp</code> is not yet installed, it will be downloaded automatically)...
            </p>
          )}

          {errorMsg && (
            <div className="p-3 rounded-[6px] bg-[#FF0000]/10 border border-[#FF0000]/30 text-[12px] text-[#FF8A80] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#FF4E45]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Mode Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setImportMode('cache')}
              className={`p-3 rounded-[6px] border text-left transition cursor-pointer ${
                importMode === 'cache'
                  ? 'border-[#3EA6FF] bg-[#3EA6FF]/10'
                  : 'border-[var(--yt-border)] bg-[var(--yt-bg-canvas)] hover:border-[var(--yt-text-secondary)]'
              }`}
            >
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--yt-text-primary)]">
                <Download className="w-4 h-4 text-[#3EA6FF]" />
                <span>Download &amp; Cache Locally</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#2BA640]/20 text-[#2BA640]">
                  Recommended
                </span>
              </div>
              <p className="text-[11px] text-[var(--yt-text-secondary)] mt-1">
                Saves MP4 to local cache so 24/7 loop, zero-CPU stream copy, and BRB resume never drop.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setImportMode('direct')}
              className={`p-3 rounded-[6px] border text-left transition cursor-pointer ${
                importMode === 'direct'
                  ? 'border-[#3EA6FF] bg-[#3EA6FF]/10'
                  : 'border-[var(--yt-border)] bg-[var(--yt-bg-canvas)] hover:border-[var(--yt-text-secondary)]'
              }`}
            >
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--yt-text-primary)]">
                <Radio className="w-4 h-4 text-[#3EA6FF]" />
                <span>Stream Directly from URL</span>
              </div>
              <p className="text-[11px] text-[var(--yt-text-secondary)] mt-1">
                No local disk download. Best for direct MP4/HLS links or quick one-off relays.
              </p>
            </button>
          </div>

          {/* Inspected Entries List */}
          {inspectResult && inspectResult.ok && inspectResult.entries.length > 0 && (
            <div className="border border-[var(--yt-border)] rounded-[6px] overflow-hidden bg-[var(--yt-bg-canvas)]">
              <div className="px-4 py-2.5 border-b border-[var(--yt-border)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ListVideo className="w-4 h-4 text-[#3EA6FF] shrink-0" />
                  <span className="text-[13px] font-semibold text-[var(--yt-text-primary)] truncate">
                    {inspectResult.title || 'Found Videos'}
                  </span>
                  <span className="text-[11px] text-[var(--yt-text-secondary)] shrink-0">
                    ({selectedEntries.length}/{inspectResult.entries.length} selected)
                  </span>
                </div>
                {inspectResult.entries.length > 1 && (
                  <div className="flex items-center gap-2 text-[11px] shrink-0">
                    <button
                      type="button"
                      onClick={() => selectAll(true)}
                      className="text-[#3EA6FF] hover:underline cursor-pointer"
                    >
                      Select all
                    </button>
                    <span className="text-[var(--yt-text-muted)]">•</span>
                    <button
                      type="button"
                      onClick={() => selectAll(false)}
                      className="text-[var(--yt-text-secondary)] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <div className="max-h-60 overflow-y-auto divide-y divide-[var(--yt-border)]">
                {inspectResult.entries.map((entry) => {
                  const checked = Boolean(selectedIds[entry.id]);
                  return (
                    <label
                      key={entry.id}
                      className="px-4 py-2.5 flex items-center gap-3 hover:bg-[var(--yt-row-hover)] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEntry(entry.id)}
                        className="accent-[#3EA6FF] w-4 h-4 shrink-0"
                      />
                      {entry.thumbnailUrl ? (
                        <img
                          src={entry.thumbnailUrl}
                          alt=""
                          className="w-16 h-9 object-cover rounded-[3px] bg-black shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-9 rounded-[3px] bg-[#161616] flex items-center justify-center shrink-0">
                          <Globe className="w-4 h-4 text-[var(--yt-text-secondary)]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] text-[var(--yt-text-primary)] font-medium truncate">
                          {entry.title}
                        </p>
                        <p className="text-[11px] text-[var(--yt-text-secondary)] truncate">
                          {entry.uploader ? `${entry.uploader} • ` : ''}
                          {formatDuration(entry.durationSec)}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Import Progress */}
          {importProgress && (
            <div className="p-3 rounded-[6px] bg-[#3EA6FF]/10 border border-[#3EA6FF]/30 space-y-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[var(--yt-text-primary)] font-medium truncate pr-2">
                  {importProgress.status === 'probing'
                    ? `Probing: ${importProgress.title}`
                    : `Downloading: ${importProgress.title}`}
                </span>
                <span className="text-[#3EA6FF] font-mono shrink-0">
                  {importProgress.percent}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[var(--yt-bg-canvas)] overflow-hidden">
                <div
                  className="h-full bg-[#3EA6FF] transition-all duration-200"
                  style={{ width: `${Math.max(4, importProgress.percent)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[var(--yt-border)] flex items-center justify-end gap-2 bg-[var(--yt-bg-canvas)]">
          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            className="yt-btn-secondary !text-[13px] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedEntries.length === 0 || isImporting || isInspecting}
            onClick={handleImport}
            className="yt-btn-primary bg-[#3EA6FF] hover:bg-[#3EA6FF]/90 text-[#0D0D0D] !text-[13px] disabled:opacity-50"
          >
            {isImporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Importing...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>
                  Add {selectedEntries.length > 0 ? selectedEntries.length : ''} to Queue
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
