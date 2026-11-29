import React, { useState } from 'react';
import {
  AlertOctagon,
  Calendar,
  Cpu,
  Download,
  Eye,
  Film,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Layers,
  LogOut,
  Moon,
  Power,
  Settings2,
  Sliders,
  Smartphone,
  Terminal,
  Tv,
  Type,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  AudioNormalizationMode,
  BitrateProfileId,
  BrbSlateSourceType,
  GlobalEngineSettings,
  HardwareAccelMode,
  PostStreamPowerAction,
  SceneLayoutProfile,
  StreamDestination,
  SystemHealthInfo,
  UiPreferences,
} from '../types/ipc';
import { useI18n } from '../i18n';

interface SettingsViewProps {
  settings: GlobalEngineSettings;
  health: SystemHealthInfo;
  commandPreview: string;
  uiPreferences: UiPreferences;
  destinations: StreamDestination[];
  layoutProfiles: SceneLayoutProfile[];
  onUpdateSettings: (patch: Partial<GlobalEngineSettings>) => void;
  onUpdateUiPreferences: (patch: Partial<UiPreferences>) => void;
  onUpdateDestination?: (id: string, patch: Partial<StreamDestination>) => void;
  onSelectBrbMedia?: (type: 'video' | 'image') => Promise<{ path: string; name: string } | null>;
  onExportConfig?: () => void;
  onImportConfig?: () => void;
  onRequestExitApp?: () => void;
  onClearRemoteCache?: () => Promise<{ ok: boolean; removedFiles: number; freedBytes: number }>;
  onEnsureYtdlp?: () => Promise<{ ok: boolean; available: boolean; version: string; error?: string }>;
}

const HW_ACCEL_OPTIONS: Array<{
  id: HardwareAccelMode;
  label: string;
  codec: string;
  desc: string;
}> = [
  {
    id: 'software',
    label: 'CPU Software (libx264)',
    codec: 'libx264',
    desc: 'Universal cross-platform CBR encoding with zerolatency tuning',
  },
  {
    id: 'vaapi',
    label: 'Linux VA-API (AMD / Intel GPU)',
    codec: 'h264_vaapi',
    desc: 'Direct Linux Mesa / VA-API hardware encoder offload (auto-falls back to libx264 if unavailable)',
  },
  {
    id: 'nvenc',
    label: 'NVIDIA NVENC (h264_nvenc)',
    codec: 'h264_nvenc',
    desc: 'Dedicated NVIDIA GPU NVENC SIP hardware encoding (auto-falls back to libx264 if unavailable)',
  },
  {
    id: 'qsv',
    label: 'Intel QuickSync (h264_qsv)',
    codec: 'h264_qsv',
    desc: 'Intel integrated/Arc GPU QuickSync Video hardware pipeline',
  },
  {
    id: 'videotoolbox',
    label: 'macOS VideoToolbox (Apple Silicon)',
    codec: 'h264_videotoolbox',
    desc: 'Native Apple M-series / Intel media engine hardware acceleration',
  },
];

const AUDIO_NORM_OPTIONS: Array<{
  id: AudioNormalizationMode;
  label: string;
  filter: string;
  desc: string;
}> = [
  {
    id: 'off',
    label: 'Standard Async Resample (Off)',
    filter: 'aresample=async=1',
    desc: 'Preserves original source audio dynamics with PTS drift correction',
  },
  {
    id: 'ebur128',
    label: 'EBU R128 Broadcast Loudnorm (-16 LUFS)',
    filter: 'loudnorm=I=-16:TP=-1.5:LRA=11',
    desc: 'Normalizes loudness to YouTube/Twitch broadcast standard (-16 LUFS, -1.5 dBTP)',
  },
  {
    id: 'compressor',
    label: 'Broadcast Dynamic Range Compressor',
    filter: 'acompressor=threshold=-18dB:ratio=3:attack=20:release=250',
    desc: 'Tames sudden volume peaks and boosts quiet speech in pre-recorded videos',
  },
];

