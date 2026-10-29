import { BroadcastMetadata, PreFlightPlatformResult } from '../types';

export interface TwitchBroadcastSyncResult extends PreFlightPlatformResult {
  httpStatus?: number;
}

/**
 * Fetches the broadcaster's active Twitch RTMP stream key via `GET /helix/streams/key`
 */
export async function fetchTwitchStreamKey(
  accessToken: string,
  clientId: string,
  broadcasterId: string,
  twitchApiBaseUrl = 'https://api.twitch.tv'
): Promise<string | null> {
  if (!broadcasterId) return null;
  try {
    const base = twitchApiBaseUrl.replace(/\/+$/, '');
    const resp = await fetch(
      `${base}/helix/streams/key?broadcaster_id=${encodeURIComponent(broadcasterId)}`,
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
 * 1. `PATCH https://api.twitch.tv/helix/channels?broadcaster_id={id}` (`title`, `game_id`, `tags`)
 * 2. `GET https://api.twitch.tv/helix/streams/key?broadcaster_id={id}` (Fetch active stream key)
 */
export async function syncTwitchHelixChannel(
  accessToken: string,
  clientId: string,
  broadcasterId: string,
  metadata: BroadcastMetadata,
  fallbackRtmpUrl: string,
  fallbackStreamKey: string,
  options?: {
    twitchApiBaseUrl?: string;
    onApiLog?: (message: string, level?: 'api' | 'warn' | 'error') => void;
  }
): Promise<TwitchBroadcastSyncResult> {
  const base = (options?.twitchApiBaseUrl || 'https://api.twitch.tv').replace(/\/+$/, '');
  const log = options?.onApiLog;
  const twTitle = (metadata.title || 'Live Broadcast').slice(0, 140);

  let resolvedClientId = clientId.trim();
  if (!resolvedClientId || resolvedClientId === 'twitch-client-id') {
    try {
      const valResp = await fetch('https://id.twitch.tv/oauth2/validate', {
        headers: { Authorization: `OAuth ${accessToken}` },
      });
      if (valResp.ok) {
        const valJson: any = await valResp.json();
        if (valJson?.client_id) {
          resolvedClientId = String(valJson.client_id);
        }
      }
    } catch {
      // Keep fallback
    }
  }

  const endpoint = `${base}/helix/channels?broadcaster_id=${encodeURIComponent(broadcasterId)}`;

  log?.(
    `[Twitch Helix API] PATCH ${endpoint} (title="${twTitle}", game_id="${metadata.twitchCategoryId || '509670'}")`
  );

  const patchResp = await fetch(endpoint, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Client-Id': resolvedClientId || 'twitch-client-id',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: twTitle,
      game_id: metadata.twitchCategoryId || '509670',
      tags: (metadata.twitchTags || []).slice(0, 10),
    }),
  });

  if (!patchResp.ok && patchResp.status !== 204) {
    let errDetail = `HTTP ${patchResp.status}`;
    try {
      const errJson: any = await patchResp.json();
      if (errJson?.message) errDetail = `HTTP ${patchResp.status}: ${errJson.message}`;
    } catch {
      // Keep status
    }
    log?.(`[Twitch Helix API] PATCH /helix/channels failed (${errDetail})`, 'error');
    const error: any = new Error(`Twitch Helix PATCH /channels failed (${errDetail})`);
    error.httpStatus = patchResp.status;
    throw error;
  }

  log?.(`[Twitch Helix API] Channel metadata updated successfully [HTTP ${patchResp.status}]`);
  const discoveredKey = await fetchTwitchStreamKey(
    accessToken,
    resolvedClientId || clientId,
    broadcasterId,
    base
  );

  return {
    platform: 'twitch',
    ok: true,
    httpStatus: patchResp.status,
    endpoint: 'PATCH /helix/channels',
    syncedTitle: twTitle,
    discoveredRtmpUrl: fallbackRtmpUrl || 'rtmp://live.twitch.tv/app',
    discoveredStreamKey: discoveredKey || fallbackStreamKey,
  };
}
