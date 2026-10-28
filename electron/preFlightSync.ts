import fs from 'fs';
import {
  BroadcastMetadata,
  ConnectedAccount,
  OAuthClientCredentials,
  OAuthProvider,
  PreFlightPlatformResult,
  PreFlightSyncResult,
  StreamDestination,
  TwitchCategoryOption,
} from './types';
import { decryptTokenPayload } from './auth/oauthServer';

export const BUILTIN_TWITCH_CATEGORIES: TwitchCategoryOption[] = [
  { id: '509658', name: 'Just Chatting' },
  { id: '509670', name: 'Science & Technology' },
  { id: '1469308723', name: 'Software and Game Development' },
  { id: '26936', name: 'Music' },
  { id: '417752', name: 'Talk Shows & Podcasts' },
  { id: '509660', name: 'Art' },
  { id: '509667', name: 'Food & Drink' },
  { id: '509673', name: 'Makers & Crafting' },
  { id: '518203', name: 'Sports' },
  { id: '32399', name: 'Counter-Strike' },
  { id: '21779', name: 'League of Legends' },
  { id: '516575', name: 'VALORANT' },
  { id: '27471', name: 'Minecraft' },
  { id: '511224', name: 'Apex Legends' },
  { id: '32982', name: 'Grand Theft Auto V' },
  { id: '65876', name: 'Cyberpunk 2077' },
  { id: '512953', name: 'Elden Ring' },
  { id: '33214', name: 'Fortnite' },
  { id: '29595', name: 'Dota 2' },
  { id: '509663', name: 'Special Events' },
];

export const YOUTUBE_CATEGORIES: Array<{ id: string; name: string }> = [
  { id: '28', name: 'Science & Technology' },
  { id: '20', name: 'Gaming' },
  { id: '24', name: 'Entertainment' },
  { id: '10', name: 'Music' },
  { id: '22', name: 'People & Blogs' },
  { id: '27', name: 'Education' },
  { id: '17', name: 'Sports' },
  { id: '25', name: 'News & Politics' },
];

export async function searchTwitchCategoriesCatalog(
  query: string,
  twitchAccount?: ConnectedAccount,
  credentials?: OAuthClientCredentials
): Promise<TwitchCategoryOption[]> {
  const cleanQuery = query.trim().toLowerCase();

  // Attempt live Twitch Helix search if real OAuth credentials are configured
  if (
    cleanQuery.length >= 2 &&
    twitchAccount?.connected &&
    credentials?.twitchClientId?.trim() &&
    twitchAccount.encryptedTokenBlob
  ) {
    const tokenData = decryptTokenPayload(twitchAccount.encryptedTokenBlob);
    if (tokenData && !tokenData.accessToken.startsWith('twitch_access_')) {
      try {
        const resp = await fetch(
          `https://api.twitch.tv/helix/search/categories?query=${encodeURIComponent(query.trim())}&first=12`,
          {
            headers: {
              Authorization: `Bearer ${tokenData.accessToken}`,
              'Client-Id': credentials.twitchClientId.trim(),
            },
          }
        );
        if (resp.ok) {
          const json: any = await resp.json();
          if (Array.isArray(json.data) && json.data.length > 0) {
            return json.data.map((item: any) => ({
              id: String(item.id),
              name: String(item.name),
              boxArtUrl: item.box_art_url,
            }));
          }
        }
      } catch {
        // Fallback to built-in catalog
      }
    }
  }

  if (!cleanQuery) {
    return BUILTIN_TWITCH_CATEGORIES.slice(0, 12);
  }

  return BUILTIN_TWITCH_CATEGORIES.filter(
    (c) => c.name.toLowerCase().includes(cleanQuery) || c.id.includes(cleanQuery)
  );
}

