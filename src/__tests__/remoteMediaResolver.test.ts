import { describe, expect, it } from 'vitest';
import {
  isRemoteUrl,
  parseYouTubeUrl,
  inspectRemoteUrl,
} from '../../electron/remoteMediaResolver';
import { buildFfmpegMultiStreamCommand } from '../../electron/telemetryParser';
import { StreamDestination } from '../../electron/types';

const TEST_DEST: StreamDestination[] = [
  {
    id: 'yt-1',
    platform: 'youtube',
    name: 'YouTube',
    rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
    streamKey: 'test-key-123',
    enabled: true,
    status: 'idle',
  },
];

describe('Remote Media Resolver & URL Streaming', () => {
  it('recognizes HTTP/HTTPS URLs vs local paths', () => {
    expect(isRemoteUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
    expect(isRemoteUrl('http://cdn.example.com/video.mp4')).toBe(true);
    expect(isRemoteUrl('/home/deck/Videos/test.mp4')).toBe(false);
    expect(isRemoteUrl('C:\\Videos\\test.mp4')).toBe(false);
  });

  it('parses YouTube video, shorts, youtu.be, and playlist URLs', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=abc123XYZ')).toEqual({
      isYouTube: true,
      kind: 'youtube-video',
      videoId: 'abc123XYZ',
      playlistId: undefined,
    });

    expect(parseYouTubeUrl('https://youtu.be/abc123XYZ?t=42')).toEqual({
      isYouTube: true,
      kind: 'youtube-video',
      videoId: 'abc123XYZ',
      playlistId: undefined,
    });

    expect(parseYouTubeUrl('https://www.youtube.com/shorts/shortId99')).toEqual({
      isYouTube: true,
      kind: 'youtube-video',
      videoId: 'shortId99',
      playlistId: undefined,
    });

    expect(
      parseYouTubeUrl('https://www.youtube.com/playlist?list=PL1234567890ABCDEF')
    ).toEqual({
      isYouTube: true,
      kind: 'youtube-playlist',
      videoId: undefined,
      playlistId: 'PL1234567890ABCDEF',
    });

    expect(parseYouTubeUrl('https://cdn.example.com/archive/old-stream.mp4')).toEqual({
      isYouTube: false,
      kind: 'direct-url',
    });
  });

  it('inspects direct video URLs without requiring yt-dlp', async () => {
    const res = await inspectRemoteUrl('https://example.com/media/retro-show.mp4');
    expect(res.ok).toBe(true);
    expect(res.kind).toBe('direct-url');
    expect(res.entries).toHaveLength(1);
    expect(res.entries[0].title).toBe('retro-show.mp4');
    expect(res.entries[0].url).toBe('https://example.com/media/retro-show.mp4');
  }, 15000);

  it('prepends FFmpeg reconnect flags for remote HTTP/HTTPS inputs', () => {
    const { args } = buildFfmpegMultiStreamCommand(
      'https://cdn.example.com/live/archive.mp4',
      TEST_DEST,
      {
        maskKeys: true,
        forceTranscode: true,
      }
    );

    const reconnectIdx = args.indexOf('-reconnect');
    const inputIdx = args.indexOf('-i');
    expect(reconnectIdx).toBeGreaterThan(-1);
    expect(inputIdx).toBeGreaterThan(reconnectIdx);
    expect(args[reconnectIdx + 1]).toBe('1');
    expect(args).toContain('-reconnect_streamed');
    expect(args).toContain('-reconnect_delay_max');
  });

  it('does not add HTTP reconnect flags for local file inputs', () => {
    const { args } = buildFfmpegMultiStreamCommand('/tmp/local-video.mp4', TEST_DEST, {
      maskKeys: true,
      forceTranscode: true,
    });
    expect(args).not.toContain('-reconnect');
  });
});
