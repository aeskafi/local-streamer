import React from 'react';
import { useI18n } from '../i18n';
import {
  BarChart3,
  Calendar,
  CalendarClock,
  Film,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  Settings,
  Sliders,
  Subtitles,
  Youtube,
} from 'lucide-react';
import {
  ConnectedAccount,
  ControlRoomTab,
  OAuthProvider,
  StudioNavTab,
  TelemetrySnapshot,
} from '../types/ipc';

interface StudioSidebarProps {
  activeTab: StudioNavTab;
  controlRoomTab?: ControlRoomTab;
  collapsed: boolean;
  telemetry: TelemetrySnapshot;
  accounts: Record<OAuthProvider, ConnectedAccount>;
  sessionCount: number;
  armedScheduleCount?: number;
  onSelectTab: (tab: StudioNavTab) => void;
  onSelectControlRoomTab?: (tab: ControlRoomTab) => void;
  onToggleCollapse: () => void;
  onOpenChannelSettings?: () => void;
  onRequestExitApp?: () => void;
}

interface StudioDrawerItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isActive: boolean;
  badge?: string | number;
  onClick: () => void;
}

export const StudioSidebar: React.FC<StudioSidebarProps> = ({
  activeTab,
  controlRoomTab = 'stream-details',
  collapsed,
  telemetry,
  accounts,
  sessionCount,
  armedScheduleCount = 0,
  onSelectTab,
  onSelectControlRoomTab,
  onOpenChannelSettings,
  onRequestExitApp,
}) => {
  const { t } = useI18n();
  const isLive = telemetry.state === 'live' || telemetry.state === 'starting';
  const ytAcc = accounts?.youtube;
  const twAcc = accounts?.twitch;
  const primaryAccount = ytAcc?.connected ? ytAcc : twAcc?.connected ? twAcc : null;

  const navItems: StudioDrawerItem[] = [
    {
      id: 'dashboard',
      label: t('nav.dashboard'),
      icon: LayoutDashboard,
      isActive: activeTab === 'studio' && controlRoomTab !== 'media-queue',
      badge: isLive ? 'LIVE' : undefined,
      onClick: () => {
        onSelectTab('studio');
        if (controlRoomTab === 'media-queue') {
          onSelectControlRoomTab?.('stream-details');
        }
      },
    },
    {
      id: 'content',
      label: t('nav.content'),
      icon: Film,
      isActive:
        (activeTab === 'studio' && controlRoomTab === 'media-queue') ||
        activeTab === 'broadcast-hub',
      onClick: () => {
        onSelectTab('studio');
        onSelectControlRoomTab?.('media-queue');
      },
    },
    {
      id: 'scheduler',
      label: t('nav.schedule'),
      icon: CalendarClock,
      isActive: activeTab === 'scheduler',
      badge: armedScheduleCount > 0 ? armedScheduleCount : 'QUEUE',
      onClick: () => onSelectTab('scheduler'),
    },
    {
      id: 'calendar',
      label: t('nav.calendar'),
      icon: Calendar,
      isActive: activeTab === 'calendar',
      badge: 'DUAL',
      onClick: () => onSelectTab('calendar'),
    },
    {
      id: 'platform-profiles',
      label: t('nav.platformProfiles'),
      icon: Sliders,
      isActive: activeTab === 'platform-profiles',
      badge: '4K/9:16',
      onClick: () => onSelectTab('platform-profiles'),
    },
    {
      id: 'layout-designer',
      label: t('nav.layout'),
      icon: Layers,
      isActive: activeTab === 'layout-designer',
      badge: '9:16',
      onClick: () => onSelectTab('layout-designer'),
    },
    {
      id: 'analytics',
      label: t('nav.analytics'),
      icon: BarChart3,
      isActive: activeTab === 'analytics',
      badge: sessionCount > 0 ? sessionCount : undefined,
      onClick: () => onSelectTab('analytics'),
    },
    {
      id: 'comments',
      label: t('nav.comments'),
      icon: MessageSquareText,
      isActive: activeTab === 'studio' && controlRoomTab === 'stream-health',
      onClick: () => {
        onSelectTab('studio');
        onSelectControlRoomTab?.('stream-health');
      },
    },
    {
      id: 'subtitles',
      label: t('nav.subtitles'),
      icon: Subtitles,
      isActive: activeTab === 'broadcast-hub',
      onClick: () => onSelectTab('broadcast-hub'),
    },
    {
      id: 'integrations',
      label: t('nav.integrations'),
      icon: KeyRound,
      isActive: activeTab === 'integrations',
      onClick: () => onSelectTab('integrations'),
    },
  ];

  return (
    <aside
      className={`${
        collapsed ? 'w-[72px]' : 'w-[256px]'
      } shrink-0 h-full yt-sidebar-surface flex flex-col justify-between transition-all duration-150 select-none overflow-y-auto overflow-x-hidden`}
      style={{ width: collapsed ? 72 : 256 }}
    >
      {/* =====================================================================
          TOP: CHANNEL IDENTITY CARD + NAVIGATION GROUPS
          ===================================================================== */}
      <div className="flex flex-col">
        {/* Channel Identity Card (Expanded: 112x112px circle centered, 15px bold name, 12px secondary handle) */}
        {!collapsed ? (
          <div className="pt-6 pb-4 px-4 flex flex-col items-center text-center border-b border-[var(--yt-border)]">
            <button
              type="button"
              onClick={onOpenChannelSettings}
              title="Click to switch or link YouTube / Twitch channel"
              className="w-[112px] h-[112px] rounded-full overflow-hidden border border-[var(--yt-border)] bg-[var(--yt-bg-canvas)] flex items-center justify-center relative group cursor-pointer mb-3 shadow-sm"
              style={{ width: 112, height: 112 }}
            >
              {primaryAccount?.avatarUrl ? (
                <img
                  src={primaryAccount.avatarUrl}
                  alt={primaryAccount.displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-[var(--yt-text-secondary)]">
                  <Youtube className="w-10 h-10 text-[#FF0000]" />
                </div>
              )}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[11px] font-medium text-white px-2">
                {t('sidebar.switchChannel')}
              </div>
            </button>

            <div className="text-[12px] font-medium text-[var(--yt-text-secondary)]">
              {t('sidebar.yourChannel')}
            </div>
            <div className="text-[15px] leading-[20px] font-bold text-[var(--yt-text-primary)] truncate max-w-[216px] mt-0.5">
              {primaryAccount ? primaryAccount.displayName : 'LocalStreamer Studio'}
            </div>
            <div className="text-[12px] leading-[16px] text-[var(--yt-text-secondary)] truncate max-w-[216px] mt-0.5">
              {primaryAccount
                ? `${primaryAccount.handle} • ${primaryAccount.subscriberOrFollowerCount}`
                : t('sidebar.linkOauth')}
            </div>
          </div>
        ) : (
          <div className="py-3 flex justify-center border-b border-[var(--yt-border)]">
            <button
              type="button"
              onClick={onOpenChannelSettings}
              title={
                primaryAccount
                  ? `${primaryAccount.displayName} (${primaryAccount.handle})`
                  : 'Connect Channel'
              }
              className="w-9 h-9 rounded-full overflow-hidden border border-[var(--yt-border)] bg-[var(--yt-bg-canvas)] flex items-center justify-center cursor-pointer"
            >
              {primaryAccount?.avatarUrl ? (
                <img
                  src={primaryAccount.avatarUrl}
                  alt={primaryAccount.displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Youtube className="w-4 h-4 text-[#FF0000]" />
              )}
            </button>
          </div>
        )}

        {/* Primary Navigation Items (height: 40px, horizontal padding: 16px, border-radius: 8px, margin: 2px 8px) */}
        <nav className="py-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                title={collapsed ? item.label : undefined}
                className={`w-[calc(100%-16px)] mx-[8px] my-[2px] h-[40px] px-[16px] rounded-xl flex items-center text-start transition-colors cursor-pointer relative ${
                  item.isActive
                    ? 'bg-[#0066ff]/10 dark:bg-[#0066ff]/15 text-[#0066ff] font-medium'
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800/60 hover:text-gray-900 dark:hover:text-gray-100'
                }`}
              >
                {/* Left border pill accent when active */}
                {item.isActive && (
                  <span className="absolute start-0 top-2 bottom-2 w-[3px] rounded-e bg-[#0066ff]" />
                )}

                <Icon
                  className={`w-[20px] h-[20px] shrink-0 ${
                    collapsed ? 'mx-auto' : 'me-[24px]'
                  } ${item.isActive ? 'text-[#0066ff]' : 'text-current'}`}
                />

                {!collapsed && (
                  <span
                    className={`yt-text-nav truncate flex-1 ${
                      item.isActive
                        ? 'text-[#0066ff] font-semibold'
                        : 'text-gray-800 dark:text-gray-100'
                    }`}
                  >
                    {item.label}
                  </span>
                )}

                {!collapsed && item.badge !== undefined && (
                  <span
                    className={`yt-badge px-1.5 py-0.5 rounded-lg ${
                      item.badge === 'LIVE'
                        ? 'bg-[#FF0000] text-white'
                        : item.isActive
                          ? 'bg-[#0066ff] text-white'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700/50'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* =====================================================================
          FOOTER SECTION: Fixed Bottom Entries for Settings & Send Feedback
          ===================================================================== */}
      <div className="py-2 border-t border-gray-200 dark:border-gray-700/50">
        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          title={collapsed ? t('nav.settings') : undefined}
          className={`w-[calc(100%-16px)] mx-[8px] my-[2px] h-[40px] px-[16px] rounded-xl flex items-center text-start transition-colors cursor-pointer relative ${
            activeTab === 'settings'
              ? 'bg-[#0066ff]/10 dark:bg-[#0066ff]/15 text-[#0066ff] font-medium'
              : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800/60 hover:text-gray-900 dark:hover:text-gray-100'
          }`}
        >
          {activeTab === 'settings' && (
            <span className="absolute start-0 top-2 bottom-2 w-[3px] rounded-e bg-[#0066ff]" />
          )}
          <Settings
            className={`w-[20px] h-[20px] shrink-0 ${
              collapsed ? 'mx-auto' : 'me-[24px]'
            } ${activeTab === 'settings' ? 'text-[#0066ff]' : 'text-current'}`}
          />
          {!collapsed && (
            <span
              className={`yt-text-nav truncate ${
                activeTab === 'settings'
                  ? 'text-[#0066ff] font-semibold'
                  : 'text-gray-800 dark:text-gray-100'
              }`}
            >
              {t('nav.settings')}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectTab('studio');
            onSelectControlRoomTab?.('stream-health');
          }}
          title={collapsed ? 'Send feedback & diagnostics' : undefined}
          className="w-[calc(100%-16px)] mx-[8px] my-[2px] h-[40px] px-[16px] rounded-[8px] flex items-center text-start text-[var(--yt-text-secondary)] hover:bg-[var(--yt-row-hover)] hover:text-[var(--yt-text-primary)] transition-colors cursor-pointer"
        >
          <MessageSquareText
            className={`w-[20px] h-[20px] shrink-0 ${collapsed ? 'mx-auto' : 'me-[24px]'}`}
          />
          {!collapsed && (
            <span className="yt-text-nav truncate text-[var(--yt-text-primary)]">
              {t('nav.feedback')}
            </span>
          )}
        </button>

        {/* Market-Ready Exit Studio Button (Always accessible in Fullscreen / Steam Deck Gaming Mode) */}
        <button
          type="button"
          onClick={onRequestExitApp}
          title={collapsed ? 'Exit LocalStreamer Studio (Ctrl+Q)' : 'Safely quit LocalStreamer Studio'}
          className="w-[calc(100%-16px)] mx-[8px] my-[2px] h-[40px] px-[16px] rounded-[8px] flex items-center text-start text-[#FF0000]/90 hover:bg-[#FF0000]/15 hover:text-[#FF0000] transition-colors cursor-pointer group"
        >
          <LogOut
            className={`w-[20px] h-[20px] shrink-0 text-[#FF0000] ${
              collapsed ? 'mx-auto' : 'me-[24px]'
            }`}
          />
          {!collapsed && (
            <div className="flex items-center justify-between flex-1 min-w-0">
              <span className="yt-text-nav truncate text-[#FF0000] font-medium">{t('nav.exit')}</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--yt-bg-canvas)] border border-[var(--yt-border)] text-[var(--yt-text-secondary)]">
                Ctrl+Q
              </span>
            </div>
          )}
        </button>
      </div>
    </aside>
  );
};
