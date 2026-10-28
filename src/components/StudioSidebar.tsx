import React from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  LayoutDashboard,
  Radio,
  Settings2,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import {
  ConnectedAccount,
  OAuthProvider,
  StudioNavTab,
  TelemetrySnapshot,
} from '../types/ipc';

interface StudioSidebarProps {
  activeTab: StudioNavTab;
  collapsed: boolean;
  telemetry: TelemetrySnapshot;
  accounts: Record<OAuthProvider, ConnectedAccount>;
  sessionCount: number;
  onSelectTab: (tab: StudioNavTab) => void;
  onToggleCollapse: () => void;
}

interface NavItemConfig {
  id: StudioNavTab;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  badgeColor?: string;
}

export const StudioSidebar: React.FC<StudioSidebarProps> = ({
  activeTab,
  collapsed,
  telemetry,
  accounts,
  sessionCount,
  onSelectTab,
  onToggleCollapse,
}) => {
  const isLive = telemetry.state === 'live' || telemetry.state === 'starting';
  const connectedCount =
    (accounts.youtube?.connected ? 1 : 0) + (accounts.twitch?.connected ? 1 : 0);

  const navItems: NavItemConfig[] = [
    {
      id: 'studio',
      label: 'Studio Control',
      shortLabel: 'Studio',
      description: 'Queue, HUD & Live Pipe',
      icon: LayoutDashboard,
      badge: isLive ? 'LIVE' : undefined,
      badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 animate-pulse',
    },
    {
      id: 'broadcast-hub',
      label: 'Broadcast Hub',
      shortLabel: 'Metadata',
      description: 'Titles, Tags & Thumbnails',
      icon: Sliders,
      badge: 'SYNC',
      badgeColor: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
    },
    {
      id: 'integrations',
      label: 'Integrations',
      shortLabel: 'OAuth',
      description: 'YouTube, Twitch & Keys',
      icon: KeyRound,
      badge: `${connectedCount}/2`,
      badgeColor:
        connectedCount > 0
          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
          : 'bg-slate-800 text-slate-400 border-slate-700',
    },
    {
      id: 'analytics',
      label: 'Analytics & Logs',
      shortLabel: 'Analytics',
      description: 'Uptime, Bandwidth & History',
      icon: BarChart3,
      badge: sessionCount,
      badgeColor: 'bg-purple-500/15 text-purple-300 border-purple-500/40',
    },
    {
      id: 'settings',
      label: 'Engine Settings',
      shortLabel: 'Settings',
      description: 'HW Accel, Audio & BRB Slate',
      icon: Settings2,
    },
  ];

  return (
    <aside
      className={`${
        collapsed ? 'w-16' : 'w-60'
      } shrink-0 h-full bg-[#0b0e15] border-r border-slate-800/90 flex flex-col justify-between font-mono transition-all duration-200 select-none`}
    >
      {/* Top Navigation List */}
      <div className="p-2.5 space-y-1.5">
        <div className="flex items-center justify-between px-2 py-1.5 mb-1">
          {!collapsed && (
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
              STUDIO WORKSPACE
            </span>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer ml-auto"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              title={collapsed ? `${item.label} — ${item.description}` : undefined}
              className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-lg border text-left transition cursor-pointer ${
                active
                  ? 'bg-emerald-500/12 border-emerald-500/50 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.08)]'
                  : 'bg-slate-900/40 hover:bg-slate-900 border-transparent hover:border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <div
                className={`p-1.5 rounded-md shrink-0 ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-900 text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>

              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold truncate">{item.label}</span>
                    {item.badge !== undefined && (
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded border font-semibold ${
                          item.badgeColor || 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 truncate mt-0.5">{item.description}</p>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Bottom Security & Offline Mode Status Footer */}
      <div className="p-2.5 border-t border-slate-800/80 space-y-2">
        {!collapsed ? (
          <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800/90 space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>OS KEYCHAIN</span>
              </span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/30 text-emerald-300 text-[9px]">
                ENCRYPTED
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="flex items-center gap-1">
                <Radio className="w-3 h-3 text-cyan-400" />
                <span>100% Local Engine</span>
              </span>
              <span className="text-slate-500">v2.0 Studio</span>
            </div>
          </div>
        ) : (
          <div
            className="flex items-center justify-center py-2 text-emerald-400"
            title="OS Keychain Encrypted • 100% Local Engine"
          >
            <ShieldCheck className="w-4 h-4" />
          </div>
        )}
      </div>
    </aside>
  );
};
