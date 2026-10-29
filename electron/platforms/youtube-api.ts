import fs from 'fs';
import { BroadcastMetadata, PreFlightPlatformResult } from '../types';

export interface YouTubeStreamIngestionInfo {
  streamId: string;
  rtmpUrl: string;
  streamKey: string;
}

export interface YouTubeBroadcastSyncResult extends PreFlightPlatformResult {
  broadcastId?: string;
  boundStreamId?: string;
}

/**
 * Extracts raw binary image buffer and MIME type (`image/jpeg` or `image/png`)
 * from either a local filesystem path (`thumbnailPath`) or a base64 Data URL (`thumbnailDataUrl`).
 */
export function resolveThumbnailBinary(
  thumbnailPath: string | null,
  thumbnailDataUrl: string | null
): { buffer: Buffer; mimeType: 'image/jpeg' | 'image/png' } | null {
  if (thumbnailPath && fs.existsSync(thumbnailPath)) {
    try {
      const buffer = fs.readFileSync(thumbnailPath);
      const mimeType = thumbnailPath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
      return { buffer, mimeType };
    } catch {
      // Fall through to dataUrl
    }
  }

  if (thumbnailDataUrl && thumbnailDataUrl.startsWith('data:image/')) {
    const match = thumbnailDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (match) {
      const rawMime = match[1].toLowerCase();
      const mimeType = rawMime.includes('png') ? 'image/png' : 'image/jpeg';
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 0) {
        return { buffer, mimeType };
      }
    }
  }

  return null;
}

/**
 * Uploads a custom 16:9 broadcast thumbnail via multipart POST to
 * `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${broadcastId}`
 */
export async function uploadYouTubeBroadcastThumbnail(
  accessToken: string,
  broadcastId: string,
  imageBuffer: Buffer,
  mimeType: 'image/jpeg' | 'image/png',
  googleApiBaseUrl = 'https://www.googleapis.com'
): Promise<{ ok: boolean; httpStatus: number }> {
  const boundary = `----LocalStreamerThumbBoundary${Date.now().toString(16)}`;
  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Type: ${mimeType}\r\nContent-Transfer-Encoding: binary\r\n\r\n`,
    'utf8'
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const multipartBody = Buffer.concat([preamble, imageBuffer, epilogue]);

  const url = `${googleApiBaseUrl.replace(/\/+$/, '')}/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(broadcastId)}&uploadType=multipart`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
      'Content-Length': String(multipartBody.length),
    },
    body: multipartBody,
  });

  return { ok: resp.ok, httpStatus: resp.status };
}

/**
 * Retrieves or creates an active YouTube LiveStream ingestion resource (`youtube/v3/liveStreams`)
 */
export async function ensureYouTubeLiveStream(
  accessToken: string,
  googleApiBaseUrl = 'https://www.googleapis.com'
): Promise<YouTubeStreamIngestionInfo | null> {
  const base = googleApiBaseUrl.replace(/\/+$/, '');

  // 1. Check existing liveStreams for this channel
  const listResp = await fetch(
    `${base}/youtube/v3/liveStreams?part=id,snippet,cdn,status&mine=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (listResp.ok) {
    const listJson: any = await listResp.json();
    const existing = listJson.items?.[0];
    const ingestion = existing?.cdn?.ingestionInfo;
    if (existing?.id && ingestion?.streamName) {
      return {
        streamId: existing.id,
        rtmpUrl: ingestion.ingestionAddress || 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: ingestion.streamName,
      };
    }
  }

  // 2. Create a new 1080p RTMP liveStream resource if none exists
  const createResp = await fetch(
    `${base}/youtube/v3/liveStreams?part=snippet,cdn,contentDetails`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        snippet: {
          title: 'LocalStreamer Studio Primary Ingest Stream',
          description: 'Managed by LocalStreamer Studio',
        },
        cdn: {
          frameRate: 'variable',
          ingestionType: 'rtmp',
          resolution: 'variable',
        },
        contentDetails: {
          isReusable: true,
        },
      }),
    }
  );

  if (!createResp.ok) {
    return null;
  }

  const createJson: any = await createResp.json();
  const ingestion = createJson?.cdn?.ingestionInfo;
  if (createJson?.id && ingestion?.streamName) {
    return {
      streamId: createJson.id,
      rtmpUrl: ingestion.ingestionAddress || 'rtmp://a.rtmp.youtube.com/live2',
      streamKey: ingestion.streamName,
    };
  }

  return null;
}

/**
 * Synchronizes broadcast metadata with Google YouTube Data API v3:
 * - Step A: `POST /youtube/v3/liveBroadcasts?part=snippet,status,contentDetails`
 * - Step B: `POST /upload/youtube/v3/thumbnails/set?videoId=${broadcastId}` (Multipart image upload)
 * - Step C: `GET/POST /youtube/v3/liveStreams` + `POST /youtube/v3/liveBroadcasts/bind`
 */
