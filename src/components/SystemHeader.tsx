import React, { useEffect, useState } from 'react';
import {
  Bell,
  CalendarClock,
  HelpCircle,
  Keyboard,
  Loader2,
  LogOut,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Play,
  Radio,
  Search,
  Square,
  Sun,
  Tv,
  Upload,
  Video,
  X,
  Youtube,
} from 'lucide-react';
import {
  ConnectedAccount,
  ControlRoomTab,
  MediaItem,
  OAuthProvider,
  ScheduleConfig,
  StartBroadcastResponse,
  StreamDestination,
  StudioNavTab,
  SystemHealthInfo,
  TelemetrySnapshot,
} from '../types/ipc';
import type { UiTheme } from '../hooks/useStreamerTelemetry';
import { useI18n } from '../i18n';

interface SystemHeaderProps {
  theme: UiTheme;
  onToggleTheme: () => void;
  health: SystemHealthInfo;
  destinations: StreamDestination[];
  telemetry: TelemetrySnapshot;
  schedule: ScheduleConfig;
  accounts: Record<OAuthProvider, ConnectedAccount>;
  playlist: MediaItem[];
  onStartBroadcast: (skipPreFlight?: boolean) => Promise<StartBroadcastResponse>;
  onStopBroadcast: (force?: boolean) => Promise<{ ok: boolean }>;
  onOpenChannelSettings?: () => void;
  onToggleSidebar?: () => void;
  onAddLocalVideos?: () => void;
  onNavigateTab?: (tab: StudioNavTab, subTab?: ControlRoomTab) => void;
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
  onRequestExitApp?: () => void;
  onOpenShortcutsModal?: () => void;
  onToggleLocale?: () => void;
}

