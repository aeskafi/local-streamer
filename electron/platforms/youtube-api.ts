import fs from 'fs';
import { BroadcastMetadata, PreFlightPlatformResult } from '../types';

export interface YouTubeStreamIngestionInfo {
  streamId: string;
  rtmpUrl: string;
  streamKey: string;
}

/**
 * Retrieves or creates an active YouTube LiveStream ingestion resource (`youtube/v3/liveStreams`)
 */
export async function ensureYouTubeLiveStream(
  accessToken: string
): Promise<YouTubeStreamIngestionInfo | null> {
  // 1. Check existing liveStreams for this channel
  const listResp = await fetch(
    'https://www.googleapis.com/youtube/v3/liveStreams?part=id,snippet,cdn,status&mine=true',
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
    'https://www.googleapis.com/youtube/v3/liveStreams?part=snippet,cdn,contentDetails',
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
 * 1. `POST /youtube/v3/liveBroadcasts` (Title, Description, privacyStatus, autoStart/autoStop)
 * 2. `GET/POST /youtube/v3/liveStreams` (Retrieve or generate RTMP stream key)
 * 3. `POST /youtube/v3/liveBroadcasts/bind` (Bind broadcast to streamId)
 * 4. `POST /upload/youtube/v3/thumbnails/set` (Optional custom thumbnail upload)
 */
export async function syncYouTubeLiveBroadcast(
  accessToken: string,
  metadata: BroadcastMetadata,
  fallbackRtmpUrl: string,
  fallbackStreamKey: string
): Promise<PreFlightPlatformResult> {
  const ytTitle = (metadata.title || 'Live Broadcast').slice(0, 100);
  const nowIso = new Date().toISOString();

  // Step 1: Create LiveBroadcast
  const broadcastResp = await fetch(
    'https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet,status,contentDetails',
    {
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
          enableAutoStart: Boolean(metadata.youtubeAutoStart),
          enableAutoStop: Boolean(metadata.youtubeAutoStop),
        },
      }),
    }
  );

  if (!broadcastResp.ok) {
    throw new Error(`YouTube liveBroadcasts.insert failed (HTTP ${broadcastResp.status})`);
  }

  const broadcastJson: any = await broadcastResp.json();
  const broadcastId: string = broadcastJson.id;

  // Step 2: Retrieve or create YouTube LiveStream & RTMP key
  const streamInfo = await ensureYouTubeLiveStream(accessToken);

  // Step 3: Bind Broadcast to LiveStream (`POST /youtube/v3/liveBroadcasts/bind`)
  if (broadcastId && streamInfo?.streamId) {
    const bindParams = new URLSearchParams({
      id: broadcastId,
      part: 'id,contentDetails',
      streamId: streamInfo.streamId,
    });
    await fetch(
      `https://www.googleapis.com/youtube/v3/liveBroadcasts/bind?${bindParams.toString()}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
  }

  // Step 4: Upload custom thumbnail if selected
  let thumbnailUploaded = false;
  if (broadcastId && metadata.thumbnailPath && fs.existsSync(metadata.thumbnailPath)) {
    const imgBuffer = fs.readFileSync(metadata.thumbnailPath);
    const thumbResp = await fetch(
      `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(broadcastId)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': metadata.thumbnailPath.endsWith('.png') ? 'image/png' : 'image/jpeg',
        },
        body: imgBuffer,
      }
    );
    thumbnailUploaded = thumbResp.ok;
  }

  return {
    platform: 'youtube',
    ok: true,
    syncedTitle: ytTitle,
    broadcastId,
    discoveredRtmpUrl: streamInfo?.rtmpUrl || fallbackRtmpUrl,
    discoveredStreamKey: streamInfo?.streamKey || fallbackStreamKey,
    thumbnailUploaded,
  };
}
