import fs from 'fs';
import { BroadcastMetadata, PreFlightPlatformResult } from '../types';

export interface YouTubeStreamIngestionInfo {
  streamId: string;
  rtmpUrl: string;
  streamKey: string;
  matchedPreferredKey?: boolean;
}

export interface YouTubeBroadcastSyncResult extends PreFlightPlatformResult {
  broadcastId?: string;
  boundStreamId?: string;
}

function maskKey(key: string): string {
  const clean = (key || '').trim();
  if (clean.length <= 6) return '••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

/** YouTube Data API v3 `thumbnails.set` maximum file size. */
export const YOUTUBE_THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024;

/** Turns raw `thumbnails.set` failures into actionable guidance for the user. */
export function describeThumbnailError(httpStatus: number, errorDetail?: string): string {
  const detail = errorDetail || `HTTP ${httpStatus}`;
  if (httpStatus === 403 && /permission|custom video thumbnails|forbidden/i.test(detail)) {
    return `YouTube refused the custom thumbnail (${detail}). Custom thumbnails require a verified channel: verify your phone number at https://www.youtube.com/verify, then sync again.`;
  }
  if (httpStatus === 413 || /too ?big|too large|mediaBodyTooBig/i.test(detail)) {
    return `Thumbnail is larger than YouTube's 2 MB limit (${detail}). Re-select the image so LocalStreamer can compress it.`;
  }
  if (httpStatus === 401) {
    return `YouTube access token expired (${detail}). Reconnect your channel and sync again.`;
  }
  return `Custom thumbnail upload failed (${detail}).`;
}

/**
 * Extracts raw binary image buffer and MIME type (`image/jpeg` or `image/png`)
 * from either a local filesystem path (`thumbnailPath`) or a base64 Data URL (`thumbnailDataUrl`).
 */
export function resolveThumbnailBinary(
  thumbnailPath: string | null,
  thumbnailDataUrl: string | null
): { buffer: Buffer; mimeType: 'image/jpeg' | 'image/png' } | null {
  // Prefer the in-app Data URL: the renderer normalizes it to a YouTube-compliant
  // 1280x720 JPEG (< 2 MB), whereas the original file on disk may be oversized or WebP.
  if (thumbnailDataUrl && thumbnailDataUrl.startsWith('data:image/')) {
    const match = thumbnailDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (match) {
      const rawMime = match[1].toLowerCase();
      if (rawMime.includes('png') || rawMime.includes('jpeg') || rawMime.includes('jpg')) {
        const mimeType = rawMime.includes('png') ? 'image/png' : 'image/jpeg';
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length > 0) {
          return { buffer, mimeType };
        }
      }
    }
  }

  if (thumbnailPath && fs.existsSync(thumbnailPath)) {
    const lower = thumbnailPath.toLowerCase();
    if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
      try {
        const buffer = fs.readFileSync(thumbnailPath);
        const mimeType = lower.endsWith('.png') ? 'image/png' : 'image/jpeg';
        return { buffer, mimeType };
      } catch {
        // Ignore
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
): Promise<{ ok: boolean; httpStatus: number; errorDetail?: string }> {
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

  let errorDetail: string | undefined;
  if (!resp.ok) {
    try {
      const errJson: any = await resp.json();
      errorDetail = errJson?.error?.message || `HTTP ${resp.status}`;
    } catch {
      errorDetail = `HTTP ${resp.status}`;
    }
  }

  return { ok: resp.ok, httpStatus: resp.status, errorDetail };
}

/**
 * Retrieves or creates an active YouTube LiveStream ingestion resource (`youtube/v3/liveStreams`).
 * If `preferredStreamKey` is provided (e.g. a specific Stream Key configured by the user),
 * searches all channel `liveStreams` to match that exact stream key first.
 */
export async function ensureYouTubeLiveStream(
  accessToken: string,
  googleApiBaseUrl = 'https://www.googleapis.com',
  preferredStreamKey = '',
  onApiLog?: (message: string, level?: 'api' | 'warn' | 'error') => void
): Promise<YouTubeStreamIngestionInfo | null> {
  const base = googleApiBaseUrl.replace(/\/+$/, '');
  const cleanPreferred = (preferredStreamKey || '').trim();

  // 1. Fetch all existing liveStreams for this channel
  const listResp = await fetch(
    `${base}/youtube/v3/liveStreams?part=id,snippet,cdn,status&mine=true&maxResults=50`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (listResp.ok) {
    const listJson: any = await listResp.json();
    const items: any[] = Array.isArray(listJson.items) ? listJson.items : [];

    // First priority: match the user's configured stream key if provided
    if (cleanPreferred) {
      const matched = items.find(
        (item) => item?.cdn?.ingestionInfo?.streamName === cleanPreferred
      );
      if (matched?.id) {
        const ingestion = matched.cdn.ingestionInfo;
        onApiLog?.(
          `[YouTube API] Matched channel liveStream id="${matched.id}" ("${matched.snippet?.title || 'Stream'}") for configured stream key ${maskKey(cleanPreferred)} [HTTP 200]`
        );
        return {
          streamId: matched.id,
          rtmpUrl: ingestion.ingestionAddress || 'rtmp://a.rtmp.youtube.com/live2',
          streamKey: ingestion.streamName,
          matchedPreferredKey: true,
        };
      }
    }

    // Second priority: use the first existing liveStream on the channel
    const existing = items[0];
    const ingestion = existing?.cdn?.ingestionInfo;
    if (existing?.id && ingestion?.streamName) {
      return {
        streamId: existing.id,
        rtmpUrl: ingestion.ingestionAddress || 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: cleanPreferred || ingestion.streamName,
        matchedPreferredKey: false,
      };
    }
  }

  // 2. Create a new reusable RTMP liveStream resource if none exists on the channel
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
      streamKey: cleanPreferred || ingestion.streamName,
      matchedPreferredKey: false,
    };
  }

  return null;
}

/**
 * Updates the underlying YouTube Video resource (`PUT /youtube/v3/videos?part=snippet,status`)
 * so that `title`, `description`, `categoryId` (e.g. People & Blogs = 22, Gaming = 20, Science & Tech = 28),
 * `privacyStatus`, and `selfDeclaredMadeForKids` are applied on both persistent Control Room and event broadcasts.
 */
async function updateYouTubeBroadcastVideoResource(
  accessToken: string,
  broadcastId: string,
  title: string,
  description: string,
  categoryId: string,
  privacyStatus: string,
  madeForKids: boolean,
  tags: string[],
  googleApiBaseUrl: string,
  onApiLog?: (message: string, level?: 'api' | 'warn' | 'error') => void
): Promise<boolean> {
  try {
    const url = `${googleApiBaseUrl}/youtube/v3/videos?part=snippet,status`;
    const resp = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: broadcastId,
        snippet: {
          title,
          description,
          categoryId: categoryId || '28',
          ...(tags && tags.length > 0 ? { tags } : {}),
        },
        status: {
          privacyStatus: privacyStatus || 'public',
          selfDeclaredMadeForKids: Boolean(madeForKids),
        },
      }),
    });
    if (resp.ok) {
      onApiLog?.(
        `[YouTube API] PUT /youtube/v3/videos?part=snippet,status updated videoId="${broadcastId}" (categoryId="${categoryId || '28'}", privacy="${privacyStatus || 'public'}") [HTTP ${resp.status}]`
      );
      return true;
    }
  } catch {
    // Non-fatal if mock server doesn't implement /youtube/v3/videos
  }
  return false;
}

