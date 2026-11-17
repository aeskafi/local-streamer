import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Sliders,
  Smartphone,
  Tv,
  X,
} from 'lucide-react';
import type {
  DestinationPlatform,
  GlobalEngineSettings,
  PlatformEncodingProfile,
  SceneLayoutProfile,
  StreamDestination,
} from '../types/ipc';
import { DEFAULT_PLATFORM_PROFILES } from '../store/hybridSchedulerStore';
import { useI18n } from '../i18n';

interface PlatformProfilesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  destinations: StreamDestination[];
  layoutProfiles: SceneLayoutProfile[];
  settings: GlobalEngineSettings;
  onUpdateDestination?: (id: string, patch: Partial<StreamDestination>) => void;
  onUpdateSettings: (patch: Partial<GlobalEngineSettings>) => void;
}

const PLATFORM_TABS: Array<{
  id: DestinationPlatform;
  label: string;
  aspectBadge: string;
}> = [
  { id: 'youtube', label: 'YouTube 4K / 16:9', aspectBadge: '16:9' },
  { id: 'instagram', label: 'Instagram 9:16', aspectBadge: '9:16' },
  { id: 'twitch', label: 'Twitch 1080p60', aspectBadge: '16:9' },
  { id: 'kick', label: 'Kick RTMPS', aspectBadge: '16:9' },
  { id: 'steam', label: 'Steam Broadcast', aspectBadge: '16:9' },
];

/**
 * Accessible Radix/Headless-style Slide-Over Drawer for Multi-Platform FFmpeg & Layout Profiles.
 * Follows the beeHUB Apple/Notion minimalist design system:
 * - Tailwind `dark:` variants (`bg-white dark:bg-gray-900`, `border-gray-200 dark:border-gray-700/50`)
 * - Primary brand accent `#0066ff` (`bg-[#0066ff] hover:bg-blue-700`)
 * - Soft rounded corners (`rounded-xl`, `rounded-2xl`) and flat borders without heavy shadows.
 */
