import React from 'react';
import {
  AlertOctagon,
  Cpu,
  Download,
  Eye,
  LogOut,
  Moon,
  Power,
  Settings2,
  Sliders,
  Terminal,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  AudioNormalizationMode,
  BitrateProfileId,
  GlobalEngineSettings,
  HardwareAccelMode,
  PostStreamPowerAction,
  SystemHealthInfo,
} from '../types/ipc';

interface SettingsViewProps {
  settings: GlobalEngineSettings;
  health: SystemHealthInfo;
  commandPreview: string;
  onUpdateSettings: (patch: Partial<GlobalEngineSettings>) => void;
  onExportConfig?: () => void;
  onImportConfig?: () => void;
  onRequestExitApp?: () => void;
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
  onUpdateSettings,
  onExportConfig,
  onImportConfig,
  onRequestExitApp,
}) => {
  const availableEncoders = health.availableEncoders || [];

  return (
    <div className="h-full overflow-y-auto px-[32px] py-[24px] space-y-6 yt-canvas font-sans">
      {/* Header */}
      <div className="border-b border-[var(--yt-border)] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2.5">
            <Settings2 className="w-5 h-5 text-[#3EA6FF]" />
            <h1 className="yt-title-page">
              Studio Settings — FFmpeg Engine, Hardware &amp; Audio
            </h1>
          </div>
          <p className="yt-text-secondary mt-1">
            Configure hardware encoders, CBR bitrates, EBU R128 audio filters, and Emergency BRB
            Intermission Slate behavior. Unsupported hardware encoders automatically fall back to{' '}
            <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] text-[#2BA640]">
              libx264 -preset veryfast -tune zerolatency
            </code>
            .
          </p>
        </div>

        <div className="text-xs font-mono text-zinc-300 bg-zinc-950 px-3.5 py-2 rounded-lg border border-zinc-800">
          HOST: <strong className="text-emerald-300 uppercase">{health.platform}</strong> (
          {health.arch}) •{' '}
          <span className="text-sky-300">{health.ffmpegSource.toUpperCase()} FFMPEG</span>
        </div>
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

          {/* Emergency Panic BRB Slate Config */}
          <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center gap-2 border-b border-zinc-800/80 pb-3">
              <AlertOctagon className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                Emergency BRB / Intermission Slate
              </h2>
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                Slate Headline Text
              </label>
              <input
                type="text"
                value={settings.brbSlateTitle}
                onChange={(e) => onUpdateSettings({ brbSlateTitle: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-100"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                Slate Subtitle Banner
              </label>
              <input
                type="text"
                value={settings.brbSlateSubtitle}
                onChange={(e) => onUpdateSettings({ brbSlateSubtitle: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-[13px] text-zinc-100"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                Custom Intermission Loop Video Path (Optional)
              </label>
              <input
                type="text"
                value={settings.brbCustomVideoPath || ''}
                onChange={(e) =>
                  onUpdateSettings({ brbCustomVideoPath: e.target.value.trim() || null })
                }
                placeholder="Leave blank to use built-in SMPTE HD Studio Bars"
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 placeholder:text-zinc-500"
              />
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
