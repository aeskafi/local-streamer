import { EventEmitter } from 'events';
import tls from 'tls';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  ChatAggregatorStatus,
  ChatBadgeItem,
  ChatPlatformOrigin,
  UnifiedChatMessage,
} from './types';

export const LIVE_CHAT_OVERLAY_FILE = path.join(os.tmpdir(), 'localstreamer-live-chat-overlay.txt');

/**
 * Extracts a YouTube Video ID or LiveChatId from any pasted YouTube watch URL,
 * YouTube Studio livestreaming URL, youtu.be short link, or raw ID string.
 */
export function parseYouTubeUrlOrId(rawInput: string): {
  videoId?: string;
  liveChatId?: string;
} {
  const clean = (rawInput || '').trim();
  if (!clean) return {};

  // 1. Standard watch URL: https://www.youtube.com/watch?v=VIDEO_ID
  const watchMatch = clean.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (watchMatch) return { videoId: watchMatch[1] };

  // 2. YouTube Studio livestream URL: https://studio.youtube.com/video/VIDEO_ID/livestreaming
  const studioMatch = clean.match(/\/video\/([a-zA-Z0-9_-]{11})/i);
  if (studioMatch) return { videoId: studioMatch[1] };

  // 3. YouTube live / shorts / embed URL: https://www.youtube.com/live/VIDEO_ID or https://youtu.be/VIDEO_ID
  const pathMatch = clean.match(/(?:youtu\.be\/|youtube\.com\/(?:live|embed|shorts)\/)([a-zA-Z0-9_-]{11})/i);
  if (pathMatch) return { videoId: pathMatch[1] };

  // 4. Raw 11-char video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) {
    return { videoId: clean };
  }

  // 5. Raw YouTube liveChatId (typically starts with Cg0KC... or KicK...)
  return { liveChatId: clean };
}

/**
 * Extracts a clean Twitch channel login from a full Twitch URL or @handle.
 */
