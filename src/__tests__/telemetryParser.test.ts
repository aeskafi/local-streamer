import { describe, expect, it } from 'vitest';
import path from 'path';
import {
  ASTATS_METADATA_FILTER,
  buildBrbSlateFfmpegCommand,
  buildFfmpegMultiStreamCommand,
  buildTeeMuxerArgument,
  formatMsToTimecode,
  parseAudioStatsLine,
  parseAvailableEncodersOutput,
  parseProgressBlock,
  parseStderrLine,
  parseTimecodeToMs,
  PREVIEW_PIPE_VF,
  resolveVideoEncoder,
} from '../../electron/telemetryParser';
import { FfmpegEngine } from '../../electron/ffmpegEngine';
import { decryptTokenPayload, encryptTokenPayload } from '../../electron/auth/oauthServer';
import { searchTwitchCategoriesCatalog } from '../../electron/preFlightSync';
import { DEFAULT_SETTINGS } from '../../electron/storage';
import { StreamDestination } from '../../electron/types';

describe('FFmpeg Telemetry Parser & Tee-Muxer Command Builder', () => {
  it('converts timecodes to milliseconds and back accurately', () => {
    const ms = parseTimecodeToMs('00:01:05.50');
    expect(ms).toBe(65500);
    expect(formatMsToTimecode(ms)).toBe('00:01:05.50');
  });

  it('parses -progress pipe:1 output chunks', () => {
    const chunk = [
      'frame=300',
      'fps=30.00',
      'bitrate=2450.4kbits/s',
      'out_time_ms=10000000',
      'out_time=00:00:10.000000',
      'drop_frames=2',
      'speed=1.01x',
      'progress=continue',
    ].join('\n');

    const parsed = parseProgressBlock(chunk);
    expect(parsed.frame).toBe(300);
    expect(parsed.fps).toBe(30);
    expect(parsed.bitrateKbps).toBe(2450.4);
    expect(parsed.outTimeMs).toBe(10000);
    expect(parsed.outTimeFormatted).toBe('00:00:10.00');
    expect(parsed.droppedFrames).toBe(2);
    expect(parsed.speed).toBe(1.01);
    expect(parsed.progressState).toBe('continue');
  });

  it('parses classic stderr progress lines', () => {
    const line =
      'frame=  450 fps= 29.97 q=-1.0 size=    4120kB time=00:00:15.00 bitrate=2250.1kbits/s dup=0 drop=1 speed=1.00x';
    const parsed = parseStderrLine(line);
    expect(parsed).not.toBeNull();
    expect(parsed?.frame).toBe(450);
    expect(parsed?.fps).toBe(29.97);
    expect(parsed?.outTimeMs).toBe(15000);
    expect(parsed?.bitrateKbps).toBe(2250.1);
    expect(parsed?.droppedFrames).toBe(1);
    expect(parsed?.speed).toBe(1.0);
  });

  it('builds resilient -f tee command matching multi-platform specification', () => {
    const destinations: StreamDestination[] = [
      {
        id: 'yt',
        platform: 'youtube',
        name: 'YouTube Live',
        rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: 'yt-secret-key-1234',
        enabled: true,
        status: 'idle',
      },
      {
        id: 'tw',
        platform: 'twitch',
        name: 'Twitch',
        rtmpUrl: 'rtmp://live.twitch.tv/app',
        streamKey: 'tw-secret-key-5678',
        enabled: true,
        status: 'idle',
      },
    ];

    const teeArg = buildTeeMuxerArgument(destinations, false);
    expect(teeArg).toBe(
      '[f=flv:flvflags=no_duration_filesize:onfail=ignore]rtmp://a.rtmp.youtube.com/live2/yt-secret-key-1234|[f=flv:flvflags=no_duration_filesize:onfail=ignore]rtmp://live.twitch.tv/app/tw-secret-key-5678'
    );

    const { args, displayCommand } = buildFfmpegMultiStreamCommand('/videos/sample.mp4', destinations, {
      maskKeys: true,
    });
    expect(displayCommand).toBe(
      'ffmpeg -re -i "/videos/sample.mp4" -re -i "/videos/sample.mp4" -map 0:v:0 -map 1:a:0? -c:v copy -tag:v 7 -c:a aac -b:a 160k -af aresample=async=1 -flags +global_header -f tee "[f=flv:flvflags=no_duration_filesize:onfail=ignore]rtmp://a.rtmp.youtube.com/live2/yt-••••234|[f=flv:flvflags=no_duration_filesize:onfail=ignore]rtmp://live.twitch.tv/app/tw-••••678"'
    );
    expect(args[args.length - 1]).toBe(
      '[f=flv:flvflags=no_duration_filesize:onfail=ignore]rtmp://a.rtmp.youtube.com/live2/yt-secret-key-1234|[f=flv:flvflags=no_duration_filesize:onfail=ignore]rtmp://live.twitch.tv/app/tw-secret-key-5678'
    );
  });

  it('builds Buffer Guard (+3s pre / +3s post CBR) command when bufferGuard is enabled', () => {
    const destinations: StreamDestination[] = [
      {
        id: 'yt',
        platform: 'youtube',
        name: 'YouTube Live',
        rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: 'yt-secret-key-1234',
        enabled: true,
        status: 'idle',
      },
    ];

    const { args, displayCommand } = buildFfmpegMultiStreamCommand('/videos/clip.mp4', destinations, {
      maskKeys: true,
      bufferGuard: true,
      fps: 25,
      preRollSec: 3,
      postRollSec: 3,
    });
    expect(displayCommand).toContain('tpad=start_duration=3:start_mode=clone:stop_duration=3:stop_mode=clone');
    expect(displayCommand).toContain('adelay=3000:all=1,apad=pad_dur=3');
    expect(args).toContain('libx264');
  });

  it('applies hardware acceleration (NVENC) and EBU R128 loudnorm audio filters from GlobalEngineSettings', () => {
    const destinations: StreamDestination[] = [
      {
        id: 'yt',
        platform: 'youtube',
        name: 'YouTube Live',
        rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: 'yt-secret-key-1234',
        enabled: true,
        status: 'idle',
      },
    ];

    const { args, displayCommand } = buildFfmpegMultiStreamCommand('/videos/clip.mp4', destinations, {
      maskKeys: true,
      bufferGuard: true,
      settings: {
        ...DEFAULT_SETTINGS,
        hardwareAccel: 'nvenc',
        audioNormalization: 'ebur128',
        videoBitrateKbps: 6000,
      },
    });
    expect(args).toContain('h264_nvenc');
    expect(displayCommand).toContain('loudnorm=I=-16:TP=-1.5:LRA=11');
    expect(displayCommand).toContain('-b:v 6000k');

    const brb = buildBrbSlateFfmpegCommand(destinations, DEFAULT_SETTINGS, true);
    expect(brb.displayCommand).toContain('smptehdbars=size=1280x720:rate=30');
  });

  it('encrypts and decrypts OAuth 2.0 token payloads and searches Twitch categories', async () => {
    const now = Date.now();
    const encrypted = encryptTokenPayload({
      accessToken: 'test_access_123',
      refreshToken: 'test_refresh_456',
      obtainedAt: now,
      expiresAt: now + 3600000,
      provider: 'youtube',
    });
    expect(encrypted.blob.length).toBeGreaterThan(10);

    const decrypted = decryptTokenPayload(encrypted.blob);
    expect(decrypted?.accessToken).toBe('test_access_123');
    expect(decrypted?.refreshToken).toBe('test_refresh_456');

    const categories = await searchTwitchCategoriesCatalog('Science');
    expect(categories.length).toBeGreaterThan(0);
    expect(categories[0].name).toContain('Science');
  });

  it('attaches pipe:3 MJPEG confidence preview and astats audio metadata while keeping -c:v copy intact', () => {
    const destinations: StreamDestination[] = [
      {
        id: 'yt',
        platform: 'youtube',
        name: 'YouTube Live',
        rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: 'yt-secret-key-1234',
        enabled: true,
        status: 'idle',
      },
    ];

    const { args } = buildFfmpegMultiStreamCommand('/videos/sample.mp4', destinations, {
      bufferGuard: false,
      enablePreviewPipe: true,
      enableAudioStats: true,
    });

    expect(args).toContain('copy');
    expect(args).toContain(PREVIEW_PIPE_VF);
    expect(args).toContain('pipe:3');
    expect(args.join(' ')).toContain(ASTATS_METADATA_FILTER);

    const parsedL = parseAudioStatsLine('[Parsed_ametadata_1] lavfi.astats.1.Peak_level=-11.4');
    const parsedR = parseAudioStatsLine('lavfi.astats.2.Peak_level=-3.2');
    const parsedInf = parseAudioStatsLine('lavfi.astats.Overall.Peak_level=-inf');
    expect(parsedL?.leftPeakDb).toBe(-11.4);
    expect(parsedR?.rightPeakDb).toBe(-3.2);
    expect(parsedInf?.overallPeakDb).toBe(-60);
  });

  it('falls back to libx264 when h264_vaapi or h264_nvenc is missing from availableEncoders', () => {
    const sampleEncodersOutput = [
      'Encoders:',
      ' V..... = Video',
      ' A..... = Audio',
      ' ------',
      ' V....D libx264              libx264 H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10 (codec h264)',
      ' A....D aac                  AAC (Advanced Audio Coding)',
    ].join('\n');

    const available = parseAvailableEncodersOutput(sampleEncodersOutput);
    expect(available).toContain('libx264');
    expect(available).not.toContain('h264_vaapi');

    const resolved = resolveVideoEncoder('vaapi', available);
    expect(resolved.encoder).toBe('libx264');
    expect(resolved.requestedEncoder).toBe('h264_vaapi');
    expect(resolved.fellBack).toBe(true);

    const destinations: StreamDestination[] = [
      {
        id: 'yt',
        platform: 'youtube',
        name: 'YouTube Live',
        rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: 'yt-secret-key-1234',
        enabled: true,
        status: 'idle',
      },
    ];

    const cmd = buildFfmpegMultiStreamCommand('/videos/clip.mp4', destinations, {
      bufferGuard: true,
      availableEncoders: available,
      settings: {
        ...DEFAULT_SETTINGS,
        hardwareAccel: 'vaapi',
      },
    });
    expect(cmd.fellBackToSoftware).toBe(true);
    expect(cmd.resolvedEncoder).toBe('libx264');
    expect(cmd.args).toContain('libx264');
    expect(cmd.args).toContain('zerolatency');
    expect(cmd.args).not.toContain('h264_vaapi');
  });

  it('resolves host FFmpeg/FFprobe binaries and probes video metadata', async () => {
    const engine = new FfmpegEngine();
    const health = engine.getSystemHealth();
    expect(health.ffmpegAvailable).toBe(true);

    const fs = await import('fs');
    const candidate = fs.existsSync(path.resolve(process.cwd(), 'sample.mp4'))
      ? path.resolve(process.cwd(), 'sample.mp4')
      : '/home/deck/Desktop/Free_Test_Data_15MB_MP4.mp4';

    if (fs.existsSync(candidate)) {
      const item = await engine.probeMediaFile(candidate);
      expect(item.probed).toBe(true);
      expect(item.durationSec).toBeGreaterThan(0);
      expect(item.sizeBytes).toBeGreaterThan(0);
    }
  });
});
