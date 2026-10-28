import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Eye,
  FileText,
  FolderOpen,
  Globe,
  Hash,
  Image as ImageIcon,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import {
  BroadcastMetadata,
  ConnectedAccount,
  MetadataPreset,
  OAuthProvider,
  PreFlightSyncResult,
  StreamDestination,
  StreamVisibility,
  TwitchCategoryOption,
} from '../types/ipc';

interface BroadcastHubViewProps {
  metadata: BroadcastMetadata;
  presets: MetadataPreset[];
  destinations: StreamDestination[];
  accounts: Record<OAuthProvider, ConnectedAccount>;
  onUpdateMetadata: (patch: Partial<BroadcastMetadata>) => void;
  onSavePreset: (name: string) => void;
  onLoadPreset: (presetId: string) => void;
  onDeletePreset: (presetId: string) => void;
  onSelectThumbnail: () => Promise<void>;
  onSyncMetadataNow: () => Promise<PreFlightSyncResult>;
  onSearchTwitchCategories: (query: string) => Promise<TwitchCategoryOption[]>;
  onUpdateDestination: (id: string, patch: Partial<StreamDestination>) => void;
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

export const BroadcastHubView: React.FC<BroadcastHubViewProps> = ({
  metadata,
  presets,
  accounts,
  onUpdateMetadata,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  onSelectThumbnail,
  onSyncMetadataNow,
  onSearchTwitchCategories,
}) => {
  const [presetNameInput, setPresetNameInput] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [markdownPreview, setMarkdownPreview] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [categoryQuery, setCategoryQuery] = useState(metadata.twitchCategoryName || '');
  const [categoryResults, setCategoryResults] = useState<TwitchCategoryOption[]>([]);
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<PreFlightSyncResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCategoryQuery(metadata.twitchCategoryName || '');
  }, [metadata.twitchCategoryName]);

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

  const handleBrowserThumbnailSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onUpdateMetadata({
        thumbnailPath: (file as any).path || file.name,
        thumbnailDataUrl: String(reader.result || ''),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleTriggerThumbnailSelect = async () => {
    if (window.streamerAPI?.selectImageFile) {
      await onSelectThumbnail();
    } else {
      fileInputRef.current?.click();
    }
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

  const titleLen = (metadata.title || '').length;
  const ytLimitExceeded = titleLen > 100;
  const twLimitExceeded = titleLen > 140;

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 font-sans">
      {/* Top Header & Template Preset Engine Bar */}
      <div className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <h1 className="text-base font-semibold tracking-tight text-zinc-100">
              Broadcast Hub — Universal & Per-Platform Metadata Control
            </h1>
          </div>
          <p className="text-[13px] text-zinc-300 mt-1.5 leading-relaxed">
            Configure stream titles, Markdown descriptions, custom 16:9 thumbnails, and platform
            categories. Pushes live to YouTube Data API v3 and Twitch Helix during the Pre-Flight hook.
          </p>
        </div>

        {/* Metadata Preset Template Selector & Saver */}
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedPresetId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedPresetId(id);
              if (id) onLoadPreset(id);
            }}
            className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700/80 text-[13px] text-zinc-200 cursor-pointer"
          >
            <option value="">Load Metadata Preset...</option>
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
              className="p-2 rounded-lg bg-zinc-900 hover:bg-rose-950/60 border border-zinc-700/80 text-zinc-300 hover:text-rose-300 cursor-pointer"
              title="Delete selected preset"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={presetNameInput}
              onChange={(e) => setPresetNameInput(e.target.value)}
              placeholder="New preset name..."
              className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-100 placeholder:text-zinc-500 w-44"
            />
            <button
              type="button"
              onClick={() => {
                if (!presetNameInput.trim()) return;
                onSavePreset(presetNameInput);
                setPresetNameInput('');
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 text-[13px] font-medium cursor-pointer transition-colors"
            >
              <BookmarkPlus className="w-4 h-4 text-emerald-400" />
              <span>Save Preset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main 12-Col Grid: Left 7 Cols (Global Metadata + Thumbnail) | Right 5 Cols (YouTube + Twitch + Pre-Flight) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Universal Metadata & Custom Thumbnail Uplink */}
        <div className="lg:col-span-7 space-y-5">
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Global Stream Title, Description & Visibility
                </h2>
              </div>

              <span className="text-xs text-zinc-400">
                Applies to all active OAuth & RTMP targets
              </span>
            </div>

            {/* Stream Title + Platform Character Counters */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  Broadcast Title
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
                placeholder="Enter compelling broadcast title..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Stream Description + Markdown Preview Toggle */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Broadcast Description (Markdown Supported)</span>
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
                  rows={6}
                  value={metadata.description}
                  onChange={(e) => onUpdateMetadata({ description: e.target.value })}
                  placeholder="Enter stream description, links, chapters, and sponsor notes..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-200 focus:border-emerald-500 focus:outline-none leading-relaxed font-mono"
                />
              )}
            </div>

            {/* Visibility Status Selector */}
            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-2">
                Broadcast Visibility Status
              </label>
              <div className="grid grid-cols-3 gap-3">
                {(['public', 'unlisted', 'private'] as StreamVisibility[]).map((vis) => {
                  const active = metadata.visibility === vis;
                  return (
                    <button
                      key={vis}
                      type="button"
                      onClick={() => onUpdateMetadata({ visibility: vis })}
                      className={`p-3 rounded-lg border text-left transition cursor-pointer ${
                        active
                          ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-300'
                          : 'bg-zinc-950/70 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide">
                        <span>{vis}</span>
                        {vis === 'private' ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          <Globe className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-1 leading-snug">
                        {vis === 'public'
                          ? 'Visible to all subscribers & search'
                          : vis === 'unlisted'
                            ? 'Accessible only via direct stream link'
                            : 'Only visible to you in Studio'}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Custom Thumbnail Uplink Section */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-purple-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Custom Broadcast Thumbnail Uplink (16:9 .JPG / .PNG)
                </h2>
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
                      onUpdateMetadata({ thumbnailPath: null, thumbnailDataUrl: null })
                    }
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/50 border border-zinc-700/80 text-xs text-zinc-300 hover:text-rose-300 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleTriggerThumbnailSelect}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 text-[13px] font-medium cursor-pointer transition-colors"
                >
                  <FolderOpen className="w-4 h-4 text-purple-400" />
                  <span>Select Image (.jpg/.png)</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-5 aspect-video rounded-lg bg-zinc-950 border border-zinc-800 overflow-hidden flex items-center justify-center">
                {metadata.thumbnailDataUrl ? (
                  <img
                    src={metadata.thumbnailDataUrl}
                    alt="Broadcast Thumbnail Preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center p-4 text-zinc-400">
                    <Upload className="w-6 h-6 mx-auto mb-1.5 text-zinc-500" />
                    <span className="text-xs font-medium block text-zinc-300">
                      No custom thumbnail selected
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      Recommended: 1280×720 (Max 2MB)
                    </span>
                  </div>
                )}
              </div>

              <div className="sm:col-span-7 space-y-2.5 text-[13px] text-zinc-300 leading-relaxed">
                <p>
                  Uploads your selected key art directly to{' '}
                  <strong className="text-zinc-100 font-medium">
                    YouTube Data API v3 (<code className="font-mono text-xs">thumbnails.set</code>)
                  </strong>{' '}
                  during Pre-Flight synchronization.
                </p>
                <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
                  <span className="text-zinc-400 block font-medium mb-0.5">SELECTED FILE PATH:</span>
                  <span className="font-mono text-emerald-300 break-all">
                    {metadata.thumbnailPath || 'Default platform auto-generated frame'}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: YouTube Specifics, Twitch Specifics & Atomic Pre-Flight Sync Control */}
        <div className="lg:col-span-5 space-y-5">
          {/* YouTube Specific Settings */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2.5">
              <div className="flex items-center gap-2">
                <Youtube className="w-4 h-4 text-rose-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  YouTube Live Specifics
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full border ${
                  accounts.youtube?.connected
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    accounts.youtube?.connected ? 'bg-emerald-500' : 'bg-zinc-600'
                  }`}
                />
                <span>
                  {accounts.youtube?.connected ? accounts.youtube.displayName : 'Manual RTMP Mode'}
                </span>
              </span>
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                YouTube Broadcast Category
              </label>
              <select
                value={metadata.youtubeCategoryId}
                onChange={(e) => onUpdateMetadata({ youtubeCategoryId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-100"
              >
                {YOUTUBE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (ID: {c.id})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-center justify-between p-3 rounded-lg bg-zinc-950/90 border border-zinc-800 cursor-pointer">
                <div className="pr-3">
                  <span className="text-[13px] font-medium text-zinc-100 block">
                    Enable Auto-Start (<code className="font-mono text-xs">enableAutoStart</code>)
                  </span>
                  <span className="text-xs text-zinc-400">
                    Automatically transition broadcast to Live when FFmpeg connects
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={metadata.youtubeAutoStart}
                  onChange={(e) => onUpdateMetadata({ youtubeAutoStart: e.target.checked })}
                  className="accent-emerald-500 w-4 h-4 shrink-0"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg bg-zinc-950/90 border border-zinc-800 cursor-pointer">
                <div className="pr-3">
                  <span className="text-[13px] font-medium text-zinc-100 block">
                    Enable Auto-Stop (<code className="font-mono text-xs">enableAutoStop</code>)
                  </span>
                  <span className="text-xs text-zinc-400">
                    Automatically end YouTube broadcast when LocalStreamer sends FCUnpublish at EOF
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={metadata.youtubeAutoStop}
                  onChange={(e) => onUpdateMetadata({ youtubeAutoStop: e.target.checked })}
                  className="accent-emerald-500 w-4 h-4 shrink-0"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg bg-zinc-950/90 border border-zinc-800 cursor-pointer">
                <div className="pr-3">
                  <span className="text-[13px] font-medium text-zinc-100 block">
                    Made for Kids (<code className="font-mono text-xs">selfDeclaredMadeForKids</code>)
                  </span>
                  <span className="text-xs text-zinc-400">
                    COPPA compliance flag required by YouTube Data API v3
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={metadata.youtubeMadeForKids}
                  onChange={(e) => onUpdateMetadata({ youtubeMadeForKids: e.target.checked })}
                  className="accent-emerald-500 w-4 h-4 shrink-0"
                />
              </label>
            </div>
          </section>

          {/* Twitch Specific Settings */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2.5">
              <div className="flex items-center gap-2">
                <Tv className="w-4 h-4 text-purple-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Twitch Helix Specifics
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full border ${
                  accounts.twitch?.connected
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    accounts.twitch?.connected ? 'bg-emerald-500' : 'bg-zinc-600'
                  }`}
                />
                <span>
                  {accounts.twitch?.connected ? accounts.twitch.displayName : 'Manual RTMP Mode'}
                </span>
              </span>
            </div>

            {/* Twitch Category Autocomplete */}
            <div className="relative">
              <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                Twitch Game / Category Search (Helix API)
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={categoryQuery}
                  onFocus={() => handleCategorySearch(categoryQuery)}
                  onChange={(e) => handleCategorySearch(e.target.value)}
                  placeholder="Search Twitch categories (e.g. Science & Technology, Just Chatting)..."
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

            {/* Twitch Stream Tags Manager */}
            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                Stream Tags ({(metadata.twitchTags || []).length}/10)
              </label>
              <div className="flex items-center gap-2 mb-2.5">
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
                    placeholder="Add stream tag..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-100"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddTag}
                  className="px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 text-[13px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-purple-400" />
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

          {/* Atomic Pre-Flight Pipeline Synchronization Card */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Atomic Pre-Flight Pipeline Hook
                </h2>
              </div>

              <label className="flex items-center gap-2 text-[13px] text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={metadata.enablePreFlightSync}
                  onChange={(e) => onUpdateMetadata({ enablePreFlightSync: e.target.checked })}
                  className="accent-emerald-500 w-4 h-4"
                />
                <span>Auto-Sync on "Go Live"</span>
              </label>
            </div>

            <p className="text-[13px] text-zinc-300 leading-relaxed">
              Before spawning FFmpeg, LocalStreamer pushes your broadcast title, tags, categories,
              and 16:9 thumbnail to connected YouTube & Twitch APIs and binds active stream keys.
            </p>

            <button
              type="button"
              disabled={isSyncing}
              onClick={handleManualSync}
              className="w-full py-2.5 px-4 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:bg-zinc-950 border border-zinc-700/80 hover:border-emerald-500/50 text-zinc-100 font-medium text-[13px] flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <RefreshCw
                className={`w-4 h-4 text-emerald-400 ${isSyncing ? 'animate-spin' : ''}`}
              />
              <span>
                {isSyncing ? 'Synchronizing Live Metadata...' : 'Push Metadata to Live Channels Now'}
              </span>
            </button>

            {syncResult && (
              <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2 text-[13px]">
                <div className="flex items-center gap-2 text-emerald-300 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {syncResult.ok
                      ? 'Pre-Flight Metadata Sync Verified'
                      : 'Completed with Warnings'}
                  </span>
                </div>
                {syncResult.platformResults.map((pr, idx) => (
                  <div key={idx} className="text-xs text-zinc-300 flex justify-between gap-2">
                    <span className="uppercase font-mono font-medium text-zinc-300">
                      {pr.platform}:
                    </span>
                    <span className={pr.ok ? 'text-emerald-400' : 'text-amber-300'}>
                      {pr.ok ? `Synced "${pr.syncedTitle}"` : pr.warning}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