export async function syncYouTubeLiveBroadcast(
  accessToken: string,
  metadata: BroadcastMetadata,
  fallbackRtmpUrl: string,
  fallbackStreamKey: string,
  options?: {
    googleApiBaseUrl?: string;
    onApiLog?: (message: string, level?: 'api' | 'warn' | 'error') => void;
  }
): Promise<YouTubeBroadcastSyncResult> {
  const base = (options?.googleApiBaseUrl || 'https://www.googleapis.com').replace(/\/+$/, '');
  const log = options?.onApiLog;
  const ytTitle = (metadata.title || 'Live Broadcast').slice(0, 100);
  const nowIso = new Date().toISOString();

  // Step A: Create LiveBroadcast
  const broadcastEndpoint = `${base}/youtube/v3/liveBroadcasts?part=snippet,status,contentDetails`;
  log?.(`[YouTube API] POST ${broadcastEndpoint} (title="${ytTitle}", privacy="${metadata.visibility}")`);

  const broadcastResp = await fetch(broadcastEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      snippet: {
        title: ytTitle,
        description: metadata.description || '',
        scheduledStartTime: nowIso,
      },
      status: {
        privacyStatus: metadata.visibility || 'public',
        selfDeclaredMadeForKids: Boolean(metadata.youtubeMadeForKids),
      },
      contentDetails: {
        enableAutoStart: Boolean(metadata.youtubeAutoStart ?? true),
        enableAutoStop: Boolean(metadata.youtubeAutoStop ?? true),
        latencyPreference: metadata.youtubeLatencyPreference || 'normal',
      },
    }),
  });

  if (!broadcastResp.ok) {
    let errDetail = `HTTP ${broadcastResp.status}`;
    try {
      const errJson: any = await broadcastResp.json();
      const apiMsg = errJson?.error?.message || errJson?.error_description;
      if (apiMsg) errDetail = `HTTP ${broadcastResp.status}: ${apiMsg}`;
    } catch {
      // Keep status code
    }
    log?.(`[YouTube API] liveBroadcasts.insert failed (${errDetail})`, 'error');
    const error: any = new Error(`YouTube liveBroadcasts.insert failed (${errDetail})`);
    error.httpStatus = broadcastResp.status;
    throw error;
  }

  const broadcastJson: any = await broadcastResp.json();
  const broadcastId: string = broadcastJson.id;
  let boundStreamId: string | undefined = broadcastJson?.contentDetails?.boundStreamId;
  log?.(`[YouTube API] Created LiveBroadcast id="${broadcastId}" [HTTP ${broadcastResp.status}]`);

  // Step B: Thumbnail Multipart Upload
  let thumbnailUploaded = false;
  const thumbBinary = resolveThumbnailBinary(metadata.thumbnailPath, metadata.thumbnailDataUrl);
  if (broadcastId && thumbBinary) {
    log?.(
      `[YouTube API] Uploading custom thumbnail (${thumbBinary.mimeType}, ${Math.round(thumbBinary.buffer.length / 1024)} KB) to /upload/youtube/v3/thumbnails/set?videoId=${broadcastId}...`
    );
    const thumbRes = await uploadYouTubeBroadcastThumbnail(
      accessToken,
      broadcastId,
      thumbBinary.buffer,
      thumbBinary.mimeType,
      base
    );
    thumbnailUploaded = thumbRes.ok;
    log?.(
      `[YouTube API] Thumbnail upload ${thumbRes.ok ? 'succeeded' : 'failed'} [HTTP ${thumbRes.httpStatus}]`,
      thumbRes.ok ? 'api' : 'warn'
    );
  }

  // Step C: Retrieve or create YouTube LiveStream & bind stream key
  const streamInfo = await ensureYouTubeLiveStream(accessToken, base);
  if (broadcastId && streamInfo?.streamId) {
    boundStreamId = streamInfo.streamId;
    const bindParams = new URLSearchParams({
      id: broadcastId,
      part: 'id,contentDetails',
      streamId: streamInfo.streamId,
    });
    const bindResp = await fetch(
      `${base}/youtube/v3/liveBroadcasts/bind?${bindParams.toString()}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    log?.(
      `[YouTube API] Bound broadcastId="${broadcastId}" to streamId="${streamInfo.streamId}" [HTTP ${bindResp.status}]`
    );
  }

  return {
    platform: 'youtube',
    ok: true,
    httpStatus: broadcastResp.status,
    endpoint: 'POST /youtube/v3/liveBroadcasts',
    syncedTitle: ytTitle,
    broadcastId,
    boundStreamId,
    discoveredRtmpUrl: streamInfo?.rtmpUrl || fallbackRtmpUrl,
    discoveredStreamKey: streamInfo?.streamKey || fallbackStreamKey,
    thumbnailUploaded,
  };
}