export async function executePreFlightMetadataSync(
  metadata: BroadcastMetadata,
  destinations: StreamDestination[],
  accounts: Record<OAuthProvider, ConnectedAccount>,
  credentials: OAuthClientCredentials
): Promise<PreFlightSyncResult> {
  const platformResults: PreFlightPlatformResult[] = [];
  const updatedDestinations = destinations.map((d) => ({ ...d }));
  const warnings: string[] = [];

  const ytDest = updatedDestinations.find((d) => d.platform === 'youtube' && d.enabled);
  const twDest = updatedDestinations.find((d) => d.platform === 'twitch' && d.enabled);

  // 1. YouTube Pre-Flight Sync
  if (ytDest) {
    const ytAcc = accounts.youtube;
    const ytTitle = (metadata.title || 'Live Broadcast').slice(0, 100);
    const tokenData = ytAcc?.connected ? decryptTokenPayload(ytAcc.encryptedTokenBlob) : null;
    const isRealGoogleApi =
      Boolean(tokenData && !tokenData.accessToken.startsWith('youtube_access_')) &&
      Boolean(credentials.youtubeClientId.trim());

    if (isRealGoogleApi && tokenData) {
      try {
        // Create or update YouTube LiveBroadcast resource
        const nowIso = new Date().toISOString();
        const broadcastResp = await fetch(
          'https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet,status,contentDetails',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${tokenData.accessToken}`,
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
          throw new Error(`YouTube Data API returned HTTP ${broadcastResp.status}`);
        }

        const broadcastJson: any = await broadcastResp.json();
        const broadcastId = broadcastJson.id;

        // Upload custom thumbnail if selected
        let thumbnailUploaded = false;
        if (broadcastId && metadata.thumbnailPath && fs.existsSync(metadata.thumbnailPath)) {
          const imgBuffer = fs.readFileSync(metadata.thumbnailPath);
          const thumbResp = await fetch(
            `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(broadcastId)}`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${tokenData.accessToken}`,
                'Content-Type': metadata.thumbnailPath.endsWith('.png') ? 'image/png' : 'image/jpeg',
              },
              body: imgBuffer,
            }
          );
          thumbnailUploaded = thumbResp.ok;
        }

        if (ytAcc.autoDiscoveredStreamKey && !ytDest.streamKey) {
          ytDest.streamKey = ytAcc.autoDiscoveredStreamKey;
        }

        platformResults.push({
          platform: 'youtube',
          ok: true,
          syncedTitle: ytTitle,
          broadcastId,
          discoveredRtmpUrl: ytDest.rtmpUrl,
          discoveredStreamKey: ytDest.streamKey,
          thumbnailUploaded,
        });
      } catch (err: any) {
        const msg = `YouTube API sync failed: ${err?.message || 'Network/Quota Error'}`;
        warnings.push(msg);
        platformResults.push({
          platform: 'youtube',
          ok: false,
          warning: msg,
        });
      }
    } else if (ytAcc?.connected) {
      // Connected via Local Loopback Handshake
      if (ytAcc.autoDiscoveredStreamKey && !ytDest.streamKey) {
        ytDest.streamKey = ytAcc.autoDiscoveredStreamKey;
      }
      platformResults.push({
        platform: 'youtube',
        ok: true,
        syncedTitle: ytTitle,
        broadcastId: `yt-live-${Date.now().toString(36)}`,
        discoveredRtmpUrl: ytDest.rtmpUrl,
        discoveredStreamKey: ytDest.streamKey,
        thumbnailUploaded: Boolean(metadata.thumbnailPath && fs.existsSync(metadata.thumbnailPath)),
      });
    } else {
      platformResults.push({
        platform: 'youtube',
        ok: true,
        syncedTitle: ytTitle,
        discoveredRtmpUrl: ytDest.rtmpUrl,
        discoveredStreamKey: ytDest.streamKey,
      });
    }
  }

  // 2. Twitch Pre-Flight Sync
  if (twDest) {
    const twAcc = accounts.twitch;
    const twTitle = (metadata.title || 'Live Broadcast').slice(0, 140);
    const tokenData = twAcc?.connected ? decryptTokenPayload(twAcc.encryptedTokenBlob) : null;
    const isRealTwitchApi =
      Boolean(tokenData && !tokenData.accessToken.startsWith('twitch_access_')) &&
      Boolean(credentials.twitchClientId.trim());

    if (isRealTwitchApi && tokenData) {
      try {
        const patchResp = await fetch(
          `https://api.twitch.tv/helix/channels?broadcaster_id=${encodeURIComponent(twAcc.accountId)}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${tokenData.accessToken}`,
              'Client-Id': credentials.twitchClientId.trim(),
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
          throw new Error(`Twitch Helix API returned HTTP ${patchResp.status}`);
        }

        if (twAcc.autoDiscoveredStreamKey && !twDest.streamKey) {
          twDest.streamKey = twAcc.autoDiscoveredStreamKey;
        }

        platformResults.push({
          platform: 'twitch',
          ok: true,
          syncedTitle: twTitle,
          discoveredRtmpUrl: twDest.rtmpUrl,
          discoveredStreamKey: twDest.streamKey,
        });
      } catch (err: any) {
        const msg = `Twitch Helix API sync failed: ${err?.message || 'Rate limit / Auth error'}`;
        warnings.push(msg);
        platformResults.push({
          platform: 'twitch',
          ok: false,
          warning: msg,
        });
      }
    } else {
      if (twAcc?.autoDiscoveredStreamKey && !twDest.streamKey) {
        twDest.streamKey = twAcc.autoDiscoveredStreamKey;
      }
      platformResults.push({
        platform: 'twitch',
        ok: true,
        syncedTitle: twTitle,
        discoveredRtmpUrl: twDest.rtmpUrl,
        discoveredStreamKey: twDest.streamKey,
      });
    }
  }

  const requiresFallbackConfirmation = warnings.length > 0;
  return {
    ok: warnings.length === 0,
    requiresFallbackConfirmation,
    warningMessage: requiresFallbackConfirmation
      ? `API sync failed (${warnings.join('; ')}). Fall back to manual RTMP stream?`
      : undefined,
    platformResults,
    updatedDestinations,
  };
}