const BITRATE_PROFILES: Array<{
  id: BitrateProfileId;
  label: string;
  bitrateKbps: number;
  badge: string;
  desc: string;
}> = [
  {
    id: 'multistream-safe',
    label: 'Multi-Stream Universal (YouTube + Twitch + Kick)',
    bitrateKbps: 6000,
    badge: '6,000 kbps CBR',
    desc: 'Best when streaming to YouTube, Twitch & Kick simultaneously without exceeding Twitch 6,000 kbps CBR limit.',
  },
  {
    id: 'twitch-1080p60',
    label: 'Twitch 1080p60 Official Max',
    bitrateKbps: 6000,
    badge: '6,000 kbps CBR',
    desc: 'Strict 6,000 kbps CBR + 2s keyframe interval required by Twitch ingest servers.',
  },
  {
    id: 'kick-1080p60',
    label: 'Kick 1080p60 High Quality (AWS IVS)',
    bitrateKbps: 8000,
    badge: '8,000 kbps CBR',
    desc: 'Kick AWS IVS RTMPS maximum 8,000 kbps CBR profile for sharp 1080p60 gameplay.',
  },
  {
    id: 'youtube-1080p60',
    label: 'YouTube 1080p60 High Bitrate',
    bitrateKbps: 10000,
    badge: '10,000 kbps CBR',
    desc: 'YouTube Studio recommended 8,000–12,000 kbps range for crisp 1080p60.',
  },
  {
    id: 'youtube-1440p60',
    label: 'YouTube 1440p60 (2K QHD)',
    bitrateKbps: 18000,
    badge: '18,000 kbps CBR',
    desc: 'YouTube Studio VP9/AV1 transcode tier for 2560×1440 60fps broadcasts.',
  },
  {
    id: 'youtube-4k60',
    label: 'YouTube 4K60 Ultra HD',
    bitrateKbps: 35000,
    badge: '35,000 kbps CBR',
    desc: 'High-throughput 3840×2160 60fps master broadcast profile for YouTube.',
  },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  health,
  commandPreview,
  uiPreferences,
  destinations,
  layoutProfiles,
  onUpdateSettings,
  onUpdateUiPreferences,
  onUpdateDestination,
  onSelectBrbMedia,
  onExportConfig,
  onImportConfig,
  onRequestExitApp,
  onClearRemoteCache,
  onEnsureYtdlp,
}) => {
  const { t } = useI18n();
  const [installingYtdlp, setInstallingYtdlp] = useState(false);
  const [selectedPlatformTab, setSelectedPlatformTab] = useState<'youtube' | 'instagram' | 'twitch' | 'kick' | 'steam'>('youtube');
  const availableEncoders = health.availableEncoders || [];

  const activePlatformDest =
    destinations.find((d) => d.platform === selectedPlatformTab) || destinations[0];

  return (
    <div className="h-full overflow-y-auto px-[32px] py-[24px] space-y-6 yt-canvas font-sans">
      {/* Header */}
      <div className="border-b border-[var(--yt-border)] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2.5">
            <Settings2 className="w-5 h-5 text-[#3EA6FF]" />
            <h1 className="yt-title-page">{t('settings.title')}</h1>
          </div>
          <p className="yt-text-secondary mt-1">
            Configure hardware encoders, CBR bitrates, EBU R128 audio filters, Localization (English / فارسی), and Emergency BRB
            Intermission Slate behavior. Unsupported hardware encoders automatically fall back to{' '}
            <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] text-[#2BA640]">
              libx264 -preset veryfast -tune zerolatency
            </code>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="text-xs font-mono text-zinc-300 bg-zinc-950 px-3.5 py-2 rounded-lg border border-zinc-800">
            HOST: <strong className="text-emerald-300 uppercase">{health.platform}</strong> (
            {health.arch}) •{' '}
            <span className="text-sky-300">{health.ffmpegSource.toUpperCase()} FFMPEG</span> •{' '}
            <span className={health.ytdlpAvailable ? 'text-emerald-300' : 'text-amber-400'}>
              {health.ytdlpAvailable ? `YT-DLP (${health.ytdlpVersion})` : 'YT-DLP AUTO-INSTALLS ON USE'}
            </span>
          </div>
          {!health.ytdlpAvailable && onEnsureYtdlp && (
            <button
              type="button"
              disabled={installingYtdlp}
              onClick={async () => {
                setInstallingYtdlp(true);
                try {
                  await onEnsureYtdlp();
                } finally {
                  setInstallingYtdlp(false);
                }
              }}
              className="text-xs font-mono px-3 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 cursor-pointer disabled:opacity-50"
            >
              {installingYtdlp ? 'Installing yt-dlp...' : 'Install yt-dlp Now'}
            </button>
          )}
          {onClearRemoteCache && (
            <button
              type="button"
              onClick={() => onClearRemoteCache()}
              className="text-xs font-mono px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 hover:border-sky-500/50 text-zinc-300 cursor-pointer"
              title="Delete downloaded YouTube / URL videos from local cache"
            >
              Cache: {health.remoteCacheCount || 0} files (
              {((health.remoteCacheBytes || 0) / (1024 * 1024)).toFixed(1)} MB) — Clear
            </button>
          )}
        </div>
      </div>

      {/* NOVINHUB / BEEHUB LOCALIZATION & DUAL CALENDAR ENGINE + PLATFORM-SPECIFIC PROFILES */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 5 Cols: Language, RTL/LTR & Dual Calendar Engine (Gregorian / Jalali) */}
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700/50 pb-3">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#0066ff]" />
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{t('settings.language')}</h2>
            </div>
            <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-lg bg-[#0066ff]/10 text-[#0066ff] uppercase font-semibold">
              {uiPreferences.locale === 'fa' ? 'RTL • فارسی' : 'LTR • English'}
            </span>
          </div>

          <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">{t('settings.languageHint')}</p>

          <div className="space-y-3">
            {/* Language Switcher */}
            <div>
              <label className="text-xs font-medium text-gray-700 dark:text-gray-300 block mb-1.5">
                {t('settings.language')}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateUiPreferences({
                      locale: 'en',
                      calendarSystem: 'gregorian',
                      weekStartsOn: 0,
                    })
                  }
                  className={`p-3.5 rounded-xl border text-start transition cursor-pointer ${
                    uiPreferences.locale === 'en'
                      ? 'bg-[#0066ff] text-white border-[#0066ff]'
                      : 'bg-gray-50 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700/50 text-gray-800 dark:text-gray-200 hover:border-[#0066ff]/50'
                  }`}
                >
                  <div className="text-xs font-semibold">English (LTR)</div>
                  <div className={`text-[11px] mt-0.5 ${uiPreferences.locale === 'en' ? 'text-white/80' : 'text-gray-500 dark:text-gray-400'}`}>
                    Gregorian default • Sun–Sat
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateUiPreferences({
                      locale: 'fa',
                      calendarSystem: 'jalali',
                      weekStartsOn: 6,
                    })
                  }
                  className={`p-3.5 rounded-xl border text-start transition cursor-pointer ${
                    uiPreferences.locale === 'fa'
                      ? 'bg-[#0066ff] text-white border-[#0066ff]'
                      : 'bg-gray-50 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700/50 text-gray-800 dark:text-gray-200 hover:border-[#0066ff]/50'
                  }`}
                >
                  <div className="text-xs font-semibold">فارسی (Persian RTL)</div>
                  <div className={`text-[11px] mt-0.5 ${uiPreferences.locale === 'fa' ? 'text-white/80' : 'text-gray-500 dark:text-gray-400'}`}>
                    تقویم جلالی (شمسی) • شنبه تا جمعه
                  </div>
                </button>
              </div>
            </div>

            {/* Dual Calendar System & Week Starts On */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300 block mb-1.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#0066ff]" />
                  <span>{t('settings.calendar')}</span>
                </label>
                <select
                  value={uiPreferences.calendarSystem}
                  onChange={(e) =>
                    onUpdateUiPreferences({
                      calendarSystem: e.target.value as 'gregorian' | 'jalali',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700/50 text-xs text-gray-900 dark:text-gray-100 cursor-pointer"
                >
                  <option value="gregorian">{t('calendar.gregorian')}</option>
                  <option value="jalali">{t('calendar.jalali')}</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300 block mb-1.5">
                  {t('settings.weekStart')}
                </label>
                <select
                  value={uiPreferences.weekStartsOn}
                  onChange={(e) =>
                    onUpdateUiPreferences({
                      weekStartsOn: Number(e.target.value) as 0 | 1 | 6,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700/50 text-xs text-gray-900 dark:text-gray-100 cursor-pointer"
                >
                  <option value={6}>{t('settings.saturday')}</option>
                  <option value={0}>{t('settings.sunday')}</option>
                  <option value={1}>{t('settings.monday')}</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Right 7 Cols: Platform-Specific FFmpeg & Layout Overrides (YouTube 16:9 4K vs Instagram 9:16 Vertical) */}
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 dark:border-gray-700/50 pb-3">
            <div className="flex items-center gap-2">
              <Tv className="w-4 h-4 text-[#0066ff]" />
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                {t('settings.platformProfilesTitle')}
              </h2>
            </div>
            <div className="flex items-center gap-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700/50 p-1">
              {(
                [
                  { id: 'youtube', label: 'YouTube 16:9' },
                  { id: 'instagram', label: 'Instagram 9:16' },
                  { id: 'twitch', label: 'Twitch' },
                  { id: 'kick', label: 'Kick' },
                  { id: 'steam', label: 'Steam' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedPlatformTab(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    selectedPlatformTab === tab.id
                      ? 'bg-[#0066ff] text-white'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
            {t('settings.platformProfilesSubtitle')}
          </p>

          {activePlatformDest && (
            <div className="p-4 rounded-xl bg-gray-50/70 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-700/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {selectedPlatformTab === 'instagram' ? (
                    <Smartphone className="w-4 h-4 text-[#0066ff]" />
                  ) : (
                    <Tv className="w-4 h-4 text-[#0066ff]" />
                  )}
                  <span className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                    {activePlatformDest.name} ({activePlatformDest.platform.toUpperCase()})
                  </span>
                </div>
                <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-lg bg-[#0066ff]/10 text-[#0066ff] font-medium">
                  {selectedPlatformTab === 'instagram'
                    ? '9:16 Vertical (1080×1920) • Smart Blur Padding'
                    : selectedPlatformTab === 'youtube'
                      ? '16:9 Landscape (Up to 3840×2160 4K60)'
                      : '16:9 Landscape (1920×1080 60fps CBR)'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-gray-700 dark:text-gray-300 block mb-1">
                    Assigned Scene Layout Profile (Aspect &amp; Padding)
                  </label>
                  <select
                    value={activePlatformDest.layoutProfileId || ''}
                    onChange={(e) =>
                      onUpdateDestination?.(activePlatformDest.id, {
                        layoutProfileId: e.target.value || undefined,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/50 text-xs text-gray-900 dark:text-gray-100 cursor-pointer"
                  >
                    <option value="">Follow Active Studio Layout</option>
                    {layoutProfiles.map((lp) => (
                      <option key={lp.id} value={lp.id}>
                        {lp.name} ({lp.aspectRatio} • {lp.canvasWidth}×{lp.canvasHeight} • {lp.blurredBackgroundFill ? 'blur-pad' : 'fit'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-700 dark:text-gray-300 block mb-1">
                    Recommended Platform Bitrate Preset
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedPlatformTab === 'instagram') {
                          onUpdateDestination?.(activePlatformDest.id, {
                            layoutProfileId: 'layout-vertical-9x16',
                          });
                          onUpdateSettings({
                            bitrateProfile: 'multistream-safe',
                            videoBitrateKbps: 4500,
                          });
                        } else if (selectedPlatformTab === 'youtube') {
                          onUpdateDestination?.(activePlatformDest.id, {
                            layoutProfileId: 'layout-horizontal-16x9',
                          });
                          onUpdateSettings({
                            bitrateProfile: 'youtube-4k60',
                            videoBitrateKbps: 35000,
                          });
                        } else if (selectedPlatformTab === 'twitch') {
                          onUpdateSettings({
                            bitrateProfile: 'twitch-1080p60',
                            videoBitrateKbps: 6000,
                          });
                        } else if (selectedPlatformTab === 'kick') {
                          onUpdateSettings({
                            bitrateProfile: 'kick-1080p60',
                            videoBitrateKbps: 8000,
                          });
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-[#0066ff] hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition"
                    >
                      {selectedPlatformTab === 'instagram'
                        ? 'Apply Instagram 9:16 Vertical + 4,500 kbps Preset'
                        : selectedPlatformTab === 'youtube'
                          ? 'Apply YouTube 16:9 4K60 (35,000 kbps) Preset'
                          : selectedPlatformTab === 'twitch'
                            ? 'Apply Twitch 1080p60 (6,000 kbps CBR) Preset'
                            : selectedPlatformTab === 'kick'
                              ? 'Apply Kick 1080p60 (8,000 kbps CBR) Preset'
                              : 'Apply Steam Store Broadcast 1080p60 Preset'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 7 Cols: Hardware Acceleration & Video/Audio Encoding */}
        <div className="lg:col-span-7 space-y-5">
          {/* Hardware Acceleration Selector */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Hardware Acceleration Backend (Transcode / Guard Mode)
                </h2>
              </div>
              <span className="text-xs text-zinc-400">
                Dynamic boot probe via <code className="font-mono">ffmpeg -encoders</code>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {HW_ACCEL_OPTIONS.map((opt) => {
                const active = settings.hardwareAccel === opt.id;
                const isCodecAvailable =
                  opt.codec === 'libx264' ||
                  availableEncoders.length === 0 ||
                  availableEncoders.includes(opt.codec);

                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ hardwareAccel: opt.id })}
                    className={`p-3.5 rounded-lg border text-left transition cursor-pointer ${
                      active
                        ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-300'
                        : 'bg-zinc-950/90 border-zinc-800 text-zinc-200 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[13px] font-semibold">
                      <span>{opt.label}</span>
                      <code className="font-mono text-xs px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-sky-300">
                        {opt.codec}
                      </code>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1.5 leading-snug">{opt.desc}</p>
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] font-mono">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isCodecAvailable ? 'bg-emerald-500' : 'bg-amber-400'
                        }`}
                      />
                      <span className={isCodecAvailable ? 'text-emerald-400' : 'text-amber-300'}>
                        {isCodecAvailable
                          ? 'Detected in FFmpeg build'
                          : 'Not detected — auto-falls back to libx264'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Platform Bitrate Optimizer Presets (YouTube / Twitch / Kick) */}
            <div className="pt-3 border-t border-zinc-800/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-zinc-200 uppercase tracking-wide">
                  Platform Bitrate Profile (YouTube vs Twitch vs Kick)
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.enforcePlatformBitrateCap ?? true}
                    onChange={(e) =>
                      onUpdateSettings({ enforcePlatformBitrateCap: e.target.checked })
                    }
                    className="accent-emerald-500 w-3.5 h-3.5"
                  />
                  <span>Auto-cap CBR for Twitch (6,000k) &amp; Kick (8,000k)</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {BITRATE_PROFILES.map((prof) => {
                  const isSelected =
                    settings.bitrateProfile === prof.id ||
                    (!settings.bitrateProfile && settings.videoBitrateKbps === prof.bitrateKbps);
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          bitrateProfile: prof.id,
                          videoBitrateKbps: prof.bitrateKbps,
                          keyframeIntervalSec: 2,
                        })
                      }
                      className={`p-3 rounded-lg border text-left transition cursor-pointer ${
                        isSelected
                          ? 'bg-[#3EA6FF]/15 border-[#3EA6FF] text-zinc-100'
                          : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span className="truncate">{prof.label}</span>
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[#2BA640] shrink-0">
                          {prof.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-snug">{prof.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bitrate, Preset & Keyframe Interval Controls */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                  Video Bitrate (kbps)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={51000}
                  step={500}
                  value={settings.videoBitrateKbps}
                  onChange={(e) =>
                    onUpdateSettings({
                      bitrateProfile: 'custom',
                      videoBitrateKbps: Number(e.target.value) || 6000,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                  Audio Bitrate (kbps)
                </label>
                <select
                  value={settings.audioBitrateKbps}
                  onChange={(e) =>
                    onUpdateSettings({ audioBitrateKbps: Number(e.target.value) || 160 })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                >
                  <option value={128}>128 kbps</option>
                  <option value={160}>160 kbps (Recommended)</option>
                  <option value={192}>192 kbps</option>
                  <option value={256}>256 kbps</option>
                  <option value={320}>320 kbps</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                  Encoder Preset
                </label>
                <select
                  value={settings.x264Preset}
                  onChange={(e) =>
                    onUpdateSettings({ x264Preset: e.target.value as any })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                >
                  <option value="ultrafast">ultrafast</option>
                  <option value="superfast">superfast</option>
                  <option value="veryfast">veryfast (Default)</option>
                  <option value="faster">faster</option>
                  <option value="fast">fast</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                  Keyframe Interval
                </label>
                <select
                  value={settings.keyframeIntervalSec}
                  onChange={(e) =>
                    onUpdateSettings({ keyframeIntervalSec: Number(e.target.value) || 2 })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                >
                  <option value={1}>1 Second</option>
                  <option value={2}>2 Seconds (RTMP Standard)</option>
                  <option value={4}>4 Seconds</option>
                </select>
              </div>
            </div>
          </section>

          {/* Audio Normalization Presets */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center gap-2 border-b border-zinc-800/80 pb-3">
              <Volume2 className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                Audio Normalization & Mastering Presets
              </h2>
            </div>

            <div className="space-y-2.5">
              {AUDIO_NORM_OPTIONS.map((opt) => {
                const active = settings.audioNormalization === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ audioNormalization: opt.id })}
                    className={`w-full p-3.5 rounded-lg border text-left transition cursor-pointer ${
                      active
                        ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-300'
                        : 'bg-zinc-950/90 border-zinc-800 text-zinc-200 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[13px] font-semibold">
                      <span>{opt.label}</span>
                      <code className="font-mono text-xs px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-emerald-300">
                        {opt.filter}
                      </code>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right 5 Cols: Post-Stream Auto Sleep/Shutdown, Emergency BRB Slate, Live Preview & Custom FFmpeg Flags */}
        <div className="lg:col-span-5 space-y-5">
          {/* Post-Stream Auto Sleep / Auto Shut Down Card */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
              <div className="flex items-center gap-2">
                <Power className="w-4 h-4 text-[#FF0000]" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Post-Stream Power Automation (Auto Sleep / Shut Down)
                </h2>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-300 uppercase">
                {health.platform} Ready
              </span>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Automatically put your computer to sleep, shut it down, or close LocalStreamer after
              your late-night broadcast reaches EOF (Single or Sequential mode). Includes a safety
              countdown modal so you can cancel anytime.
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  {
                    id: 'none',
                    label: 'Keep System Awake',
                    desc: 'Do nothing when stream finishes',
                    icon: Eye,
                  },
                  {
                    id: 'sleep',
                    label: 'Auto Sleep / Suspend',
                    desc: 'Suspend OS to RAM after EOF',
                    icon: Moon,
                  },
                  {
                    id: 'shutdown',
                    label: 'Auto Shut Down OS',
                    desc: 'Power off machine completely',
                    icon: Power,
                  },
                  {
                    id: 'quit-app',
                    label: 'Quit LocalStreamer',
                    desc: 'Exit studio app cleanly',
                    icon: LogOut,
                  },
                ] as Array<{
                  id: PostStreamPowerAction;
                  label: string;
                  desc: string;
                  icon: React.ComponentType<{ className?: string }>;
                }>
              ).map((opt) => {
                const Icon = opt.icon;
                const active = (settings.postStreamAction || 'none') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ postStreamAction: opt.id })}
                    className={`p-3 rounded-lg border text-left transition cursor-pointer ${
                      active
                        ? opt.id === 'shutdown'
                          ? 'bg-[#FF0000]/15 border-[#FF0000] text-zinc-100'
                          : 'bg-[#3EA6FF]/15 border-[#3EA6FF] text-zinc-100'
                        : 'bg-zinc-950/90 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{opt.label}</span>
                      <Icon
                        className={`w-3.5 h-3.5 ${
                          active
                            ? opt.id === 'shutdown'
                              ? 'text-[#FF0000]'
                              : 'text-[#3EA6FF]'
                            : 'text-zinc-400'
                        }`}
                      />
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div>
                <label className="text-xs font-medium text-zinc-200 block">
                  Safety Grace Countdown Delay
                </label>
                <span className="text-[11px] text-zinc-400">
                  Time to cancel before OS Sleep / Shut Down executes
                </span>
              </div>
              <select
                value={settings.postStreamDelaySec || 60}
                onChange={(e) =>
                  onUpdateSettings({ postStreamDelaySec: Number(e.target.value) || 60 })
                }
                className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 font-mono cursor-pointer"
              >
                <option value={15}>15 seconds</option>
                <option value={30}>30 seconds</option>
                <option value={60}>60 seconds (Recommended)</option>
                <option value={120}>2 minutes (120s)</option>
                <option value={300}>5 minutes (300s)</option>
              </select>
            </div>
          </section>

          {/* Emergency Panic BRB Intermission Studio Config */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
              <div className="flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 text-amber-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  BRB Intermission Studio (Panic / Break Slate)
                </h2>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-amber-300 uppercase tracking-wider font-semibold">
                Mode: {settings.brbSlateSourceType || 'slate'}
              </span>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              When you click the <strong>BRB Slate</strong> button, the main playlist video seamlessly pauses at the exact second and loops your selected BRB intermission media. Upon clicking <strong>Resume Live</strong>, streaming continues from the exact paused position.
            </p>

            {/* Source Type Selector Grid (4 types) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                {
                  id: 'slate' as BrbSlateSourceType,
                  label: 'Text Slate',
                  desc: 'Studio title & subtitle card',
                  icon: Type,
                },
                {
                  id: 'video' as BrbSlateSourceType,
                  label: 'Video Loop',
                  desc: 'Infinite custom video loop',
                  icon: Film,
                },
                {
                  id: 'image' as BrbSlateSourceType,
                  label: 'Still Image',
                  desc: 'High-res card or poster',
                  icon: ImageIcon,
                },
                {
                  id: 'layout' as BrbSlateSourceType,
                  label: 'Layout Overlays',
                  desc: 'BRB with active live chat',
                  icon: Layers,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = (settings.brbSlateSourceType || 'slate') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ brbSlateSourceType: opt.id })}
                    className={`p-2.5 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between ${
                      active
                        ? 'bg-amber-500/15 border-amber-500/60 text-zinc-100 shadow-sm'
                        : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <Icon className={`w-4 h-4 ${active ? 'text-amber-400' : 'text-zinc-400'}`} />
                      {active && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                      )}
                    </div>
                    <div className="mt-2">
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[10px] text-zinc-400 mt-0.5 leading-tight">{opt.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Media File Pickers for Video & Image modes */}
            {(settings.brbSlateSourceType === 'video' || (!settings.brbSlateSourceType && settings.brbCustomVideoPath)) && (
              <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-amber-400" />
                    <span>Custom Intermission Video Loop</span>
                  </label>
                  {onSelectBrbMedia && (
                    <button
                      type="button"
                      onClick={() => onSelectBrbMedia('video')}
                      className="px-2.5 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-amber-300 flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>Browse Video...</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={settings.brbCustomVideoPath || ''}
                    onChange={(e) =>
                      onUpdateSettings({ brbCustomVideoPath: e.target.value.trim() || null })
                    }
                    placeholder="Select or enter video path (.mp4, .mov, .mkv)"
                    className="flex-1 px-3 py-1.5 rounded bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100 placeholder:text-zinc-500"
                  />
                  {settings.brbCustomVideoPath && (
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ brbCustomVideoPath: null })}
                      className="p-1.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                      title="Clear custom video"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {settings.brbSlateSourceType === 'image' && (
              <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                    <span>Custom Intermission Still Image</span>
                  </label>
                  {onSelectBrbMedia && (
                    <button
                      type="button"
                      onClick={() => onSelectBrbMedia('image')}
                      className="px-2.5 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-amber-300 flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>Browse Image...</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={settings.brbCustomImagePath || ''}
                    onChange={(e) =>
                      onUpdateSettings({ brbCustomImagePath: e.target.value.trim() || null })
                    }
                    placeholder="Select or enter image path (.png, .jpg, .webp)"
                    className="flex-1 px-3 py-1.5 rounded bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100 placeholder:text-zinc-500"
                  />
                  {settings.brbCustomImagePath && (
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ brbCustomImagePath: null })}
                      className="p-1.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                      title="Clear custom image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Text Customization Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">
                  Headline Text
                </label>
                <input
                  type="text"
                  value={settings.brbSlateTitle}
                  onChange={(e) => onUpdateSettings({ brbSlateTitle: e.target.value })}
                  placeholder="BE RIGHT BACK"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-100"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">
                  Subtitle Banner
                </label>
                <input
                  type="text"
                  value={settings.brbSlateSubtitle}
                  onChange={(e) => onUpdateSettings({ brbSlateSubtitle: e.target.value })}
                  placeholder="STREAM INTERMISSION • STAND BY"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-100"
                />
              </div>
            </div>

            {/* Colors and Overlays Toggle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">
                  Card Background Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={settings.brbBackgroundColor || '#0f172a'}
                    onChange={(e) => onUpdateSettings({ brbBackgroundColor: e.target.value })}
                    className="w-8 h-8 rounded border border-zinc-700 bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={settings.brbBackgroundColor || '#0f172a'}
                    onChange={(e) => onUpdateSettings({ brbBackgroundColor: e.target.value })}
                    className="flex-1 px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-200"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">
                  Accent Highlight Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={settings.brbAccentColor || '#3EA6FF'}
                    onChange={(e) => onUpdateSettings({ brbAccentColor: e.target.value })}
                    className="w-8 h-8 rounded border border-zinc-700 bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={settings.brbAccentColor || '#3EA6FF'}
                    onChange={(e) => onUpdateSettings({ brbAccentColor: e.target.value })}
                    className="flex-1 px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-200"
                  />
                </div>
              </div>
            </div>

            <label className="flex items-center justify-between p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 cursor-pointer">
              <span className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-[#3EA6FF]" />
                <span>Burn live chat &amp; banner overlays on top of BRB stream</span>
              </span>
              <input
                type="checkbox"
                checked={settings.brbIncludeLiveOverlays ?? true}
                onChange={(e) => onUpdateSettings({ brbIncludeLiveOverlays: e.target.checked })}
                className="accent-amber-500 w-3.5 h-3.5"
              />
            </label>

            {/* Live Simulated BRB Preview Box */}
            <div className="mt-2 p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-1.5">
              <div className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider flex items-center justify-between">
                <span>Intermission Preview (Simulated)</span>
                <span className="text-amber-400 font-mono">Loop Active</span>
              </div>
              <div
                style={{
                  backgroundColor: settings.brbBackgroundColor || '#0f172a',
                  borderColor: settings.brbAccentColor || '#3EA6FF',
                }}
                className="relative rounded-md p-4 text-center border overflow-hidden min-h-[90px] flex flex-col items-center justify-center"
              >
                <div
                  style={{ backgroundColor: settings.brbAccentColor || '#3EA6FF' }}
                  className="absolute top-0 left-0 right-0 h-1"
                />
                <div
                  style={{ backgroundColor: settings.brbAccentColor || '#3EA6FF' }}
                  className="absolute bottom-0 left-0 right-0 h-1"
                />
                <div className="text-sm font-extrabold tracking-wider text-white drop-shadow">
                  {settings.brbSlateTitle || 'BE RIGHT BACK'}
                </div>
                <div
                  style={{ color: settings.brbAccentColor || '#3EA6FF' }}
                  className="text-xs font-semibold mt-0.5 tracking-wide"
                >
                  {settings.brbSlateSubtitle || 'STREAM INTERMISSION • STAND BY'}
                </div>
                {(settings.brbSlateSourceType === 'video' || settings.brbSlateSourceType === 'image') && (
                  <div className="mt-1 text-[10px] text-zinc-400 font-mono">
                    Source: {settings.brbSlateSourceType === 'video' ? (settings.brbCustomVideoPath || 'Built-in loop') : (settings.brbCustomImagePath || 'Built-in card')}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Live Preview Monitor Settings */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-purple-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Studio Monitor Frame Extraction (pipe:3)
                </h2>
              </div>

              <input
                type="checkbox"
                checked={settings.enableLivePreviewThumbnails}
                onChange={(e) =>
                  onUpdateSettings({ enableLivePreviewThumbnails: e.target.checked })
                }
                className="accent-emerald-500 w-4 h-4 cursor-pointer"
              />
            </div>

            <p className="text-[13px] text-zinc-300 leading-relaxed">
              Streams 320×180 MJPEG frames via <code className="font-mono text-xs">pipe:3</code> at
              2 FPS while keeping the primary broadcast video stream in pure{' '}
              <code className="font-mono text-xs text-emerald-300">-c:v copy</code>.
            </p>
          </section>

          {/* Custom FFmpeg CLI Flags & Live Command Preview */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                Custom Additional FFmpeg Flags
              </h2>
            </div>

            <input
              type="text"
              value={settings.customFfmpegFlags}
              onChange={(e) => onUpdateSettings({ customFfmpegFlags: e.target.value })}
              placeholder="e.g. -threads 4 -profile:v high"
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 placeholder:text-zinc-500"
            />

            <div className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                <span>Generated Pipeline Command Preview</span>
              </div>
              <pre className="font-mono text-xs text-emerald-300 whitespace-pre-wrap break-all leading-relaxed">
                {commandPreview}
              </pre>
            </div>
          </section>

          {/* Studio Configuration Backup, Restore & Application Exit */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-[#3EA6FF]" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Studio Backup, Restore &amp; Application Lifecycle
                </h2>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-400">
                v1.0.0
              </span>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Export your RTMP destinations, metadata templates, and encoder profiles to a portable
              JSON file, or safely exit LocalStreamer Studio when running in Fullscreen or Steam
              Deck Gaming Mode.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <button
                type="button"
                onClick={onExportConfig}
                className="px-3.5 py-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-200 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Download className="w-3.5 h-3.5 text-[#3EA6FF]" />
                <span>Export Config</span>
              </button>
              <button
                type="button"
                onClick={onImportConfig}
                className="px-3.5 py-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-200 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Upload className="w-3.5 h-3.5 text-[#2BA640]" />
                <span>Import Config</span>
              </button>
              <button
                type="button"
                onClick={onRequestExitApp}
                className="px-3.5 py-2.5 rounded-lg bg-[#CC0000]/15 hover:bg-[#CC0000]/25 border border-[#FF0000]/40 text-xs font-semibold text-[#FF0000] flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <LogOut className="w-3.5 h-3.5 text-[#FF0000]" />
                <span>Exit Studio</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
