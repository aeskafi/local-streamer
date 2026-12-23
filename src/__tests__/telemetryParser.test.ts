import { describe, expect, it } from 'vitest';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {
  ASTATS_METADATA_FILTER,
  buildBrbSlateFfmpegCommand,
  buildFfmpegMultiStreamCommand,
  buildSceneLayoutVideoFilter,
  buildTeeMuxerArgument,
  formatMsToTimecode,
  parseAudioStatsLine,
  parseAvailableEncodersOutput,
  parseProgressBlock,
  parseStderrLine,
  parseTimecodeToMs,
  PREVIEW_PIPE_VF,
  resolvePlatformBitratePolicy,
  resolveVideoEncoder,
  syncSceneLayoutTextFiles,
  writeBannerOverlayFile,
  writeBrbTextFiles,
} from '../../electron/telemetryParser';
import { FfmpegEngine } from '../../electron/ffmpegEngine';
import {
  decryptTokenPayload,
  encryptTokenPayload,
  oauthLoopbackManager,
  parseGoogleClientSecretJson,
  TWITCH_OAUTH_SCOPES,
  YOUTUBE_OAUTH_SCOPES,
} from '../../electron/auth/oauthServer';
import {
  executePreFlightMetadataSync,
  searchTwitchCategoriesCatalog,
} from '../../electron/preFlightSync';
import { DEFAULT_LAYOUT_PROFILES, DEFAULT_METADATA, DEFAULT_SETTINGS } from '../../electron/storage';
import { ConnectedAccount, OAuthProvider, StreamDestination } from '../../electron/types';
import {
  LIVE_CHAT_OVERLAY_FILE,
  MultiPlatformChatAggregator,
  parseTwitchChannelInput,
  parseTwitchIrcLine,
  parseYouTubeUrlOrId,
} from '../../electron/chatAggregator';
import { FrameBufferRingPool } from '../lib/sceneCompositor';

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
    expect(brb.displayCommand).toContain('color=c=0x0f172a');
    expect(brb.displayCommand).toContain('localstreamer-brb-title.txt');
    expect(brb.displayCommand).toContain('reload=1');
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
  }, 20000);

  it('executes end-to-end OAuth 2.0 loopback handshakes and syncs YouTube broadcast, 16:9 thumbnail & Twitch channel metadata', async () => {
    const apiLogs: string[] = [];
    const capturedRequests: Array<{ method: string; url: string; contentType?: string; bodyLen: number }> = [];

    // Spin up a local mock Google OAuth + YouTube Data API v3 + Twitch Helix server
    const mockApiServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks);
        const url = req.url || '/';
        capturedRequests.push({
          method: req.method || 'GET',
          url,
          contentType: req.headers['content-type'],
          bodyLen: rawBody.length,
        });

        // 1. Google OAuth 2.0 Token Exchange
        if (req.method === 'POST' && url === '/google/token') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              access_token: 'ya29.e2e_verified_youtube_token',
              refresh_token: '1//0e2e_verified_youtube_refresh',
              expires_in: 3600,
              token_type: 'Bearer',
            })
          );
          return;
        }

        // 2. YouTube Data API v3 Channel Verification
        if (req.method === 'GET' && url.startsWith('/youtube/v3/channels')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              items: [
                {
                  id: 'UC-E2E-LOCALSTREAMER',
                  snippet: {
                    title: 'LocalStreamer Studio Official',
                    customUrl: '@localstreamer',
                    thumbnails: {
                      default: { url: 'https://yt3.ggpht.com/localstreamer-avatar.png' },
                    },
                  },
                  statistics: {
                    subscriberCount: '128500',
                  },
                },
              ],
            })
          );
          return;
        }

        // 3. YouTube liveStreams.list (retrieve RTMP ingestion address & stream key)
        if (req.method === 'GET' && url.startsWith('/youtube/v3/liveStreams')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              items: [
                {
                  id: 'yt-stream-id-999',
                  cdn: {
                    ingestionInfo: {
                      ingestionAddress: 'rtmp://a.rtmp.youtube.com/live2',
                      streamName: 'yt-live-e2e-key-7788',
                    },
                  },
                },
              ],
            })
          );
          return;
        }

        // 4. YouTube liveBroadcasts.insert (Step A)
        if (req.method === 'POST' && url.startsWith('/youtube/v3/liveBroadcasts?part=snippet')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              id: 'yt-broadcast-id-2026',
              snippet: { title: 'E2E Verified Broadcast' },
            })
          );
          return;
        }

        // 5. YouTube liveBroadcasts.bind (Step C)
        if (req.method === 'POST' && url.startsWith('/youtube/v3/liveBroadcasts/bind')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              id: 'yt-broadcast-id-2026',
              contentDetails: { boundStreamId: 'yt-stream-id-999' },
            })
          );
          return;
        }

        // 6. YouTube thumbnails.set (Step B multipart upload)
        if (req.method === 'POST' && url.startsWith('/upload/youtube/v3/thumbnails/set')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              items: [{ default: { url: 'https://i.ytimg.com/vi/yt-broadcast-id-2026/hqdefault.jpg' } }],
            })
          );
          return;
        }

        // 7. Twitch OAuth 2.0 Token Exchange
        if (req.method === 'POST' && url === '/twitch/token') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              access_token: 'tw_e2e_verified_access_token',
              refresh_token: 'tw_e2e_verified_refresh_token',
              expires_in: 14400,
            })
          );
          return;
        }

        // 8. Twitch Helix GET /users
        if (req.method === 'GET' && url === '/helix/users') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              data: [
                {
                  id: '99887766',
                  login: 'localstreamer_tv',
                  display_name: 'LocalStreamer_TV',
                  profile_image_url: 'https://static-cdn.jtvnw.net/avatar.png',
                },
              ],
            })
          );
          return;
        }

        // 9. Twitch Helix GET /streams/key
        if (req.method === 'GET' && url.startsWith('/helix/streams/key')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              data: [{ stream_key: 'live_99887766_twitch_e2e_key' }],
            })
          );
          return;
        }

        // 10. Twitch Helix PATCH /channels
        if (req.method === 'PATCH' && url.startsWith('/helix/channels')) {
          res.writeHead(204);
          res.end();
          return;
        }

        res.writeHead(404);
        res.end('Not found');
      });
    });

    await new Promise<void>((resolve) => mockApiServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = mockApiServer.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      oauthLoopbackManager.setLogCallback((msg: string) => apiLogs.push(msg));
      oauthLoopbackManager.setEndpointOverrides({
        googleTokenUrl: `${baseUrl}/google/token`,
        googleApiBaseUrl: baseUrl,
        twitchTokenUrl: `${baseUrl}/twitch/token`,
        twitchApiBaseUrl: baseUrl,
      });

      const syncedAccounts: Partial<Record<OAuthProvider, ConnectedAccount>> = {};

      // A. Trigger YouTube OAuth 2.0 Loopback Flow on port 8991
      const ytStart = await oauthLoopbackManager.startOAuthFlow(
        'youtube',
        {
          youtubeClientId: 'test-yt-client-id.apps.googleusercontent.com',
          youtubeClientSecret: 'test-yt-client-secret',
          twitchClientId: 'test-tw-client-id',
          twitchClientSecret: 'test-tw-client-secret',
          loopbackPort: 8991,
        },
        (provider: OAuthProvider, account: ConnectedAccount) => {
          syncedAccounts[provider] = account;
        }
      );

      expect(ytStart.ok).toBe(true);
      expect(ytStart.authUrl).toContain('accounts.google.com');
      for (const scope of YOUTUBE_OAUTH_SCOPES) {
        expect(ytStart.authUrl).toContain(encodeURIComponent(scope));
      }

      // Simulate Google redirecting user back to local loopback server
      const ytCallbackResp = await fetch('http://127.0.0.1:8991/oauth2callback?code=google_auth_code_e2e');
      expect(ytCallbackResp.status).toBe(200);
      expect(syncedAccounts.youtube?.connected).toBe(true);
      expect(syncedAccounts.youtube?.displayName).toBe('LocalStreamer Studio Official');
      expect(syncedAccounts.youtube?.handle).toBe('@localstreamer');
      expect(syncedAccounts.youtube?.subscriberOrFollowerCount).toBe('128.5K subscribers');

      // B. Trigger Twitch OAuth 2.0 Loopback Flow on port 8991
      const twStart = await oauthLoopbackManager.startOAuthFlow(
        'twitch',
        {
          youtubeClientId: 'test-yt-client-id.apps.googleusercontent.com',
          youtubeClientSecret: 'test-yt-client-secret',
          twitchClientId: 'test-tw-client-id',
          twitchClientSecret: 'test-tw-client-secret',
          loopbackPort: 8991,
        },
        (provider: OAuthProvider, account: ConnectedAccount) => {
          syncedAccounts[provider] = account;
        }
      );

      expect(twStart.ok).toBe(true);
      for (const scope of TWITCH_OAUTH_SCOPES) {
        expect(twStart.authUrl).toContain(encodeURIComponent(scope));
      }

      const twCallbackResp = await fetch('http://127.0.0.1:8991/twitch/callback?code=twitch_auth_code_e2e');
      expect(twCallbackResp.status).toBe(200);
      expect(syncedAccounts.twitch?.connected).toBe(true);
      expect(syncedAccounts.twitch?.displayName).toBe('LocalStreamer_TV');

      // C. Execute Pre-Flight Metadata + 16:9 Thumbnail Sync against Mock API Server
      const samplePngBase64 =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

      const destinations: StreamDestination[] = [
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

      const preFlight = await executePreFlightMetadataSync(
        {
          ...DEFAULT_METADATA,
          title: 'E2E Verified Broadcast — YouTube Studio Control Room',
          description: 'Full E2E test of broadcast insert, 16:9 thumbnail upload & stream key bind.',
          visibility: 'public',
          youtubeCategoryId: '28',
          youtubeLatencyPreference: 'low',
          thumbnailDataUrl: samplePngBase64,
          twitchCategoryId: '509670',
          twitchTags: ['LocalStreamer', 'FFmpeg', 'E2E'],
        },
        destinations,
        {
          youtube: syncedAccounts.youtube!,
          twitch: syncedAccounts.twitch!,
        },
        {
          youtubeClientId: 'test-yt-client-id.apps.googleusercontent.com',
          youtubeClientSecret: 'test-yt-client-secret',
          twitchClientId: 'test-tw-client-id',
          twitchClientSecret: 'test-tw-client-secret',
          loopbackPort: 8991,
        },
        {
          googleApiBaseUrl: baseUrl,
          twitchApiBaseUrl: baseUrl,
          onApiLog: (msg: string) => apiLogs.push(msg),
        }
      );

      expect(preFlight.ok).toBe(true);
      expect(preFlight.platformResults.length).toBe(2);

      const ytRes = preFlight.platformResults.find((r) => r.platform === 'youtube');
      const twRes = preFlight.platformResults.find((r) => r.platform === 'twitch');

      expect(ytRes?.ok).toBe(true);
      expect(ytRes?.broadcastId).toBe('yt-broadcast-id-2026');
      expect(ytRes?.boundStreamId).toBe('yt-stream-id-999');
      expect(ytRes?.thumbnailUploaded).toBe(true);
      expect(ytRes?.discoveredStreamKey).toBe('yt-live-e2e-key-7788');

      expect(twRes?.ok).toBe(true);
      expect(twRes?.httpStatus).toBe(204);
      expect(twRes?.discoveredStreamKey).toBe('live_99887766_twitch_e2e_key');

      // Verify auto-bound RTMP stream keys in updatedDestinations
      const updatedYt = preFlight.updatedDestinations?.find((d) => d.platform === 'youtube');
      const updatedTw = preFlight.updatedDestinations?.find((d) => d.platform === 'twitch');
      expect(updatedYt?.streamKey).toBe('yt-live-e2e-key-7788');
      expect(updatedTw?.streamKey).toBe('live_99887766_twitch_e2e_key');

      // Verify multipart thumbnail upload request was sent
      const thumbReq = capturedRequests.find((r) =>
        r.url.startsWith('/upload/youtube/v3/thumbnails/set')
      );
      expect(thumbReq).toBeDefined();
      expect(thumbReq?.contentType).toContain('multipart/related');
      expect(thumbReq?.bodyLen).toBeGreaterThan(50);

      // D. Verify Direct Access Token Connect (Instant 30s Path without Google Cloud Client ID)
      const directYt = await oauthLoopbackManager.connectWithDirectAccessToken({
        provider: 'youtube',
        accessToken: 'Bearer ya29.direct_playground_token',
      });
      expect(directYt.ok).toBe(true);
      expect(directYt.account?.displayName).toBe('LocalStreamer Studio Official');
      expect(directYt.discoveredStreamKey).toBe('yt-live-e2e-key-7788');

      // Verify refreshAccountToken with empty youtubeClientId NEVER overwrites real ya29.* token with simulated token
      const refreshedDirectYt = await oauthLoopbackManager.refreshAccountToken(
        'youtube',
        directYt.account!,
        {
          youtubeClientId: '',
          youtubeClientSecret: '',
          twitchClientId: '',
          twitchClientSecret: '',
          loopbackPort: 8989,
        }
      );
      const decryptedAfterRefresh = decryptTokenPayload(refreshedDirectYt.encryptedTokenBlob);
      expect(decryptedAfterRefresh?.accessToken).toBe('ya29.direct_playground_token');

      // E. Verify Google Cloud client_secret.json parser
      const parsedJson = parseGoogleClientSecretJson(
        JSON.stringify({
          installed: {
            client_id: '12345-desktop.apps.googleusercontent.com',
            client_secret: 'GOCSPX-desktop-secret',
          },
        })
      );
      expect(parsedJson?.clientId).toBe('12345-desktop.apps.googleusercontent.com');
      expect(parsedJson?.clientSecret).toBe('GOCSPX-desktop-secret');
    } finally {
      oauthLoopbackManager.stopServer();
      oauthLoopbackManager.setEndpointOverrides(null);
      oauthLoopbackManager.setLogCallback(null);
      await new Promise<void>((resolve) => mockApiServer.close(() => resolve()));
    }
  });

  it('optimizes CBR bitrate caps across YouTube, Kick (8000k), and Twitch (6000k) and validates Kick RTMPS Pre-Flight', async () => {
    const ytOnly: StreamDestination[] = [
      {
        id: 'yt',
        platform: 'youtube',
        name: 'YouTube Live',
        rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: 'yt-key-1234',
        enabled: true,
        status: 'idle',
      },
    ];
    const kickDest: StreamDestination = {
      id: 'kick',
      platform: 'kick',
      name: 'Kick',
      rtmpUrl: 'rtmp://fa723fc1b171.global-contribute.live-video.net/app',
      streamKey: 'sk_us-east-1_kick_live_key_9988',
      enabled: true,
      status: 'idle',
    };
    const twitchDest: StreamDestination = {
      id: 'tw',
      platform: 'twitch',
      name: 'Twitch',
      rtmpUrl: 'rtmp://live.twitch.tv/app',
      streamKey: 'live_12345_twitch_key',
      enabled: true,
      status: 'idle',
    };

    // 1. YouTube-only allows 12,000 kbps without capping and keeps -c:v copy even on 8,500 kbps source files
    const ytPolicy = resolvePlatformBitratePolicy(ytOnly, 12000, 8500, true);
    expect(ytPolicy.effectiveVideoBitrateKbps).toBe(12000);
    expect(ytPolicy.maxSafeVideoBitrateKbps).toBe(51000);
    expect(ytPolicy.requiresTranscodeForCap).toBe(false);

    // 2. YouTube + Kick caps target CBR at 8,000 kbps (Kick AWS IVS limit)
    const kickPolicy = resolvePlatformBitratePolicy([...ytOnly, kickDest], 12000, 8600, true);
    expect(kickPolicy.effectiveVideoBitrateKbps).toBe(8000);
    expect(kickPolicy.limitingPlatform).toBe('kick');
    expect(kickPolicy.maxSafeVideoBitrateKbps).toBe(8000);
    expect(kickPolicy.requiresTranscodeForCap).toBe(true);

    // 3. Multi-stream with Twitch caps target CBR at 6,000 kbps and transcodes >8,200 kbps source files
    const twitchPolicy = resolvePlatformBitratePolicy([ytOnly[0], kickDest, twitchDest], 10000, 8437, true);
    expect(twitchPolicy.effectiveVideoBitrateKbps).toBe(6000);
    expect(twitchPolicy.limitingPlatform).toBe('twitch');
    expect(twitchPolicy.requiresTranscodeForCap).toBe(true);

    const cappedCmd = buildFfmpegMultiStreamCommand('/videos/high_bitrate_obs.mp4', [twitchDest], {
      bufferGuard: false,
      sourceBitrateKbps: 8437,
      settings: {
        ...DEFAULT_SETTINGS,
        videoBitrateKbps: 10000,
        enforcePlatformBitrateCap: true,
      },
    });
    expect(cappedCmd.args).toContain('libx264');
    expect(cappedCmd.displayCommand).toContain('-b:v 6000k -maxrate 6000k -bufsize 12000k');

    // 4. Kick Pre-Flight normalizes rtmp:// to rtmps://.../app and verifies Kick stream key
    const kickPreFlight = await executePreFlightMetadataSync(
      {
        ...DEFAULT_METADATA,
        kickCategoryName: 'Little Nightmares',
        kickLanguage: 'English',
      },
      [kickDest],
      {} as Record<OAuthProvider, ConnectedAccount>,
      {
        youtubeClientId: '',
        youtubeClientSecret: '',
        twitchClientId: '',
        twitchClientSecret: '',
        loopbackPort: 8989,
      }
    );
    const kickRes = kickPreFlight.platformResults.find((r) => r.platform === 'kick');
    expect(kickRes?.ok).toBe(true);
    const updatedKick = kickPreFlight.updatedDestinations?.find((d) => d.platform === 'kick');
    expect(updatedKick?.rtmpUrl).toBe('rtmps://fa723fc1b171.global-contribute.live-video.net/app');
  });

  it('gracefully connects YouTube Instant Connect token via zero-quota Google OAuth2 UserInfo when OAuth Playground shared quota returns HTTP 403 quotaExceeded', async () => {
    const quotaMockServer = http.createServer((req, res) => {
      const url = req.url || '/';
      if (url.startsWith('/youtube/v3/channels')) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error: {
              code: 403,
              message:
                'The request cannot be completed because you have exceeded your <a href="/youtube/data/getting-started#quota">quota</a>.',
              errors: [{ reason: 'quotaExceeded', domain: 'youtube.quota' }],
            },
          })
        );
        return;
      }
      if (url.startsWith('/oauth2/v3/userinfo')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            sub: 'google-sub-998877',
            name: 'Creator Studio Live',
            email: 'creator@example.com',
            picture: 'https://lh3.googleusercontent.com/a/example-creator',
          })
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => quotaMockServer.listen(0, '127.0.0.1', () => resolve()));
    const port = (quotaMockServer.address() as any).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      oauthLoopbackManager.setEndpointOverrides({
        googleApiBaseUrl: base,
        googleUserInfoUrl: `${base}/oauth2/v3/userinfo`,
      });

      const res = await oauthLoopbackManager.connectWithDirectAccessToken({
        provider: 'youtube',
        accessToken: 'ya29.mock_playground_token',
        existingStreamKey: 'xxxx-xxxx-xxxx-xxxx',
      });

      expect(res.ok).toBe(true);
      expect(res.account?.connected).toBe(true);
      expect(res.account?.displayName).toBe('Creator Studio Live');
      expect(res.account?.handle).toBe('@creator');
      expect(res.discoveredStreamKey).toBe('xxxx-xxxx-xxxx-xxxx');
      expect(res.quotaWarning).toContain('shared public Client ID');
    } finally {
      oauthLoopbackManager.setEndpointOverrides(null);
      await new Promise<void>((resolve) => quotaMockServer.close(() => resolve()));
    }
  });

  it('builds 9:16 Instagram Live RTMPS vertical filter & 44.1kHz AAC pipeline, Steam Store Broadcast 7000k policy, Twitch IRC parser, and zero-GC FrameBufferRingPool', async () => {
    const instagramDest: StreamDestination = {
      id: 'dest-instagram',
      platform: 'instagram',
      name: 'Instagram Live (9:16)',
      rtmpUrl: 'rtmps://live-upload.instagram.com:443/rtmp',
      streamKey: 'IG-9988776655443322',
      enabled: true,
      status: 'idle',
      layoutProfileId: 'layout-vertical-9x16',
    };
    const steamDest: StreamDestination = {
      id: 'dest-steam',
      platform: 'steam',
      name: 'Steam Store Broadcast',
      rtmpUrl: 'rtmp://ingest-rtmp.broadcast.steamcontent.com/app',
      streamKey: 'steam_live_token_abc123456',
      enabled: true,
      status: 'idle',
      layoutProfileId: 'layout-horizontal-16x9',
    };

    // 1. Verify 9:16 Vertical Layout Filter Builder (1080x1920 blurred background + custom video placement + live chat drawtext reload=1)
    const verticalProfile = DEFAULT_LAYOUT_PROFILES.find((p) => p.aspectRatio === '9:16')!;
    const vf = buildSceneLayoutVideoFilter(verticalProfile);
    expect(vf).toContain('scale=1080:1920:force_original_aspect_ratio=increase');
    expect(vf).toContain('boxblur=20:5');
    expect(vf).toContain('[bgblur][fgscale]overlay=');
    expect(vf).toContain('reload=1');
    expect(vf).toContain('format=yuv420p');

    // Verify 16:9 Horizontal Layout defaults to burnOverlaysIntoStream=true and burns live chat via drawtext=reload=1
    const horizontalBurnProfile = DEFAULT_LAYOUT_PROFILES.find((p) => p.aspectRatio === '16:9')!;
    expect(horizontalBurnProfile.burnOverlaysIntoStream).toBe(true);
    const vfHorizontal = buildSceneLayoutVideoFilter(horizontalBurnProfile);
    expect(vfHorizontal).toContain('drawtext=textfile=');
    expect(vfHorizontal).toContain('reload=1');
    expect(vfHorizontal).toContain('localstreamer-banner-el-banner-16x9.txt');

    // Verify Buffer Guard + Scene Layout Filter chains both the custom layout and tpad pre/post-roll
    const ytDest: StreamDestination = {
      id: 'dest-youtube',
      platform: 'youtube',
      name: 'YouTube Live',
      rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
      streamKey: 'yt-key-123456',
      enabled: true,
      status: 'idle',
      layoutProfileId: 'layout-horizontal-16x9',
    };
    const bufferedLayoutCmd = buildFfmpegMultiStreamCommand('/videos/recorded.mp4', [ytDest], {
      bufferGuard: true,
      layoutProfile: horizontalBurnProfile,
      enablePreviewPipe: true,
      settings: DEFAULT_SETTINGS,
    });
    expect(bufferedLayoutCmd.displayCommand).toContain('drawtext=textfile=');
    expect(bufferedLayoutCmd.displayCommand).toContain('tpad=start_duration=3');
    expect(bufferedLayoutCmd.args).toContain('pipe:3');

    // 2. Verify Instagram Live FFmpeg Pipeline (4500k CBR cap, 44.1 kHz AAC -ar 44100, 9:16 filter, -g 60)
    const igCmd = buildFfmpegMultiStreamCommand('/videos/gameplay_16x9.mp4', [instagramDest], {
      fps: 30,
      sourceBitrateKbps: 6500,
      layoutProfile: verticalProfile,
      settings: {
        ...DEFAULT_SETTINGS,
        videoBitrateKbps: 9000,
        enforcePlatformBitrateCap: true,
      },
    });
    expect(igCmd.bitratePolicy?.limitingPlatform).toBe('instagram');
    expect(igCmd.bitratePolicy?.effectiveVideoBitrateKbps).toBe(4500);
    expect(igCmd.args).toContain('44100');
    expect(igCmd.displayCommand).toContain('-ar 44100');
    expect(igCmd.displayCommand).toContain('-b:v 4500k -maxrate 4500k -bufsize 9000k');
    expect(igCmd.displayCommand).toContain('boxblur=20:5');

    // 3. Verify Steam Store Broadcast Policy (7000k CBR cap, preserves -c:v copy when source <= 7000k)
    const steamPolicy = resolvePlatformBitratePolicy([steamDest], 10000, 6200, true);
    expect(steamPolicy.limitingPlatform).toBe('steam');
    expect(steamPolicy.effectiveVideoBitrateKbps).toBe(7000);
    expect(steamPolicy.requiresTranscodeForCap).toBe(false);

    // 4. Verify Pre-Flight Validation for Instagram Live & Steam Store Broadcast
    const preFlight = await executePreFlightMetadataSync(
      {
        ...DEFAULT_METADATA,
        instagramStreamTitle: 'Vertical Mobile Gameplay 9:16',
        steamBroadcastTitle: 'Steam Store Page Live Showcase',
        steamAppId: '480',
      },
      [instagramDest, steamDest],
      {} as Record<OAuthProvider, ConnectedAccount>,
      {
        youtubeClientId: '',
        youtubeClientSecret: '',
        twitchClientId: '',
        twitchClientSecret: '',
        loopbackPort: 8989,
      }
    );
    const igPreFlight = preFlight.platformResults.find((r) => r.platform === 'instagram');
    const steamPreFlight = preFlight.platformResults.find((r) => r.platform === 'steam');
    expect(igPreFlight?.ok).toBe(true);
    expect(igPreFlight?.syncedTitle).toBe('Vertical Mobile Gameplay 9:16');
    expect(steamPreFlight?.ok).toBe(true);
    expect(steamPreFlight?.syncedTitle).toBe('Steam Store Page Live Showcase');

    // 5. Verify Twitch IRCv3 Tag Parser & MultiPlatformChatAggregator
    const rawIrc =
      '@badge-info=;badges=broadcaster/1,subscriber/12;color=#9146FF;display-name=DeckStreamer;id=msg-12345;mod=1;subscriber=1 :deckstreamer!deckstreamer@deckstreamer.tmi.twitch.tv PRIVMSG #localstreamer :Testing 9:16 vertical chat overlay!';
    const parsedMsg = parseTwitchIrcLine(rawIrc);
    expect(parsedMsg).not.toBeNull();
    expect(parsedMsg?.platform).toBe('twitch');
    expect(parsedMsg?.displayName).toBe('DeckStreamer');
    expect(parsedMsg?.color).toBe('#9146FF');
    expect(parsedMsg?.message).toBe('Testing 9:16 vertical chat overlay!');
    expect(parsedMsg?.badges.some((b) => b.label === 'HOST')).toBe(true);

    const aggregator = new MultiPlatformChatAggregator();
    const received: string[] = [];
    aggregator.on('message', (m) => received.push(m.message));
    const injected = aggregator.injectCustomMessage({
      platform: 'steam',
      username: 'ValveViewer',
      message: 'Watching from the Steam Store broadcast page!',
    });
    expect(injected.platform).toBe('steam');
    expect(received).toContain('Watching from the Steam Store broadcast page!');
    expect(aggregator.getOverlayFilePath()).toBe(LIVE_CHAT_OVERLAY_FILE);
    aggregator.stop();

    // Verify YouTube Watch/Studio URL & Twitch URL parsers
    expect(parseYouTubeUrlOrId('https://www.youtube.com/watch?v=dQw4w9WgXcQ').videoId).toBe(
      'dQw4w9WgXcQ'
    );
    expect(
      parseYouTubeUrlOrId('https://studio.youtube.com/video/AbCdEfGh123/livestreaming').videoId
    ).toBe('AbCdEfGh123');
    expect(parseTwitchChannelInput('https://www.twitch.tv/DeckStreamer?sr=a')).toBe('deckstreamer');

    // 6. Verify Zero-GC FrameBufferRingPool
    const ringPool = new FrameBufferRingPool(64, 64, 3);
    const slot0 = ringPool.acquireBuffer(64, 64);
    const slot1 = ringPool.acquireBuffer(64, 64);
    const slot2 = ringPool.acquireBuffer(64, 64);
    const slot3 = ringPool.acquireBuffer(64, 64);
    expect(slot0.byteLength).toBe(64 * 64 * 4);
    expect(slot1).not.toBe(slot0);
    expect(slot2).not.toBe(slot0);
    expect(slot3).toBe(slot0); // Reuses pre-allocated ring slot without new allocation
    expect(ringPool.getPoolSizeMb()).toBeGreaterThan(0);
  });

  it('builds and validates all 4 BRB Intermission modes (slate, video loop, image, layout) with audio bed fallback', () => {
    const destinations: StreamDestination[] = [
      {
        id: 'dest-yt',
        platform: 'youtube',
        name: 'YouTube',
        rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
        streamKey: 'secret-yt-key',
        enabled: true,
        status: 'idle',
      },
    ];

    // 1. Slate Mode (color canvas with custom background, accent, and drawtext files)
    const slateSettings = {
      ...DEFAULT_SETTINGS,
      brbSlateSourceType: 'slate' as const,
      brbSlateTitle: 'STAND BY - STREAM STARTING SOON',
      brbSlateSubtitle: 'GRAB A SNACK & WATER',
      brbBackgroundColor: '#1e1b4b',
      brbAccentColor: '#818cf8',
    };
    const slateCmd = buildBrbSlateFfmpegCommand(destinations, slateSettings, true);
    expect(slateCmd.displayCommand).toContain('color=c=0x1e1b4b');
    expect(slateCmd.displayCommand).toContain('localstreamer-brb-title.txt');
    expect(slateCmd.displayCommand).toContain('localstreamer-brb-subtitle.txt');
    expect(slateCmd.displayCommand).toContain('anullsrc=channel_layout=stereo:sample_rate=48000');
    expect(slateCmd.args).toContain('-re');

    // Verify title/subtitle files written to disk
    const { titleFile, subtitleFile } = writeBrbTextFiles(slateSettings);
    expect(fs.readFileSync(titleFile, 'utf8')).toContain('STAND BY - STREAM STARTING SOON');
    expect(fs.readFileSync(subtitleFile, 'utf8')).toContain('GRAB A SNACK & WATER');

    // 2. Video Loop Mode (-stream_loop -1 with silent stereo audio fallback bed)
    const testVideoFile = path.join(path.resolve('.'), 'test-intermission-dummy.mp4');
    fs.writeFileSync(testVideoFile, 'dummy-video');

    try {
      const videoSettings = {
        ...DEFAULT_SETTINGS,
        brbSlateSourceType: 'video' as const,
        brbCustomVideoPath: testVideoFile,
      };
      const videoCmd = buildBrbSlateFfmpegCommand(destinations, videoSettings, false);
      expect(videoCmd.displayCommand).toContain('-stream_loop -1');
      expect(videoCmd.displayCommand).toContain(testVideoFile);
      expect(videoCmd.displayCommand).toContain('anullsrc');
      expect(videoCmd.displayCommand).toContain('-map 0:a:0?');

      // 3. Image Mode (-loop 1 with padding to target dimensions)
      const testImageFile = path.join(path.resolve('.'), 'test-intermission-art.png');
      fs.writeFileSync(testImageFile, 'dummy-image');
      try {
        const imageSettings = {
          ...DEFAULT_SETTINGS,
          brbSlateSourceType: 'image' as const,
          brbCustomImagePath: testImageFile,
          brbBackgroundColor: '#0f172a',
        };
        const imageCmd = buildBrbSlateFfmpegCommand(destinations, imageSettings, false);
        expect(imageCmd.displayCommand).toContain('-loop 1');
        expect(imageCmd.displayCommand).toContain(testImageFile);
        expect(imageCmd.displayCommand).toContain('pad=1920:1080:(ow-iw)/2:(oh-ih)/2:0x0f172a');
      } finally {
        if (fs.existsSync(testImageFile)) fs.unlinkSync(testImageFile);
      }
    } finally {
      if (fs.existsSync(testVideoFile)) fs.unlinkSync(testVideoFile);
    }

    // 4. Layout Mode (draws active layout overlay stages + chat on top of BRB)
    const horizontalProfile = DEFAULT_LAYOUT_PROFILES.find((p) => p.aspectRatio === '16:9')!;
    const layoutSettings = {
      ...DEFAULT_SETTINGS,
      brbSlateSourceType: 'layout' as const,
      brbIncludeLiveOverlays: true,
    };
    const layoutCmd = buildBrbSlateFfmpegCommand(destinations, layoutSettings, true, false, {
      layoutProfile: horizontalProfile,
    });
    expect(layoutCmd.displayCommand).toContain('localstreamer-brb-title.txt');
    expect(layoutCmd.displayCommand).toContain('localstreamer-live-chat-overlay.txt');
  });

  it('atomically synchronizes banner and chat text files on disk for live drawtext reload=1 updates', () => {
    const profile = DEFAULT_LAYOUT_PROFILES.find((p) => p.aspectRatio === '16:9')!;
    const bannerEl = profile.elements.find((el) => el.type === 'banner')!;

    // Test writeBannerOverlayFile (ASCII sanitized for safe FFmpeg drawtext font rendering)
    const bannerFile = writeBannerOverlayFile({
      ...bannerEl,
      textContent: 'BREAKING NEWS: SPECIAL GUEST JOINED',
    });
    expect(fs.existsSync(bannerFile)).toBe(true);
    expect(fs.readFileSync(bannerFile, 'utf8').trim()).toBe('BREAKING NEWS: SPECIAL GUEST JOINED');

    // Test syncSceneLayoutTextFiles
    syncSceneLayoutTextFiles(profile);
    expect(fs.existsSync(bannerFile)).toBe(true);
  });
});