export const PlatformProfilesDrawer: React.FC<PlatformProfilesDrawerProps> = ({
  isOpen,
  onClose,
  destinations,
  layoutProfiles,
  settings,
  onUpdateDestination,
  onUpdateSettings,
}) => {
  const { t, n } = useI18n();
  const [selectedPlatform, setSelectedPlatform] = useState<DestinationPlatform>('youtube');
  const [profiles, setProfiles] = useState<PlatformEncodingProfile[]>(DEFAULT_PLATFORM_PROFILES);
  const [appliedToast, setAppliedToast] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentProfile =
    profiles.find((p) => p.platform === selectedPlatform) || profiles[0];
  const activeDest =
    destinations.find((d) => d.platform === selectedPlatform) || destinations[0];

  const updateCurrentProfile = (patch: Partial<PlatformEncodingProfile>) => {
    setProfiles((prev) =>
      prev.map((p) => (p.id === currentProfile.id ? { ...p, ...patch } : p))
    );
  };

  const handleApplyProfileToEngine = () => {
    if (activeDest && currentProfile.overlayConfig.layoutProfileId) {
      onUpdateDestination?.(activeDest.id, {
        layoutProfileId: currentProfile.overlayConfig.layoutProfileId,
      });
    }
    onUpdateSettings({
      videoBitrateKbps: currentProfile.videoBitrate,
      bitrateProfile:
        selectedPlatform === 'instagram'
          ? 'instagram-vertical-9x16'
          : selectedPlatform === 'youtube'
            ? 'youtube-4k60'
            : selectedPlatform === 'twitch'
              ? 'twitch-1080p60'
              : selectedPlatform === 'kick'
                ? 'kick-1080p60'
                : 'steam-1080p60',
    });
    setAppliedToast(`${currentProfile.platform.toUpperCase()} (${currentProfile.aspectRatio} • ${currentProfile.videoBitrate} kbps)`);
    setTimeout(() => setAppliedToast(null), 3000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="platform-profiles-drawer-title"
      className="fixed inset-0 z-[1250] flex justify-end"
    >
      {/* Minimalist Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px] transition-opacity"
      />

      {/* Slide-Over Panel (respects LTR/RTL via logical start/end borders) */}
      <div className="relative z-10 w-full max-w-xl h-full bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 border-s border-gray-200 dark:border-gray-700/50 flex flex-col justify-between overflow-hidden">
        {/* Drawer Header */}
        <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700/50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0066ff]/10 text-[#0066ff] flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="platform-profiles-drawer-title"
                className="text-base font-semibold text-gray-900 dark:text-gray-100"
              >
                {t('settings.platformProfilesTitle')}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                beeHUB &amp; NovinHub Multi-Platform FFmpeg Overrides
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl border border-gray-200 dark:border-gray-700/50 flex items-center justify-center text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 cursor-pointer transition"
            aria-label="Close panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
            {t('settings.platformProfilesSubtitle')}
          </p>

          {/* Platform Selector Pills */}
          <div className="flex flex-wrap gap-2">
            {PLATFORM_TABS.map((tab) => {
              const active = selectedPlatform === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedPlatform(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition flex items-center gap-2 cursor-pointer ${
                    active
                      ? 'bg-[#0066ff] hover:bg-blue-700 text-white border-[#0066ff]'
                      : 'bg-gray-50 dark:bg-gray-800/60 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700/50 hover:border-[#0066ff]/50'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-gray-200/70 dark:bg-gray-700 text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    {tab.aspectBadge}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Profile Configuration Card */}
          <div className="rounded-2xl bg-gray-50/70 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-700/50 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700/50 pb-3">
              <div className="flex items-center gap-2">
                {currentProfile.aspectRatio === '9:16' ? (
                  <Smartphone className="w-4 h-4 text-[#0066ff]" />
                ) : (
                  <Tv className="w-4 h-4 text-[#0066ff]" />
                )}
                <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase">
                  {currentProfile.platform} Profile ({currentProfile.aspectRatio})
                </span>
              </div>
              <span className="text-xs font-mono px-2.5 py-1 rounded-xl bg-[#0066ff]/10 text-[#0066ff] font-semibold">
                {n(currentProfile.videoBitrate)} kbps CBR
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Aspect Ratio */}
              <div>
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300 block mb-1.5">
                  {t('settings.aspectAndFraming')}
                </label>
                <select
                  value={currentProfile.aspectRatio}
                  onChange={(e) => {
                    const nextAspect = e.target.value as '16:9' | '9:16' | '1:1';
                    updateCurrentProfile({
                      aspectRatio: nextAspect,
                      overlayConfig: {
                        ...currentProfile.overlayConfig,
                        layoutProfileId:
                          nextAspect === '9:16'
                            ? 'layout-vertical-9x16'
                            : 'layout-horizontal-16x9',
                        padded9x16: nextAspect === '9:16',
                        blurPadding: nextAspect === '9:16',
                        resolution: nextAspect === '9:16' ? '1080x1920' : '1920x1080',
                      },
                    });
                  }}
                  className="w-full h-[38px] px-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 text-xs text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[#0066ff]"
                >
                  <option value="16:9">16:9 Landscape (YouTube / Twitch / Kick)</option>
                  <option value="9:16">9:16 Vertical Padded (Instagram Live / Shorts)</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </div>

              {/* Target Video Bitrate */}
              <div>
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300 block mb-1.5">
                  {t('settings.targetVideoBitrate')}
                </label>
                <input
                  type="number"
                  min={1500}
                  max={51000}
                  step={500}
                  value={currentProfile.videoBitrate}
                  onChange={(e) =>
                    updateCurrentProfile({
                      videoBitrate: Math.max(1000, Number(e.target.value) || 6000),
                    })
                  }
                  className="w-full h-[38px] px-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 font-mono text-xs text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[#0066ff]"
                />
              </div>
            </div>

            {/* Scene Layout Assignment */}
            <div>
              <label className="text-xs font-medium text-gray-700 dark:text-gray-300 block mb-1.5">
                {t('settings.sceneLayoutProfile')}
              </label>
              <select
                value={currentProfile.overlayConfig.layoutProfileId || ''}
                onChange={(e) =>
                  updateCurrentProfile({
                    overlayConfig: {
                      ...currentProfile.overlayConfig,
                      layoutProfileId: e.target.value || undefined,
                    },
                  })
                }
                className="w-full h-[38px] px-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 text-xs text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[#0066ff]"
              >
                {layoutProfiles.map((lp) => (
                  <option key={lp.id} value={lp.id}>
                    {lp.name} ({lp.aspectRatio} • {lp.canvasWidth}×{lp.canvasHeight})
                  </option>
                ))}
              </select>
            </div>

            {/* Padding & Overlay Toggles */}
            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 text-xs cursor-pointer">
                <span>{t('settings.smartBlurPadding')}</span>
                <input
                  type="checkbox"
                  checked={Boolean(currentProfile.overlayConfig.blurPadding)}
                  onChange={(e) =>
                    updateCurrentProfile({
                      overlayConfig: {
                        ...currentProfile.overlayConfig,
                        blurPadding: e.target.checked,
                        padded9x16: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#0066ff] w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 text-xs cursor-pointer">
                <span>{t('settings.burnLiveOverlays')}</span>
                <input
                  type="checkbox"
                  checked={currentProfile.overlayConfig.burnOverlays ?? true}
                  onChange={(e) =>
                    updateCurrentProfile({
                      overlayConfig: {
                        ...currentProfile.overlayConfig,
                        burnOverlays: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#0066ff] w-4 h-4"
                />
              </label>
            </div>

            {/* Active Engine Readout */}
            <div className="p-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 text-[11px] font-mono text-gray-500 dark:text-gray-400 flex items-center justify-between">
              <span>Current Studio Bitrate: {n(settings.videoBitrateKbps)} kbps</span>
              <span>Encoder: {settings.hardwareAccel.toUpperCase()}</span>
            </div>
          </div>

          {appliedToast && (
            <div className="p-3 rounded-xl bg-[#0066ff]/10 border border-[#0066ff]/30 text-xs text-[#0066ff] flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Applied profile to FFmpeg engine: {appliedToast}</span>
            </div>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-700/50 bg-gray-50/60 dark:bg-gray-900 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700/50 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer transition"
          >
            {t('modal.close')}
          </button>
          <button
            type="button"
            onClick={handleApplyProfileToEngine}
            className="px-4 py-2 rounded-xl bg-[#0066ff] hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{t('settings.applyProfileOverrides')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