/**
 * Synchronizes broadcast metadata with Google YouTube Data API v3:
 * 1. Matches the user's configured Stream Key against `GET /youtube/v3/liveStreams?mine=true`.
 * 2. Searches `GET /youtube/v3/liveBroadcasts?mine=true` for existing active/ready/upcoming YouTube Studio broadcasts
 *    (prioritizing the broadcast bound to the user's Stream Key, plus any active YouTube Studio Control Room broadcast).
 * 3. Updates existing broadcasts in-place via `PUT /youtube/v3/liveBroadcasts?part=snippet,status,contentDetails`
 *    (or creates one via `POST /youtube/v3/liveBroadcasts` if none exists).
 * 4. Updates the broadcast's `categoryId` via `PUT /youtube/v3/videos?part=snippet`.
 * 5. Uploads the custom 16:9 thumbnail via `POST /upload/youtube/v3/thumbnails/set?videoId=${broadcastId}`.
 * 6. Binds the broadcast to the matched `streamId` via `POST /youtube/v3/liveBroadcasts/bind`.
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
  const ytDesc = metadata.description || '';
  const nowIso = new Date().toISOString();

  // Step 1: Resolve the channel's LiveStream matching `fallbackStreamKey` (if set)
  const streamInfo = await ensureYouTubeLiveStream(
    accessToken,
    base,
    fallbackStreamKey,
    log
  );

  // Step 2: Query existing liveBroadcasts on the channel (with broadcastType=all so persistent YouTube Studio Control Room broadcasts are included!)
  const targetBroadcasts: any[] = [];
  try {
    let listResp = await fetch(
      `${base}/youtube/v3/liveBroadcasts?part=id,snippet,status,contentDetails&mine=true&broadcastType=all&maxResults=50`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!listResp.ok) {
      listResp = await fetch(
        `${base}/youtube/v3/liveBroadcasts?part=id,snippet,status,contentDetails&mine=true&maxResults=50`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
    }

    if (listResp.ok) {
      const listJson: any = await listResp.json();
      const allItems: any[] = Array.isArray(listJson.items) ? listJson.items : [];
      const editableItems = allItems.filter((b) => {
        const state = b?.status?.lifeCycleStatus;
        return state !== 'complete' && state !== 'revoked';
      });

      // Priority 1: Broadcast bound to the matched streamId
      if (streamInfo?.streamId) {
        const boundMatch = editableItems.find(
          (b) => b?.contentDetails?.boundStreamId === streamInfo.streamId
        );
        if (boundMatch) {
          targetBroadcasts.push(boundMatch);
        }
      }

      // Priority 2: Also include any currently 'ready', 'live', 'testing', 'created', or default Control Room broadcasts
      // so whichever broadcast is open in YouTube Studio gets updated!
      for (const item of editableItems) {
        if (!targetBroadcasts.some((tb) => tb.id === item.id)) {
          const state = item?.status?.lifeCycleStatus;
          if (
            state === 'ready' ||
            state === 'live' ||
            state === 'testing' ||
            state === 'created' ||
            Boolean(item?.snippet?.isDefaultBroadcast) ||
            item.id === metadata.activeBroadcastId
          ) {
            targetBroadcasts.push(item);
          }
        }
      }
    }
  } catch {
    // If listing fails or mock server returns 404 on GET /liveBroadcasts, fall through to POST insert
  }

  let primaryBroadcastId = '';
  let boundStreamId: string | undefined = streamInfo?.streamId;
  let lastHttpStatus = 200;
  let usedEndpoint = 'PUT /youtube/v3/liveBroadcasts';

  // Step 3A: Update existing YouTube Studio broadcast(s) in-place via PUT
  if (targetBroadcasts.length > 0) {
    for (const existing of targetBroadcasts) {
      const bId: string = existing.id;
      const lifeCycle: string = existing?.status?.lifeCycleStatus || 'ready';
      const isAlreadyLiveOrTesting =
        lifeCycle === 'live' || lifeCycle === 'testing' || lifeCycle === 'liveStarting';
      const isDefaultBroadcast = Boolean(existing?.snippet?.isDefaultBroadcast);

      const putEndpoint = `${base}/youtube/v3/liveBroadcasts?part=snippet,status,contentDetails`;
      log?.(
        `[YouTube API] PUT ${putEndpoint} (updating existing broadcast id="${bId}", status="${lifeCycle}", title="${ytTitle}", privacy="${metadata.visibility}")`
      );

      const existingContentDetails = existing.contentDetails || {};
      const updatedContentDetails: Record<string, any> = {
        enableAutoStart: isAlreadyLiveOrTesting
          ? Boolean(existingContentDetails.enableAutoStart ?? true)
          : Boolean(metadata.youtubeAutoStart ?? existingContentDetails.enableAutoStart ?? true),
        enableAutoStop: isAlreadyLiveOrTesting
          ? Boolean(existingContentDetails.enableAutoStop ?? true)
          : Boolean(metadata.youtubeAutoStop ?? existingContentDetails.enableAutoStop ?? true),
        latencyPreference: isAlreadyLiveOrTesting
          ? existingContentDetails.latencyPreference || 'normal'
          : metadata.youtubeLatencyPreference || existingContentDetails.latencyPreference || 'normal',
        enableDvr: Boolean(existingContentDetails.enableDvr ?? true),
        enableEmbed: Boolean(existingContentDetails.enableEmbed ?? true),
        recordFromStart: Boolean(existingContentDetails.recordFromStart ?? true),
        monitorStream: {
          enableMonitorStream: Boolean(
            existingContentDetails?.monitorStream?.enableMonitorStream ?? false
          ),
          broadcastStreamDelayMs: Number(
            existingContentDetails?.monitorStream?.broadcastStreamDelayMs || 0
          ),
        },
      };

      const putBody: Record<string, any> = {
        id: bId,
        snippet: {
          title: ytTitle,
          description: ytDesc,
          ...(!isDefaultBroadcast && existing?.snippet?.scheduledStartTime
            ? { scheduledStartTime: existing.snippet.scheduledStartTime }
            : !isDefaultBroadcast
              ? { scheduledStartTime: nowIso }
              : {}),
        },
        status: {
          privacyStatus: metadata.visibility || 'public',
          selfDeclaredMadeForKids: Boolean(metadata.youtubeMadeForKids),
        },
        contentDetails: updatedContentDetails,
      };

      const putResp = await fetch(putEndpoint, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(putBody),
      });

      lastHttpStatus = putResp.status;

      if (putResp.ok) {
        if (!primaryBroadcastId) primaryBroadcastId = bId;
        log?.(
          `[YouTube API] Updated LiveBroadcast id="${bId}" in YouTube Studio [HTTP ${putResp.status}]`
        );
      } else {
        // Fallback: if PUT with contentDetails failed (e.g. persistent default broadcast restriction),
        // retry PUT with only part=snippet,status
        const fallbackPutEndpoint = `${base}/youtube/v3/liveBroadcasts?part=snippet,status`;
        const retryBody: Record<string, any> = {
          id: bId,
          snippet: {
            title: ytTitle,
            description: ytDesc,
            ...(!isDefaultBroadcast && existing?.snippet?.scheduledStartTime
              ? { scheduledStartTime: existing.snippet.scheduledStartTime }
              : {}),
          },
          status: {
            privacyStatus: metadata.visibility || 'public',
            selfDeclaredMadeForKids: Boolean(metadata.youtubeMadeForKids),
          },
        };
        const retryResp = await fetch(fallbackPutEndpoint, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(retryBody),
        });
        if (retryResp.ok) {
          lastHttpStatus = retryResp.status;
          if (!primaryBroadcastId) primaryBroadcastId = bId;
          log?.(
            `[YouTube API] Updated LiveBroadcast snippet/status id="${bId}" [HTTP ${retryResp.status}]`
          );
        }
      }

      // Always also update the underlying Video resource (title, description, categoryId, tags, privacyStatus)
      const videoOk = await updateYouTubeBroadcastVideoResource(
        accessToken,
        bId,
        ytTitle,
        ytDesc,
        metadata.youtubeCategoryId || '28',
        metadata.visibility || 'public',
        Boolean(metadata.youtubeMadeForKids),
        metadata.twitchTags || [],
        base,
        log
      );
      if (videoOk && !primaryBroadcastId) {
        primaryBroadcastId = bId;
        lastHttpStatus = 200;
      }
    }
  }

  // Step 3B: If no existing broadcast was found/updated, create a new LiveBroadcast via POST
  if (!primaryBroadcastId) {
    usedEndpoint = 'POST /youtube/v3/liveBroadcasts';
    const broadcastEndpoint = `${base}/youtube/v3/liveBroadcasts?part=snippet,status,contentDetails`;
    log?.(
      `[YouTube API] POST ${broadcastEndpoint} (title="${ytTitle}", privacy="${metadata.visibility}")`
    );

    const broadcastResp = await fetch(broadcastEndpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        snippet: {
          title: ytTitle,
          description: ytDesc,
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

    lastHttpStatus = broadcastResp.status;

    if (!broadcastResp.ok) {
      let errDetail = `HTTP ${broadcastResp.status}`;
      try {
        const errJson: any = await broadcastResp.json();
        const apiMsg = errJson?.error?.message || errJson?.error_description;
        if (apiMsg) errDetail = `HTTP ${broadcastResp.status}: ${apiMsg}`;
      } catch {
        // Keep status code
      }
      log?.(`[YouTube API] liveBroadcasts sync failed (${errDetail})`, 'error');
      const error: any = new Error(`YouTube liveBroadcasts sync failed (${errDetail})`);
      error.httpStatus = broadcastResp.status;
      throw error;
    }

    const broadcastJson: any = await broadcastResp.json();
    primaryBroadcastId = broadcastJson.id;
    boundStreamId = broadcastJson?.contentDetails?.boundStreamId || boundStreamId;
    log?.(
      `[YouTube API] Created LiveBroadcast id="${primaryBroadcastId}" [HTTP ${broadcastResp.status}]`
    );

    await updateYouTubeBroadcastVideoResource(
      accessToken,
      primaryBroadcastId,
      ytTitle,
      ytDesc,
      metadata.youtubeCategoryId || '28',
      metadata.visibility || 'public',
      Boolean(metadata.youtubeMadeForKids),
      metadata.twitchTags || [],
      base,
      log
    );
  }

  // Step 4: Upload Custom 16:9 Thumbnail to the target broadcast(s)
  let thumbnailUploaded = false;
  let thumbnailWarning: string | undefined;
  const hasSelectedThumbnail = Boolean(metadata.thumbnailPath || metadata.thumbnailDataUrl);
  const thumbBinary = resolveThumbnailBinary(metadata.thumbnailPath, metadata.thumbnailDataUrl);
  if (hasSelectedThumbnail && !thumbBinary) {
    thumbnailWarning =
      'Selected thumbnail could not be read as JPEG/PNG. Re-select the image in the Thumbnail Upload Card.';
    log?.(`[YouTube API] ${thumbnailWarning}`, 'warn');
  } else if (thumbBinary && thumbBinary.buffer.length > YOUTUBE_THUMBNAIL_MAX_BYTES) {
    thumbnailWarning = `Thumbnail is ${(thumbBinary.buffer.length / 1024 / 1024).toFixed(2)} MB; YouTube's limit is 2 MB. Re-select the image so LocalStreamer can compress it.`;
    log?.(`[YouTube API] ${thumbnailWarning}`, 'warn');
  } else if (primaryBroadcastId && thumbBinary) {
    const broadcastIdsForThumb =
      targetBroadcasts.length > 0
        ? Array.from(new Set([primaryBroadcastId, ...targetBroadcasts.map((b) => b.id)]))
        : [primaryBroadcastId];

    for (const bId of broadcastIdsForThumb) {
      log?.(
        `[YouTube API] Uploading custom thumbnail (${thumbBinary.mimeType}, ${Math.round(thumbBinary.buffer.length / 1024)} KB) to /upload/youtube/v3/thumbnails/set?videoId=${bId}...`
      );
      const thumbRes = await uploadYouTubeBroadcastThumbnail(
        accessToken,
        bId,
        thumbBinary.buffer,
        thumbBinary.mimeType,
        base
      );
      if (thumbRes.ok) {
        thumbnailUploaded = true;
      } else if (!thumbnailWarning) {
        thumbnailWarning = describeThumbnailError(thumbRes.httpStatus, thumbRes.errorDetail);
      }
      log?.(
        `[YouTube API] Thumbnail upload for videoId="${bId}" ${thumbRes.ok ? 'succeeded' : `failed (${thumbRes.errorDetail || ''})`} [HTTP ${thumbRes.httpStatus}]`,
        thumbRes.ok ? 'api' : 'warn'
      );
    }
    if (thumbnailUploaded) thumbnailWarning = undefined;
  }

  // Step 5: Bind primaryBroadcastId to the matched streamId
  if (primaryBroadcastId && streamInfo?.streamId) {
    boundStreamId = streamInfo.streamId;
    const alreadyBound = targetBroadcasts.find(
      (b) => b.id === primaryBroadcastId && b?.contentDetails?.boundStreamId === streamInfo.streamId
    );
    if (!alreadyBound) {
      const bindParams = new URLSearchParams({
        id: primaryBroadcastId,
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
        `[YouTube API] Bound broadcastId="${primaryBroadcastId}" to streamId="${streamInfo.streamId}" [HTTP ${bindResp.status}]`
      );
    } else {
      log?.(
        `[YouTube API] Broadcast id="${primaryBroadcastId}" is already bound to streamId="${streamInfo.streamId}" (streamKey=${maskKey(streamInfo.streamKey)})`
      );
    }
  }

  return {
    platform: 'youtube',
    ok: true,
    httpStatus: lastHttpStatus,
    endpoint: usedEndpoint,
    syncedTitle: ytTitle,
    broadcastId: primaryBroadcastId,
    boundStreamId,
    discoveredRtmpUrl: streamInfo?.rtmpUrl || fallbackRtmpUrl,
    // Preserve the user's configured stream key if they entered one!
    discoveredStreamKey: (fallbackStreamKey || '').trim() || streamInfo?.streamKey || '',
    thumbnailUploaded,
    thumbnailWarning,
  };
}

/**
 * YouTube can reset the custom thumbnail of a stream-key (Control Room) broadcast at the moment it
 * transitions to `live`. This watcher polls the broadcast status after FFmpeg starts and re-applies
 * the custom thumbnail once it is live (or after the polling window ends).
 */
