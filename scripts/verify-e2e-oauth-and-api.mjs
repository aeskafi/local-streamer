#!/usr/bin/env node
/**
 * End-to-End Verification Script for LocalStreamer OAuth 2.0 Loopback & Metadata/Thumbnail Push Engine
 *
 * Run after `npm run build`:
 *   node scripts/verify-e2e-oauth-and-api.mjs
 */

import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  oauthLoopbackManager,
  YOUTUBE_OAUTH_SCOPES,
  TWITCH_OAUTH_SCOPES,
} = require('../dist-electron/auth/oauthServer.js');
const { executePreFlightMetadataSync } = require('../dist-electron/preFlightSync.js');
const { DEFAULT_METADATA } = require('../dist-electron/storage.js');

async function runVerification() {
  console.log('================================================================================');
  console.log(' LOCALSTREAMER E2E VERIFICATION: OAUTH 2.0 LOOPBACK & REST API METADATA ENGINE');
  console.log('================================================================================\n');

  const mockServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const url = req.url || '/';

      if (req.method === 'POST' && url === '/google/token') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            access_token: 'ya29.e2e_live_control_room_token',
            refresh_token: '1//0e2e_live_control_room_refresh',
            expires_in: 3600,
          })
        );
        return;
      }

      if (req.method === 'GET' && url.startsWith('/youtube/v3/channels')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            items: [
              {
                id: 'UC-LOCALSTREAMER-PRO',
                snippet: {
                  title: 'LocalStreamer Broadcast Studio',
                  customUrl: '@localstreamer',
                  thumbnails: { default: { url: 'https://yt3.ggpht.com/avatar.png' } },
                },
                statistics: { subscriberCount: '254000' },
              },
            ],
          })
        );
        return;
      }

      if (req.method === 'GET' && url.startsWith('/youtube/v3/liveStreams')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            items: [
              {
                id: 'yt-stream-9001',
                cdn: {
                  ingestionInfo: {
                    ingestionAddress: 'rtmp://a.rtmp.youtube.com/live2',
                    streamName: 'yt-key-9001-verified',
                  },
                },
              },
            ],
          })
        );
        return;
      }

      if (req.method === 'POST' && url.startsWith('/youtube/v3/liveBroadcasts?part=snippet')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 'yt-broadcast-2026-live' }));
        return;
      }

      if (req.method === 'POST' && url.startsWith('/youtube/v3/liveBroadcasts/bind')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 'yt-broadcast-2026-live', boundStreamId: 'yt-stream-9001' }));
        return;
      }

      if (req.method === 'POST' && url.startsWith('/upload/youtube/v3/thumbnails/set')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ items: [{ default: { url: 'https://i.ytimg.com/thumb.jpg' } }] }));
        return;
      }

      if (req.method === 'POST' && url === '/twitch/token') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            access_token: 'tw_access_token_verified',
            refresh_token: 'tw_refresh_token_verified',
            expires_in: 14400,
          })
        );
        return;
      }

      if (req.method === 'GET' && url === '/helix/users') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            data: [
              {
                id: '44556677',
                login: 'localstreamer_live',
                display_name: 'LocalStreamer_Live',
                profile_image_url: 'https://static-cdn.jtvnw.net/avatar.png',
              },
            ],
          })
        );
        return;
      }

      if (req.method === 'GET' && url.startsWith('/helix/streams/key')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [{ stream_key: 'live_44556677_tw_verified_key' }] }));
        return;
      }

      if (req.method === 'PATCH' && url.startsWith('/helix/channels')) {
        res.writeHead(204);
        res.end();
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    oauthLoopbackManager.setLogCallback((msg) => console.log(`[IPC:LOG] ${msg}`));
    oauthLoopbackManager.setEndpointOverrides({
      googleTokenUrl: `${baseUrl}/google/token`,
      googleApiBaseUrl: baseUrl,
      twitchTokenUrl: `${baseUrl}/twitch/token`,
      twitchApiBaseUrl: baseUrl,
    });

    const accounts = {};
    const creds = {
      youtubeClientId: 'e2e-yt-client.apps.googleusercontent.com',
      youtubeClientSecret: 'GOCSPX-e2e-secret',
      twitchClientId: 'e2e-twitch-client',
      twitchClientSecret: 'e2e-twitch-secret',
      loopbackPort: 8992,
    };

    console.log('--- STEP 1: Google / YouTube OAuth 2.0 Loopback Handshake ---');
    console.log('Required YouTube Scopes:', YOUTUBE_OAUTH_SCOPES.join(', '));
    await oauthLoopbackManager.startOAuthFlow('youtube', creds, (prov, acc) => {
      accounts[prov] = acc;
    });
    await fetch('http://127.0.0.1:8992/oauth2callback?code=4/0e2e_google_oauth_code');
    console.log('Verified YouTube Profile:', JSON.stringify(accounts.youtube, null, 2), '\n');

    console.log('--- STEP 2: Twitch Helix OAuth 2.0 Loopback Handshake ---');
    console.log('Required Twitch Scopes:', TWITCH_OAUTH_SCOPES.join(', '));
    await oauthLoopbackManager.startOAuthFlow('twitch', creds, (prov, acc) => {
      accounts[prov] = acc;
    });
    await fetch('http://127.0.0.1:8992/twitch/callback?code=e2e_twitch_oauth_code');
    console.log('Verified Twitch Profile:', JSON.stringify(accounts.twitch, null, 2), '\n');

    console.log('--- STEP 3: Pre-Flight Metadata & 16:9 Thumbnail Upload Sync ---');
    const destinations = [
      {
        id: 'dest-youtube',
        platform: 'youtube',
        name: 'YouTube Live',
        rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: '',
        enabled: true,
        status: 'idle',
      },
      {
        id: 'dest-twitch',
        platform: 'twitch',
        name: 'Twitch',
        rtmpUrl: 'rtmp://live.twitch.tv/app',
        streamKey: '',
        enabled: true,
        status: 'idle',
      },
    ];

    const samplePngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    const syncResult = await executePreFlightMetadataSync(
      {
        ...DEFAULT_METADATA,
        title: 'YouTube Studio Live Control Room — Production Broadcast',
        description: 'Streaming with pure -c:v copy and automated REST API synchronization.',
        visibility: 'public',
        youtubeCategoryId: '28',
        youtubeLatencyPreference: 'low',
        thumbnailDataUrl: samplePngDataUrl,
        twitchCategoryId: '509670',
        twitchTags: ['LocalStreamer', 'YouTubeStudio', 'FFmpeg'],
      },
      destinations,
      accounts,
      creds,
      {
        googleApiBaseUrl: baseUrl,
        twitchApiBaseUrl: baseUrl,
        onApiLog: (msg) => console.log(`[IPC:LOG] ${msg}`),
      }
    );

    console.log('\n--- STEP 4: Final Pre-Flight Sync Result & Bound Stream Keys ---');
    console.log(JSON.stringify(syncResult, null, 2));
  } finally {
    oauthLoopbackManager.stopServer();
    mockServer.close();
  }
}

runVerification().catch((err) => {
  console.error(err);
  process.exit(1);
});
