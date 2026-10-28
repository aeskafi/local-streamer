import React from 'react';
import {
  AlertOctagon,
  Cpu,
  Eye,
  Settings2,
  Sliders,
  Terminal,
  Volume2,
} from 'lucide-react';
import {
  AudioNormalizationMode,
  GlobalEngineSettings,
  HardwareAccelMode,
  SystemHealthInfo,
} from '../types/ipc';

interface SettingsViewProps {
  settings: GlobalEngineSettings;
  health: SystemHealthInfo;
  commandPreview: string;
  onUpdateSettings: (patch: Partial<GlobalEngineSettings>) => void;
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
    desc: 'Direct Linux Mesa / VA-API hardware encoder offload',
  },
  {
    id: 'nvenc',
    label: 'NVIDIA NVENC (h264_nvenc)',
    codec: 'h264_nvenc',
    desc: 'Dedicated NVIDIA GPU NVENC SIP hardware encoding',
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

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  health,
  commandPreview,
  onUpdateSettings,
}) => {
  return (
    <div className="h-full overflow-y-auto p-4 space-y-4 font-mono">
      {/* Header */}
      <div className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-emerald-400" />
            <h1 className="text-sm font-bold uppercase tracking-wider text-slate-100">
              Global FFmpeg Engine, Hardware Acceleration & Audio Normalization
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Fine-tune hardware encoders, CBR bitrates, EBU R128 audio filters, and Emergency BRB
            Intermission Slate behavior.
          </p>
        </div>

        <div className="text-xs text-slate-400 bg-slate-950 px-3 py-1.5 rounded border border-slate-800">
          HOST: <strong className="text-emerald-300 uppercase">{health.platform}</strong> (
          {health.arch}) •{' '}
          <span className="text-cyan-300">{health.ffmpegSource.toUpperCase()} FFMPEG</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left 7 Cols: Hardware Acceleration & Video/Audio Encoding */}
        <div className="lg:col-span-7 space-y-4">
          {/* Hardware Acceleration Selector */}
          <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-2.5">
              <Cpu className="w-4 h-4 text-cyan-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                Hardware Acceleration Backend
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {HW_ACCEL_OPTIONS.map((opt) => {
                const active = settings.hardwareAccel === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ hardwareAccel: opt.id })}
                    className={`p-3 rounded-lg border text-left transition cursor-pointer ${
                      active
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{opt.label}</span>
                      <code className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-cyan-300">
                        {opt.codec}
                      </code>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">{opt.desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Bitrate, Preset & Keyframe Interval Controls */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div>
                <label className="text-[10px] text-slate-400 uppercase block mb-1">
                  Video Bitrate (kbps)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={25000}
                  step={500}
                  value={settings.videoBitrateKbps}
                  onChange={(e) =>
                    onUpdateSettings({ videoBitrateKbps: Number(e.target.value) || 4500 })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 uppercase block mb-1">
                  Audio Bitrate (kbps)
                </label>
                <select
                  value={settings.audioBitrateKbps}
                  onChange={(e) =>
                    onUpdateSettings({ audioBitrateKbps: Number(e.target.value) || 160 })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
                >
                  <option value={128}>128 kbps</option>
                  <option value={160}>160 kbps (Recommended)</option>
                  <option value={192}>192 kbps</option>
                  <option value={256}>256 kbps</option>
                  <option value={320}>320 kbps</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] text-slate-400 uppercase block mb-1">
                  Encoder Preset
                </label>
                <select
                  value={settings.x264Preset}
                  onChange={(e) =>
                    onUpdateSettings({ x264Preset: e.target.value as any })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
                >
                  <option value="ultrafast">ultrafast</option>
                  <option value="superfast">superfast</option>
                  <option value="veryfast">veryfast (Default)</option>
                  <option value="faster">faster</option>
                  <option value="fast">fast</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] text-slate-400 uppercase block mb-1">
                  Keyframe Interval
                </label>
                <select
                  value={settings.keyframeIntervalSec}
                  onChange={(e) =>
                    onUpdateSettings({ keyframeIntervalSec: Number(e.target.value) || 2 })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
                >
                  <option value={1}>1 Second</option>
                  <option value={2}>2 Seconds (RTMP Standard)</option>
                  <option value={4}>4 Seconds</option>
                </select>
              </div>
            </div>
          </section>

          {/* Audio Normalization Presets */}
          <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-2.5">
              <Volume2 className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                Audio Normalization & Mastering Presets
              </h2>
            </div>

            <div className="space-y-2">
              {AUDIO_NORM_OPTIONS.map((opt) => {
                const active = settings.audioNormalization === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ audioNormalization: opt.id })}
                    className={`w-full p-3 rounded-lg border text-left transition cursor-pointer ${
                      active
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{opt.label}</span>
                      <code className="text-[10px] px-2 py-0.5 rounded bg-slate-900 text-emerald-300">
                        {opt.filter}
                      </code>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right 5 Cols: Emergency BRB Slate, Live Preview & Custom FFmpeg Flags */}
        <div className="lg:col-span-5 space-y-4">
          {/* Emergency Panic BRB Slate Config */}
          <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-2.5">
              <AlertOctagon className="w-4 h-4 text-amber-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                Emergency BRB / Intermission Slate
              </h2>
            </div>

            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">
                Slate Headline Text
              </label>
              <input
                type="text"
                value={settings.brbSlateTitle}
                onChange={(e) => onUpdateSettings({ brbSlateTitle: e.target.value })}
                className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">
                Slate Subtitle Banner
              </label>
              <input
                type="text"
                value={settings.brbSlateSubtitle}
                onChange={(e) => onUpdateSettings({ brbSlateSubtitle: e.target.value })}
                className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">
                Custom Intermission Loop Video Path (Optional)
              </label>
              <input
                type="text"
                value={settings.brbCustomVideoPath || ''}
                onChange={(e) =>
                  onUpdateSettings({ brbCustomVideoPath: e.target.value.trim() || null })
                }
                placeholder="Leave blank to use built-in SMPTE HD Studio Bars"
                className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
              />
            </div>
          </section>

          {/* Live Preview Monitor Settings */}
          <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-purple-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Studio Monitor Frame Extraction
                </h2>
              </div>

              <input
                type="checkbox"
                checked={settings.enableLivePreviewThumbnails}
                onChange={(e) =>
                  onUpdateSettings({ enableLivePreviewThumbnails: e.target.checked })
                }
                className="accent-emerald-500 w-4 h-4"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-400 uppercase block mb-1">
                Thumbnail Extraction Interval (Seconds)
              </label>
              <select
                value={settings.previewIntervalSec}
                onChange={(e) =>
                  onUpdateSettings({ previewIntervalSec: Number(e.target.value) || 3 })
                }
                className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value={2}>Every 2 Seconds</option>
                <option value={3}>Every 3 Seconds (Recommended)</option>
                <option value={5}>Every 5 Seconds (Ultra Low CPU)</option>
              </select>
            </div>
          </section>

          {/* Custom FFmpeg CLI Flags & Live Command Preview */}
          <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                Custom Additional FFmpeg Flags
              </h2>
            </div>

            <input
              type="text"
              value={settings.customFfmpegFlags}
              onChange={(e) => onUpdateSettings({ customFfmpegFlags: e.target.value })}
              placeholder="e.g. -threads 4 -profile:v high"
              className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200"
            />

            <div className="p-3 rounded bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 uppercase">
                <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                <span>Generated Pipeline Command Preview</span>
              </div>
              <pre className="text-[11px] text-emerald-300 whitespace-pre-wrap break-all leading-relaxed">
                {commandPreview}
              </pre>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
