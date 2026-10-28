import { BroadcastMetadata, PreFlightPlatformResult } from '../types';

/**
 * Fetches the broadcaster's active Twitch RTMP stream key via `GET /helix/streams/key`
 */
export async function fetchTwitchStreamKey(
  accessToken: string,
  clientId: string,
  broadcasterId: string
): Promise<string | null> {
  if (!broadcasterId) return null;
  try {
    const resp = await fetch(
      `https://api.twitch.tv/helix/streams/key?broadcaster_id=${encodeURIComponent(broadcasterId)}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Client-Id': clientId,
        },
      }
    );
    if (resp.ok) {
      const json: any = await resp.json();
      const key = json?.data?.[0]?.stream_key;
      if (key && typeof key === 'string') {
        return key;
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

/**
 * Synchronizes channel metadata with Twitch Helix API:
 * 1. `PATCH https://api.twitch.tv/helix/channels?broadcaster_id=...` (`title`, `game_id`, `tags`)
 * 2. `GET https://api.twitch.tv/helix/streams/key?broadcaster_id=...` (Fetch active stream key)
 */
export async function syncTwitchHelixChannel(
  accessToken: string,
  clientId: string,
  broadcasterId: string,
  metadata: BroadcastMetadata,
  fallbackRtmpUrl: string,
  fallbackStreamKey: string
): Promise<PreFlightPlatformResult> {
  const twTitle = (metadata.title || 'Live Broadcast').slice(0, 140);

  const patchResp = await fetch(
    `https://api.twitch.tv/helix/channels?broadcaster_id=${encodeURIComponent(broadcasterId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Client-Id': clientId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: twTitle,
        game_id: metadata.twitchCategoryId || '509670',
        tags: (metadata.twitchTags || []).slice(0, 10),
      }),
    }
  );

  if (!patchResp.ok && patchResp.status !== 204) {
    throw new Error(`Twitch Helix PATCH /channels failed (HTTP ${patchResp.status})`);
  }

  const discoveredKey = await fetchTwitchStreamKey(accessToken, clientId, broadcasterId);

  return {
    platform: 'twitch',
    ok: true,
    syncedTitle: twTitle,
    discoveredRtmpUrl: fallbackRtmpUrl || 'rtmp://live.twitch.tv/app',
    discoveredStreamKey: discoveredKey || fallbackStreamKey,
  };
}