export const SystemHeader: React.FC<SystemHeaderProps> = ({
  theme,
  onToggleTheme,
  health,
  destinations,
  telemetry,
  schedule,
  accounts,
  playlist,
  onStartBroadcast,
  onStopBroadcast,
  onOpenChannelSettings,
  onToggleSidebar,
  onAddLocalVideos,
  onNavigateTab,
  searchQuery = '',
  onSearchQueryChange,
  onRequestExitApp,
  onOpenShortcutsModal,
  onToggleLocale,
}) => {
  const { t, n, locale } = useI18n();
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [helpMenuOpen, setHelpMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [localSearch, setLocalSearch] = useState('');
  const [isFullScreen, setIsFullScreen] = useState(false);

  useEffect(() => {
    const api = window.streamerAPI;
    if (api && api.getWindowState) {
      api.getWindowState().then((st) => setIsFullScreen(Boolean(st?.isFullScreen))).catch(() => {});
    }
  }, []);

  const handleToggleFullscreen = async () => {
    const api = window.streamerAPI;
    if (api && api.toggleFullscreen) {
      const res = await api.toggleFullscreen();
      if (res.ok) {
        setIsFullScreen(res.isFullScreen);
      }
      return;
    }
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullScreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullScreen(false)).catch(() => {});
    }
  };

  const effectiveSearch = onSearchQueryChange ? searchQuery : localSearch;
  const setEffectiveSearch = (val: string) => {
    setLocalSearch(val);
    onSearchQueryChange?.(val);
  };

  const enabledTargetsCount = destinations.filter((d) => d.enabled && d.rtmpUrl.trim()).length;
  const isLive = telemetry.state === 'live' || telemetry.state === 'starting';
  const isSyncing = telemetry.state === 'syncing_metadata';
  const canStart = playlist.length > 0 && enabledTargetsCount > 0 && !isLive && !isSyncing;

  const ytAcc = accounts?.youtube;
  const twAcc = accounts?.twitch;
  const primaryAccount = ytAcc?.connected ? ytAcc : twAcc?.connected ? twAcc : null;

  const netStability = telemetry.networkHealth?.stability || 'offline';
  const streamHealthKey = !isLive
    ? 'header.health.noData'
    : netStability === 'excellent'
      ? 'header.health.excellent'
      : netStability === 'good'
        ? 'header.health.good'
        : 'header.health.degraded';
  const streamHealthLabel = t(streamHealthKey);

  const broadcastStateCode =
    telemetry.state === 'live' || telemetry.state === 'starting'
      ? 'LIVE'
      : telemetry.state === 'syncing_metadata'
        ? 'SYNCING'
        : telemetry.state === 'stopping'
          ? 'ENDED'
          : telemetry.state === 'error'
            ? 'ERROR'
            : 'READY';
  const broadcastStateLabel =
    broadcastStateCode === 'LIVE'
      ? t('header.state.live')
      : broadcastStateCode === 'SYNCING'
        ? t('header.state.syncing')
        : broadcastStateCode === 'ENDED'
          ? t('header.state.ended')
          : broadcastStateCode === 'ERROR'
            ? t('header.state.error')
            : t('header.state.ready');

  // Quick search results across playlist & studio views
  const matchingVideos = effectiveSearch.trim()
    ? playlist.filter(
        (m) =>
          m.name.toLowerCase().includes(effectiveSearch.toLowerCase()) ||
          m.path.toLowerCase().includes(effectiveSearch.toLowerCase())
      )
    : [];

  return (
    <header
      className="h-[56px] w-full z-[1000] px-4 flex items-center justify-between select-none shrink-0 yt-header-surface transition-colors gap-4"
      style={{ height: 56 }}
    >
      {/* =====================================================================
          LEFT REGION: Hamburger Menu (40x40px circular hit-box) + Studio Brand
          ===================================================================== */}
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="yt-icon-btn"
          title="Collapse or expand navigation drawer"
          aria-label="Toggle navigation drawer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div
          onClick={() => onNavigateTab?.('studio', 'stream-details')}
          className="flex items-center gap-2 cursor-pointer ps-1 pe-2 py-1 rounded"
          title="YouTube Studio Live Control Room"
        >
          {/* YouTube Studio Play Hexagon / Badge Icon */}
          <div className="w-7 h-5 rounded-[5px] bg-[#FF0000] flex items-center justify-center text-white shadow-xs shrink-0">
            <Play className="w-3 h-3 fill-current ms-0.5" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold tracking-tight text-[18px] leading-[22px] text-[var(--yt-text-primary)]">
              Studio
            </span>
            <span className="yt-badge px-1.5 py-0.5 rounded bg-[var(--yt-active-item)] text-[var(--yt-text-secondary)] uppercase tracking-wider hidden sm:inline-block">
              {t('header.controlRoom')}
            </span>
          </div>
        </div>
      </div>

      {/* =====================================================================
          CENTER REGION: Global Studio Search Bar (max-width: 520px, 8px radius)
          ===================================================================== */}
      <div className="flex-1 max-w-[520px] relative mx-2">
        <div className="relative flex items-center w-full">
          <Search className="w-[18px] h-[18px] text-[var(--yt-text-secondary)] absolute start-3.5 pointer-events-none" />
          <input
            type="text"
            value={effectiveSearch}
            onChange={(e) => setEffectiveSearch(e.target.value)}
            placeholder={t('header.searchPlaceholder')}
            className="w-full h-[38px] ps-10 pe-8 rounded-[8px] bg-[var(--yt-bg-input)] border border-[var(--yt-border)] text-[13px] text-[var(--yt-text-primary)] placeholder:text-[var(--yt-text-secondary)] focus:outline-none focus:border-[#3EA6FF] transition-colors"
          />
          {effectiveSearch && (
            <button
              type="button"
              onClick={() => setEffectiveSearch('')}
              className="absolute end-2.5 text-[var(--yt-text-secondary)] hover:text-[var(--yt-text-primary)] cursor-pointer"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Instant Search Results Popover */}
        {effectiveSearch.trim().length > 0 && (
          <div className="absolute start-0 end-0 top-[44px] rounded-[8px] bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] shadow-2xl py-2 z-50">
            <div className="px-3 py-1 text-[11px] font-medium uppercase text-[var(--yt-text-secondary)]">
              Content Queue Matches ({matchingVideos.length})
            </div>
            {matchingVideos.length === 0 ? (
              <div className="px-3 py-2 text-[12px] text-[var(--yt-text-secondary)]">
                No queued videos match &ldquo;{effectiveSearch}&rdquo;.
              </div>
            ) : (
              matchingVideos.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    onNavigateTab?.('studio', 'media-queue');
                    setEffectiveSearch('');
                  }}
                  className="w-full px-3 py-2 text-start flex items-center justify-between yt-row-hover cursor-pointer"
                >
                  <span className="text-[13px] text-[var(--yt-text-primary)] truncate">
                    {v.name}
                  </span>
                  <span className="text-[12px] text-[var(--yt-text-secondary)] font-mono ms-2 shrink-0">
                    {v.width}×{v.height}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* =====================================================================
          RIGHT REGION: Telemetry Pills + "Create / Go Live" Pill + Action Icons + Avatar
          ===================================================================== */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Stream Health Pill (EXCELLENT / GOOD / NO DATA) */}
        <div
          onClick={() => onNavigateTab?.('studio', 'stream-health')}
          className="hidden xl:flex items-center gap-2 px-3 h-[32px] rounded-full border border-[var(--yt-border)] bg-[var(--yt-bg-canvas)] cursor-pointer"
          title="Click to open Stream Health & Real-time Telemetry"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              !isLive
                ? 'bg-[#AAAAAA]'
                : netStability === 'excellent'
                  ? 'bg-[#2BA640]'
                  : netStability === 'good'
                    ? 'bg-[#0066ff]'
                    : 'bg-[#FF0000] animate-pulse'
            }`}
          />
          <span className="yt-badge text-[var(--yt-text-secondary)]">{t('header.health')}:</span>
          <span
            className={`yt-badge ${
              !isLive
                ? 'text-[var(--yt-text-secondary)]'
                : netStability === 'excellent'
                  ? 'text-[#2BA640]'
                  : 'text-[#0066ff]'
            }`}
          >
            {streamHealthLabel}
          </span>
        </div>

        {/* Armed Schedule Countdown Pill (when a quick timer or scheduled slot is armed) */}
        {schedule && schedule.remainingSec !== null && (
          <div
            onClick={() => onNavigateTab?.('scheduler')}
            className="hidden lg:flex items-center gap-1.5 px-3 h-[32px] rounded-full border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 yt-badge cursor-pointer hover:bg-emerald-500/20 transition"
            title="Click to open Broadcast Playout Scheduler"
          >
            <CalendarClock className="w-3.5 h-3.5 text-emerald-400" />
            <span className="font-mono">
              {t('header.next')}:{' '}
              {n(
                [
                  Math.floor(schedule.remainingSec / 3600),
                  Math.floor((schedule.remainingSec % 3600) / 60),
                  schedule.remainingSec % 60,
                ]
                  .map((v) => String(v).padStart(2, '0'))
                  .join(':')
              )}
            </span>
          </div>
        )}

        {/* Broadcast State Badge (READY / LIVE / ENDED) */}
        <div
          className={`hidden md:flex items-center gap-1.5 px-3 h-[32px] rounded-full border yt-badge ${
            broadcastStateCode === 'LIVE'
              ? 'bg-[#FF0000]/15 border-[#FF0000]/50 text-[#FF0000]'
              : broadcastStateCode === 'SYNCING'
                ? 'bg-[#0066ff]/15 border-[#0066ff]/50 text-[#0066ff]'
                : 'bg-[var(--yt-bg-canvas)] border-[var(--yt-border)] text-[var(--yt-text-secondary)]'
          }`}
        >
          {broadcastStateCode === 'SYNCING' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0066ff]" />
          ) : (
            <span
              className={`w-2 h-2 rounded-full ${
                broadcastStateCode === 'LIVE'
                  ? 'bg-[#FF0000] animate-pulse'
                  : broadcastStateCode === 'ERROR'
                    ? 'bg-[#CC0000]'
                    : 'bg-[#2BA640]'
              }`}
            />
          )}
          <span>{broadcastStateLabel}</span>
        </div>

        {/* Language switch (English <-> Persian, flips LTR/RTL) */}
        {onToggleLocale && (
          <button
            type="button"
            onClick={onToggleLocale}
            className="h-[32px] px-3 rounded-full border border-[var(--yt-border)] bg-[var(--yt-bg-canvas)] hover:bg-[var(--yt-row-hover)] text-[12px] font-semibold text-[var(--yt-text-primary)] cursor-pointer transition"
            title={t('header.language')}
            aria-label={t('header.language')}
          >
            {locale === 'fa' ? 'EN' : 'فا'}
          </button>
        )}

        {/* YouTube Studio "Create" Pill Button (height: 36px, border-radius: 18px, padding: 0 16px) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setCreateMenuOpen((v) => !v)}
            className="h-[36px] px-4 rounded-[18px] border border-[var(--yt-border)] bg-[var(--yt-bg-canvas)] hover:bg-[var(--yt-row-hover)] text-[var(--yt-text-primary)] text-[14px] font-medium flex items-center gap-2 transition cursor-pointer"
            title="Create or Upload Media"
          >
            <Video className="w-[18px] h-[18px] text-[#FF0000]" />
            <span>{t('header.create')}</span>
          </button>

          {createMenuOpen && (
            <div
              onMouseLeave={() => setCreateMenuOpen(false)}
              className="absolute end-0 top-[44px] w-56 rounded-[8px] bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] shadow-2xl py-1.5 z-50"
            >
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  if (onAddLocalVideos) {
                    onAddLocalVideos();
                  } else {
                    onNavigateTab?.('studio', 'media-queue');
                  }
                }}
                className="w-full px-4 py-2.5 text-start flex items-center gap-3 yt-row-hover cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[var(--yt-text-secondary)]" />
                <div>
                  <div className="text-[13px] font-medium text-[var(--yt-text-primary)]">
                    {t('header.uploadVideos')}
                  </div>
                  <div className="text-[11px] text-[var(--yt-text-secondary)]">
                    {t('header.uploadVideosDesc')}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  if (canStart) {
                    onStartBroadcast(false);
                  } else {
                    onNavigateTab?.('studio', 'stream-details');
                  }
                }}
                className="w-full px-4 py-2.5 text-start flex items-center gap-3 yt-row-hover cursor-pointer"
              >
                <Radio className="w-4 h-4 text-[#FF0000]" />
                <div>
                  <div className="text-[13px] font-medium text-[var(--yt-text-primary)]">
                    {t('header.goLiveMenu')}
                  </div>
                  <div className="text-[11px] text-[var(--yt-text-secondary)]">
                    {t('header.goLiveMenuDesc')}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  onNavigateTab?.('scheduler');
                }}
                className="w-full px-4 py-2.5 text-start flex items-center gap-3 yt-row-hover cursor-pointer"
              >
                <CalendarClock className="w-4 h-4 text-[#0066ff]" />
                <div>
                  <div className="text-[13px] font-medium text-[var(--yt-text-primary)]">
                    {t('header.scheduleBroadcast')}
                  </div>
                  <div className="text-[11px] text-[var(--yt-text-secondary)]">
                    {t('header.scheduleBroadcastDesc')}
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Direct "GO LIVE" / "END STREAM" Pill Button (height: 36px, border-radius: 18px) */}
        {isLive ? (
          <button
            type="button"
            onClick={() => onStopBroadcast(false)}
            className="h-[36px] px-4 rounded-[18px] bg-[#CC0000] hover:bg-[#FF0000] text-white text-[14px] font-medium flex items-center gap-2 transition cursor-pointer shadow-xs"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>{t('header.endStream')}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={!canStart}
            onClick={() => onStartBroadcast(false)}
            className="h-[36px] px-4 rounded-[18px] bg-[#FF0000] hover:bg-[#CC0000] disabled:opacity-40 text-white text-[14px] font-medium flex items-center gap-2 transition cursor-pointer disabled:cursor-not-allowed shadow-xs"
            title={
              canStart
                ? 'Sync Broadcast Metadata & Start Live FFmpeg Stream'
                : 'Queue a video file and enable at least one RTMP destination to Go Live'
            }
          >
            {isSyncing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Syncing...</span>
              </>
            ) : (
              <>
                <Radio className="w-4 h-4" />
                <span>{t('header.goLive')}</span>
              </>
            )}
          </button>
        )}

        {/* Quick Action Icon Buttons (Help, Notifications, Theme Toggle) — 40x40px circular hit-box */}
        <div className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => {
              setHelpMenuOpen((v) => !v);
              setNotifMenuOpen(false);
              setProfileMenuOpen(false);
            }}
            className="yt-icon-btn"
            title="System Diagnostics & FFmpeg Help"
          >
            <HelpCircle className="w-5 h-5" />
          </button>

          {helpMenuOpen && (
            <div
              onMouseLeave={() => setHelpMenuOpen(false)}
              className="absolute end-0 top-[44px] w-72 rounded-[8px] bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] shadow-2xl p-4 z-50 space-y-2.5"
            >
              <div className="text-[14px] font-medium text-[var(--yt-text-primary)]">
                System &amp; FFmpeg Engine Status
              </div>
              <div className="space-y-1.5 text-[12px] text-[var(--yt-text-secondary)]">
                <div className="flex justify-between">
                  <span>FFmpeg Binary:</span>
                  <span className="text-[#2BA640] font-mono uppercase">
                    {health.ffmpegAvailable ? health.ffmpegSource : 'MISSING'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>CPU Load:</span>
                  <span className="text-[var(--yt-text-primary)] font-mono">
                    {health.cpuUsagePercent.toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Memory Usage:</span>
                  <span className="text-[var(--yt-text-primary)] font-mono">
                    {(health.memoryUsedMb / 1024).toFixed(1)} /{' '}
                    {(health.memoryTotalMb / 1024).toFixed(0)} GB
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Armed Targets:</span>
                  <span className="text-[#3EA6FF] font-mono">
                    {enabledTargetsCount} RTMP endpoints
                  </span>
                </div>
              </div>
              <div className="pt-2 border-t border-[var(--yt-border)] flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setHelpMenuOpen(false);
                    onOpenShortcutsModal?.();
                  }}
                  className="w-full px-2.5 py-1.5 rounded text-start text-[12px] text-[var(--yt-text-primary)] yt-row-hover flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Keyboard className="w-3.5 h-3.5 text-[#3EA6FF]" />
                    <span>Keyboard Shortcuts</span>
                  </span>
                  <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)]">
                    ?
                  </kbd>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => {
              setNotifMenuOpen((v) => !v);
              setHelpMenuOpen(false);
              setProfileMenuOpen(false);
            }}
            className="yt-icon-btn relative"
            title="Broadcast Status & OAuth Notifications"
          >
            <Bell className="w-5 h-5" />
            {isLive && (
              <span className="w-2 h-2 rounded-full bg-[#FF0000] absolute top-2 end-2" />
            )}
          </button>

          {notifMenuOpen && (
            <div
              onMouseLeave={() => setNotifMenuOpen(false)}
              className="absolute end-0 top-[44px] w-72 rounded-[8px] bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] shadow-2xl p-4 z-50 space-y-2"
            >
              <div className="text-[14px] font-medium text-[var(--yt-text-primary)]">
                Studio Activity
              </div>
              <p className="text-[12px] text-[var(--yt-text-secondary)]">
                {isLive
                  ? `Currently streaming "${telemetry.currentFileName || 'Live Video'}" at ${telemetry.bitrateKbps.toFixed(0)} kbps.`
                  : `Ready to stream (${playlist.length} videos queued, ${enabledTargetsCount} targets enabled).`}
              </p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="yt-icon-btn"
          title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
        >
          {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>

        {/* Fullscreen / Windowed Toggle Button (Essential for Steam Deck & Fullscreen Studio) */}
        <button
          type="button"
          onClick={handleToggleFullscreen}
          className="yt-icon-btn hidden sm:inline-flex"
          title={isFullScreen ? 'Exit Fullscreen (F11)' : 'Enter Fullscreen (F11)'}
          aria-label="Toggle Fullscreen"
        >
          {isFullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>

        {/* User Avatar (32x32px circle with profile menu popover) */}
        <div className="relative ms-1">
          <button
            type="button"
            onClick={() => {
              setProfileMenuOpen((v) => !v);
              setHelpMenuOpen(false);
              setNotifMenuOpen(false);
            }}
            title={
              primaryAccount
                ? `${primaryAccount.displayName} (${primaryAccount.handle})`
                : 'Connect YouTube or Twitch Channel'
            }
            className="w-[32px] h-[32px] rounded-full overflow-hidden border border-[var(--yt-border)] flex items-center justify-center bg-[var(--yt-bg-canvas)] cursor-pointer relative"
          >
            {primaryAccount?.avatarUrl ? (
              <img
                src={primaryAccount.avatarUrl}
                alt={primaryAccount.displayName}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-[12px] font-semibold text-[var(--yt-text-primary)]">
                {primaryAccount ? primaryAccount.displayName.slice(0, 2).toUpperCase() : 'YT'}
              </span>
            )}
          </button>

          {profileMenuOpen && (
            <div
              onMouseLeave={() => setProfileMenuOpen(false)}
              className="absolute end-0 top-[44px] w-72 rounded-[8px] bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] shadow-2xl py-3 z-50"
            >
              <div className="px-4 pb-3 border-b border-[var(--yt-border)] flex items-center gap-3">
                <div className="w-10 h-10 rounded-full overflow-hidden border border-[var(--yt-border)] flex items-center justify-center bg-[var(--yt-bg-canvas)] shrink-0">
                  {primaryAccount?.avatarUrl ? (
                    <img
                      src={primaryAccount.avatarUrl}
                      alt={primaryAccount.displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Youtube className="w-5 h-5 text-[#FF0000]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[var(--yt-text-primary)] truncate">
                    {primaryAccount ? primaryAccount.displayName : 'No Channel Linked'}
                  </div>
                  <div className="text-[12px] text-[var(--yt-text-secondary)] truncate">
                    {primaryAccount
                      ? `${primaryAccount.handle} • ${primaryAccount.subscriberOrFollowerCount}`
                      : 'Click below to link OAuth 2.0'}
                  </div>
                </div>
              </div>

              <div className="py-1">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onOpenChannelSettings?.();
                  }}
                  className="w-full px-4 py-2 text-start text-[13px] text-[var(--yt-text-primary)] yt-row-hover flex items-center gap-2.5 cursor-pointer"
                >
                  <Youtube className="w-4 h-4 text-[#FF0000]" />
                  <span>Switch or Connect Channel (30s)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onNavigateTab?.('integrations');
                  }}
                  className="w-full px-4 py-2 text-start text-[13px] text-[var(--yt-text-primary)] yt-row-hover flex items-center gap-2.5 cursor-pointer"
                >
                  <Tv className="w-4 h-4 text-[#3EA6FF]" />
                  <span>OAuth Vault &amp; Stream Keys</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onToggleTheme();
                  }}
                  className="w-full px-4 py-2 text-start text-[13px] text-[var(--yt-text-primary)] yt-row-hover flex items-center gap-2.5 cursor-pointer"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-[var(--yt-text-secondary)]" />
                  ) : (
                    <Moon className="w-4 h-4 text-[var(--yt-text-secondary)]" />
                  )}
                  <span>Appearance: {theme === 'dark' ? 'Dark theme' : 'Light theme'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    handleToggleFullscreen();
                  }}
                  className="w-full px-4 py-2 text-start text-[13px] text-[var(--yt-text-primary)] yt-row-hover flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    {isFullScreen ? (
                      <Minimize2 className="w-4 h-4 text-[var(--yt-text-secondary)]" />
                    ) : (
                      <Maximize2 className="w-4 h-4 text-[var(--yt-text-secondary)]" />
                    )}
                    <span>{isFullScreen ? 'Exit Fullscreen' : 'Fullscreen Mode'}</span>
                  </span>
                  <span className="text-[11px] font-mono text-[var(--yt-text-secondary)]">F11</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onOpenShortcutsModal?.();
                  }}
                  className="w-full px-4 py-2 text-start text-[13px] text-[var(--yt-text-primary)] yt-row-hover flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Keyboard className="w-4 h-4 text-[var(--yt-text-secondary)]" />
                    <span>Keyboard Shortcuts</span>
                  </span>
                  <span className="text-[11px] font-mono text-[var(--yt-text-secondary)]">?</span>
                </button>
              </div>

              {/* Market-Ready Quit / Exit Application Footer in Profile Dropdown */}
              <div className="pt-1 mt-1 border-t border-[var(--yt-border)]">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onRequestExitApp?.();
                  }}
                  className="w-full px-4 py-2.5 text-start text-[13px] font-medium text-[#FF0000] hover:bg-[#FF0000]/15 flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <LogOut className="w-4 h-4 text-[#FF0000]" />
                    <span>Exit LocalStreamer Studio</span>
                  </span>
                  <span className="text-[11px] font-mono text-[var(--yt-text-secondary)]">
                    Ctrl+Q
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