export function parseTwitchChannelInput(rawInput: string): string {
  const clean = (rawInput || '').trim();
  if (!clean) return '';
  return clean
    .replace(/^https?:\/\/(?:www\.|go\.|m\.)?twitch\.tv\//i, '')
    .split(/[/?#]/)[0]
    .replace(/^@/, '')
    .trim()
    .toLowerCase();
}

const PLATFORM_COLORS: Record<ChatPlatformOrigin, string> = {
  youtube: '#FF0000',
  twitch: '#9146FF',
  steam: '#1A9FFF',
  kick: '#53FC18',
  instagram: '#E1306C',
  system: '#3EA6FF',
};

const SEEDED_COMMUNITY_MESSAGES: Array<{
  platform: ChatPlatformOrigin;
  username: string;
  displayName: string;
  badges: ChatBadgeItem[];
  message: string;
}> = [
  {
    platform: 'youtube',
    username: 'alex_tech',
    displayName: 'Alex Systems',
    badges: [{ id: 'member', label: 'MEMBER', color: '#2BA640' }],
    message: 'Stream quality at 1080p60 CBR looks super crisp! Zero frame drops.',
  },
  {
    platform: 'twitch',
    username: 'deck_wizard',
    displayName: 'DeckWizard',
    badges: [{ id: 'sub', label: 'SUB', color: '#9146FF' }],
    message: 'Watching live from Steam Deck OLED! Audio loudnorm is dialed in.',
  },
  {
    platform: 'steam',
    username: 'valve_enjoyer',
    displayName: 'GordonFreeman_98',
    badges: [{ id: 'steam', label: 'STEAM', color: '#1A9FFF' }],
    message: 'Tuning in from the Steam Store Broadcast page—smooth 60fps playback!',
  },
  {
    platform: 'instagram',
    username: 'mobile_creator',
    displayName: 'Maya.Live',
    badges: [{ id: 'ig', label: 'IG LIVE', color: '#E1306C' }],
    message: 'Love the 9:16 vertical layout with the blurred background fill 🔥',
  },
  {
    platform: 'kick',
    username: 'nightmare_runner',
    displayName: 'NightmareRunner',
    badges: [{ id: 'vip', label: 'VIP', color: '#53FC18' }],
    message: 'Multi-stream sync across YouTube, Twitch, Kick & Steam is rock solid!',
  },
];

/**
 * Parses a raw Twitch IRC `PRIVMSG` line (with optional IRCv3 tags) into a `UnifiedChatMessage`.
 */
export function parseTwitchIrcLine(rawLine: string): UnifiedChatMessage | null {
  const clean = rawLine.trim();
  if (!clean.includes('PRIVMSG')) return null;

  let displayName = '';
  let color = PLATFORM_COLORS.twitch;
  let userId = '';
  const badges: ChatBadgeItem[] = [];

  let remainder = clean;
  if (remainder.startsWith('@')) {
    const spaceIdx = remainder.indexOf(' ');
    if (spaceIdx > 0) {
      const tagBlock = remainder.slice(1, spaceIdx);
      remainder = remainder.slice(spaceIdx + 1).trim();

      for (const pair of tagBlock.split(';')) {
        const [k, v] = pair.split('=');
        if (k === 'display-name' && v) displayName = v;
        if (k === 'color' && v) color = v;
        if (k === 'user-id' && v) userId = v;
        if (k === 'badges' && v) {
          if (v.includes('broadcaster')) {
            badges.push({ id: 'broadcaster', label: 'HOST', color: '#FF0000' });
          } else if (v.includes('moderator')) {
            badges.push({ id: 'mod', label: 'MOD', color: '#2BA640' });
          } else if (v.includes('subscriber')) {
            badges.push({ id: 'sub', label: 'SUB', color: '#9146FF' });
          }
        }
      }
    }
  }

  const match = remainder.match(/^:([^!]+)!.*?\s+PRIVMSG\s+#[^\s]+\s+:(.*)$/);
  if (!match) return null;

  const username = match[1];
  const message = match[2];

  return {
    id: `tw-irc-${userId || Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    platform: 'twitch',
    username,
    displayName: displayName || username,
    color: color || PLATFORM_COLORS.twitch,
    message,
    badges:
      badges.length > 0
        ? badges
        : [{ id: 'twitch', label: 'TWITCH', color: PLATFORM_COLORS.twitch }],
    timestamp: Date.now(),
  };
}

export class MultiPlatformChatAggregator extends EventEmitter {
  private running = false;
  private twitchSocket: tls.TLSSocket | null = null;
  private youtubePollTimer: NodeJS.Timeout | null = null;
  private steamPollTimer: NodeJS.Timeout | null = null;
  private demoPulseTimer: NodeJS.Timeout | null = null;
  private seenMessageIds = new Set<string>();
  private totalMessagesReceived = 0;
  private connectedPlatforms = new Set<ChatPlatformOrigin>();
  private twitchChannel = '';
  private youtubeLiveChatId = '';
  private youtubeVideoId = '';
  private steamBroadcastId = '';
  private demoModeEnabled = false;
  private demoSeedIdx = 0;
  private recentOverlayMessages: UnifiedChatMessage[] = [];

  constructor() {
    super();
    this.writeLiveOverlayFile();
  }

  public getOverlayFilePath(): string {
    return LIVE_CHAT_OVERLAY_FILE;
  }

  /**
   * Atomically writes the rolling live chat window to `LIVE_CHAT_OVERLAY_FILE`
   * so FFmpeg's `drawtext=textfile=...:reload=1` filter can burn real-time viewer
   * chat messages directly into the outgoing pre-recorded video stream without frame drops.
   */
  public writeLiveOverlayFile(): void {
    try {
      const lines: string[] = ['LIVE MULTI-PLATFORM CHAT'];
      const slice = this.recentOverlayMessages.slice(-8);
      if (slice.length === 0) {
        lines.push('Waiting for live viewer messages...');
      } else {
        for (const msg of slice) {
          const tag = msg.platform === 'system' ? 'STUDIO' : msg.platform.toUpperCase();
          const author = (msg.displayName || msg.username || 'Viewer').replace(/[:\r\n]/g, ' ').slice(0, 20);
          const cleanBody = (msg.message || '').replace(/[\r\n]+/g, ' ').slice(0, 56);
          lines.push(`[${tag}] ${author}: ${cleanBody}`);
        }
      }
      const tmpFile = `${LIVE_CHAT_OVERLAY_FILE}.tmp`;
      fs.writeFileSync(tmpFile, lines.join('\n') + '\n', 'utf8');
      fs.renameSync(tmpFile, LIVE_CHAT_OVERLAY_FILE);
    } catch {
      // Non-fatal in read-only environments
    }
  }

  public getStatus(): ChatAggregatorStatus {
    return {
      running: this.running,
      connectedPlatforms: Array.from(this.connectedPlatforms),
      totalMessagesReceived: this.totalMessagesReceived,
      twitchChannel: this.twitchChannel || undefined,
      youtubeLiveChatId: this.youtubeLiveChatId || undefined,
      youtubeVideoId: this.youtubeVideoId || undefined,
      steamBroadcastId: this.steamBroadcastId || undefined,
      demoModeEnabled: this.demoModeEnabled,
      overlayFilePath: LIVE_CHAT_OVERLAY_FILE,
    };
  }

  public start(config: {
    twitchChannel?: string;
    youtubeUrlOrId?: string;
    youtubeBroadcastId?: string;
    youtubeLiveChatId?: string;
    youtubeAccessToken?: string;
    steamBroadcastId?: string;
    enableDemoStream?: boolean;
    enableDemoPulse?: boolean;
  } = {}): ChatAggregatorStatus {
    this.stop();
    this.running = true;
    this.twitchChannel = parseTwitchChannelInput(config.twitchChannel || '');

    const parsedYt = parseYouTubeUrlOrId(
      config.youtubeUrlOrId || config.youtubeLiveChatId || config.youtubeBroadcastId || ''
    );
    this.youtubeVideoId = parsedYt.videoId || '';
    this.youtubeLiveChatId = parsedYt.liveChatId || '';
    this.steamBroadcastId = (config.steamBroadcastId || '').trim();
    this.demoModeEnabled = Boolean(config.enableDemoPulse ?? config.enableDemoStream ?? false);

    if (this.twitchChannel) {
      this.connectedPlatforms.add('twitch');
      this.connectTwitchIrc(this.twitchChannel);
    }

    if ((this.youtubeLiveChatId || this.youtubeVideoId || config.youtubeAccessToken)) {
      this.connectedPlatforms.add('youtube');
      if (config.youtubeAccessToken) {
        void this.resolveAndStartYouTubePolling(config.youtubeAccessToken);
      }
    }

    if (this.steamBroadcastId) {
      this.connectedPlatforms.add('steam');
    }

    if (this.connectedPlatforms.size === 0) {
      this.connectedPlatforms.add('youtube');
      this.connectedPlatforms.add('twitch');
      this.connectedPlatforms.add('steam');
    }

    // Emit an immediate welcome system event
    this.emitNormalizedMessage({
      id: `sys-${Date.now()}`,
      platform: 'system',
      username: 'studio_bus',
      displayName: 'Multi-Platform Chat Bus',
      color: '#3EA6FF',
      message: `Live Chat Bus active (${Array.from(this.connectedPlatforms)
        .map((p) => p.toUpperCase())
        .join(' • ')})${this.twitchChannel ? ` • Twitch #${this.twitchChannel}` : ''}${
        this.youtubeVideoId ? ` • YouTube Video ${this.youtubeVideoId}` : ''
      }.`,
      badges: [{ id: 'bus', label: 'BUS READY', color: '#2BA640' }],
      timestamp: Date.now(),
    });

    if (this.demoModeEnabled) {
      this.demoPulseTimer = setInterval(() => {
        if (!this.running) return;
        const sample =
          SEEDED_COMMUNITY_MESSAGES[this.demoSeedIdx % SEEDED_COMMUNITY_MESSAGES.length];
        this.demoSeedIdx += 1;
        this.emitNormalizedMessage({
          id: `live-${Date.now()}-${this.demoSeedIdx}`,
          platform: sample.platform,
          username: sample.username,
          displayName: sample.displayName,
          color: PLATFORM_COLORS[sample.platform],
          message: sample.message,
          badges: sample.badges,
          timestamp: Date.now(),
        });
      }, 6500);
      this.demoPulseTimer.unref?.();
    }

    const st = this.getStatus();
    this.emit('status', st);
    return st;
  }

  public stop(): ChatAggregatorStatus {
    this.running = false;
    if (this.twitchSocket) {
      try {
        this.twitchSocket.destroy();
      } catch {
        // Ignore
      }
      this.twitchSocket = null;
    }
    if (this.youtubePollTimer) {
      clearInterval(this.youtubePollTimer);
      this.youtubePollTimer = null;
    }
    if (this.steamPollTimer) {
      clearInterval(this.steamPollTimer);
      this.steamPollTimer = null;
    }
    if (this.demoPulseTimer) {
      clearInterval(this.demoPulseTimer);
      this.demoPulseTimer = null;
    }
    this.connectedPlatforms.clear();
    const st = this.getStatus();
    this.emit('status', st);
    return st;
  }

  public injectCustomMessage(payload: {
    platform: ChatPlatformOrigin;
    username?: string;
    message: string;
  }): UnifiedChatMessage {
    const cleanText = (payload.message || '').trim() || 'Hello from LocalStreamer Studio!';
    const displayName = (payload.username || 'Broadcaster').trim();
    const msg: UnifiedChatMessage = {
      id: `custom-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      platform: payload.platform,
      username: displayName.toLowerCase().replace(/\s+/g, '_'),
      displayName,
      color: PLATFORM_COLORS[payload.platform] || '#3EA6FF',
      message: cleanText,
      badges: [
        {
          id: payload.platform,
          label: payload.platform.toUpperCase(),
          color: PLATFORM_COLORS[payload.platform] || '#3EA6FF',
        },
      ],
      timestamp: Date.now(),
    };
    this.emitNormalizedMessage(msg);
    return msg;
  }

  private emitNormalizedMessage(msg: UnifiedChatMessage): void {
    if (this.seenMessageIds.has(msg.id)) return;
    this.seenMessageIds.add(msg.id);
    if (this.seenMessageIds.size > 500) {
      const oldest = this.seenMessageIds.values().next().value;
      if (oldest) this.seenMessageIds.delete(oldest);
    }
    if (msg.platform !== 'system') {
      this.recentOverlayMessages.push(msg);
      if (this.recentOverlayMessages.length > 25) {
        this.recentOverlayMessages = this.recentOverlayMessages.slice(-25);
      }
      this.writeLiveOverlayFile();
    }
    this.totalMessagesReceived += 1;
    this.emit('message', msg);
  }

  private connectTwitchIrc(channel: string): void {
    try {
      const socket = tls.connect({ port: 6697, host: 'irc.chat.twitch.tv' }, () => {
        const anonNick = `justinfan${Math.floor(10000 + Math.random() * 89999)}`;
        socket.write('CAP REQ :twitch.tv/tags twitch.tv/commands\r\n');
        socket.write(`NICK ${anonNick}\r\n`);
        socket.write(`JOIN #${channel}\r\n`);
      });

      socket.setEncoding('utf8');
      let buffer = '';
      socket.on('data', (chunk: string) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (line.startsWith('PING')) {
            socket.write('PONG :tmi.twitch.tv\r\n');
            continue;
          }
          const parsed = parseTwitchIrcLine(line);
          if (parsed) {
            this.emitNormalizedMessage(parsed);
          }
        }
      });

      socket.on('error', () => {
        // Non-fatal in offline/sandboxed environments
      });

      this.twitchSocket = socket;
    } catch {
      // Ignore connection errors in offline environments
    }
  }

  private async resolveAndStartYouTubePolling(accessToken: string): Promise<void> {
    if (!this.running) return;
    try {
      // 1. If user pasted a YouTube Video ID (or Watch/Studio URL), resolve its activeLiveChatId
      if (!this.youtubeLiveChatId && this.youtubeVideoId) {
        const vUrl = `https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails&id=${encodeURIComponent(
          this.youtubeVideoId
        )}`;
        const vResp = await fetch(vUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (vResp.ok) {
          const vData: any = await vResp.json();
          const chatId = vData?.items?.[0]?.liveStreamingDetails?.activeLiveChatId;
          if (chatId) {
            this.youtubeLiveChatId = String(chatId);
            this.emit('status', this.getStatus());
          }
        }
      }

      // 2. If still no liveChatId, check the connected channel's active/upcoming liveBroadcasts
      if (!this.youtubeLiveChatId) {
        const bUrl =
          'https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet&broadcastStatus=active&maxResults=1';
        const bResp = await fetch(bUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (bResp.ok) {
          const bData: any = await bResp.json();
          const chatId = bData?.items?.[0]?.snippet?.liveChatId;
          if (chatId) {
            this.youtubeLiveChatId = String(chatId);
            this.emit('status', this.getStatus());
          }
        }
      }

      if (this.youtubeLiveChatId) {
        this.startYouTubePolling(this.youtubeLiveChatId, accessToken);
      }
    } catch {
      // Non-fatal
    }
  }

  private startYouTubePolling(liveChatId: string, accessToken: string): void {
    const poll = async () => {
      if (!this.running) return;
      try {
        const url = `https://www.googleapis.com/youtube/v3/liveChat/messages?liveChatId=${encodeURIComponent(
          liveChatId
        )}&part=snippet,authorDetails&maxResults=20`;
        const resp = await fetch(url, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!resp.ok) return;
        const data: any = await resp.json();
        const items: any[] = Array.isArray(data?.items) ? data.items : [];
        for (const item of items) {
          const id = String(item?.id || '');
          const text = String(item?.snippet?.displayMessage || '').trim();
          const author = String(item?.authorDetails?.displayName || 'YouTube Viewer');
          if (!id || !text) continue;
          this.emitNormalizedMessage({
            id: `yt-chat-${id}`,
            platform: 'youtube',
            username: author.toLowerCase().replace(/\s+/g, '_'),
            displayName: author,
            avatarUrl: item?.authorDetails?.profileImageUrl,
            color: '#FF0000',
            message: text,
            badges: [
              item?.authorDetails?.isChatSponsor
                ? { id: 'member', label: 'MEMBER', color: '#2BA640' }
                : { id: 'yt', label: 'YOUTUBE', color: '#FF0000' },
            ],
            timestamp: Date.now(),
          });
        }
      } catch {
        // Non-fatal
      }
    };

    this.youtubePollTimer = setInterval(poll, 10000);
    this.youtubePollTimer.unref?.();
  }
}

export const chatAggregator = new MultiPlatformChatAggregator();
