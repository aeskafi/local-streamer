import http from 'http';
import { describe, expect, it } from 'vitest';
import {
  describeThumbnailError,
  reapplyYouTubeThumbnailWhenLive,
  resolveThumbnailBinary,
} from '../../electron/platforms/youtube-api';

const PNG_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('YouTube custom thumbnail pipeline', () => {
  it('prefers the normalized in-app data URL over the original file and rejects WebP', () => {
    const fromData = resolveThumbnailBinary('/nonexistent/original.webp', PNG_1PX);
    expect(fromData?.mimeType).toBe('image/png');
    expect(resolveThumbnailBinary(null, 'data:image/webp;base64,AAAA')).toBeNull();
  });

  it('turns thumbnails.set failures into actionable guidance', () => {
    expect(
      describeThumbnailError(
        403,
        "The authenticated user doesn't have permissions to upload and set custom video thumbnails."
      )
    ).toContain('youtube.com/verify');
    expect(describeThumbnailError(413, 'mediaBodyTooBig')).toContain('2 MB');
  });

  it('re-applies the thumbnail once the broadcast transitions to live', async () => {
    let statusCalls = 0;
    const uploads: string[] = [];
    const server = http.createServer((req, res) => {
      const url = req.url || '';
      if (req.method === 'GET' && url.startsWith('/youtube/v3/liveBroadcasts')) {
        statusCalls += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            items: [{ id: 'vid123', status: { lifeCycleStatus: statusCalls >= 2 ? 'live' : 'ready' } }],
          })
        );
        return;
      }
      if (req.method === 'POST' && url.startsWith('/upload/youtube/v3/thumbnails/set')) {
        uploads.push(url);
        req.resume();
        req.on('end', () => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('{}');
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const { port } = server.address() as { port: number };
    try {
      const ok = await reapplyYouTubeThumbnailWhenLive(
        'ya29.test',
        'vid123',
        { thumbnailPath: null, thumbnailDataUrl: PNG_1PX } as any,
        { googleApiBaseUrl: `http://127.0.0.1:${port}`, pollIntervalMs: 10, maxWaitMs: 2000 }
      );
      expect(ok).toBe(true);
      expect(statusCalls).toBe(2);
      expect(uploads.length).toBe(1);
      expect(uploads[0]).toContain('videoId=vid123');
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});