export async function reapplyYouTubeThumbnailWhenLive(
  accessToken: string,
  broadcastId: string,
  metadata: BroadcastMetadata,
  options?: {
    googleApiBaseUrl?: string;
    onApiLog?: (message: string, level?: 'api' | 'warn' | 'error') => void;
    pollIntervalMs?: number;
    maxWaitMs?: number;
    isCancelled?: () => boolean;
  }
): Promise<boolean> {
  const base = (options?.googleApiBaseUrl || 'https://www.googleapis.com').replace(/\/+$/, '');
  const log = options?.onApiLog;
  const thumbBinary = resolveThumbnailBinary(metadata.thumbnailPath, metadata.thumbnailDataUrl);
  if (!broadcastId || !thumbBinary || thumbBinary.buffer.length > YOUTUBE_THUMBNAIL_MAX_BYTES) {
    return false;
  }

  const pollIntervalMs = options?.pollIntervalMs ?? 10000;
  const maxWaitMs = options?.maxWaitMs ?? 180000;
  const startedAt = Date.now();
  let lifeCycle = '';

  while (Date.now() - startedAt < maxWaitMs) {
    if (options?.isCancelled?.()) return false;
    try {
      const resp = await fetch(
        `${base}/youtube/v3/liveBroadcasts?part=id,status&id=${encodeURIComponent(broadcastId)}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (resp.ok) {
        const json: any = await resp.json();
        lifeCycle = json?.items?.[0]?.status?.lifeCycleStatus || '';
        if (lifeCycle === 'live' || lifeCycle === 'complete') break;
      }
    } catch {
      // Keep polling
    }
    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }

  if (options?.isCancelled?.()) return false;
  const res = await uploadYouTubeBroadcastThumbnail(
    accessToken,
    broadcastId,
    thumbBinary.buffer,
    thumbBinary.mimeType,
    base
  );
  log?.(
    `[YouTube API] Re-applied custom thumbnail after broadcast went ${lifeCycle || 'live'} (videoId="${broadcastId}") ${res.ok ? 'succeeded' : `failed (${describeThumbnailError(res.httpStatus, res.errorDetail)})`} [HTTP ${res.httpStatus}]`,
    res.ok ? 'api' : 'warn'
  );
  return res.ok;
}
