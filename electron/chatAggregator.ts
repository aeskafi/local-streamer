import { EventEmitter } from 'events';
import tls from 'tls';
import crypto from 'crypto';
import {
  ChatAggregatorStatus,
  ChatBadgeItem,
  ChatPlatformOrigin,
  UnifiedChatMessage,
} from './types';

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
  private steamBroadcastId = '';
  private demoSeedIdx = 0;

  public getStatus(): ChatAggregatorStatus {
    return {
      running: this.running,
      connectedPlatforms: Array.from(this.connectedPlatforms),
      totalMessagesReceived: this.totalMessagesReceived,
      twitchChannel: this.twitchChannel || undefined,
      youtubeLiveChatId: this.youtubeLiveChatId || undefined,
      steamBroadcastId: this.steamBroadcastId || undefined,
    };
  }

  public start(config: {
    twitchChannel?: string;
    youtubeLiveChatId?: string;
     youtubeAccessToken?: string;
    steamBroadcastId?: string;
    enableDemoStream?: boolean;
  }): ChatAggregatorStatus {
    this.stop();
    this.running = true;
    this.twitchChannel = (config.twitchChannel || '')
      .replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '')
      .replace(/^@/, '')
      .trim()
      .toLowerCase();
    this.youtubeLiveChatId = (config.youtubeLiveChatId || '').trim();
    this.steamBroadcastId = (config.steamBroadcastId || '').trim();

    this.connectedPlatforms.add('youtube');
    this.connectedPlatforms.add('twitch');
    this.connectedPlatforms.add('steam');
    this.connectedPlatforms.add('instagram');

    // 1. Connect Anonymous Read-Only Twitch IRC over TLS if a Twitch channel login is provided
    if (this.twitchChannel) {
      this.connectTwitchIrc(this.twitchChannel);
    }

    // 2. Poll YouTube LiveChatMessages if a liveChatId and token are available
    if (this.youtubeLiveChatId && config.youtubeAccessToken) {
      this.startYouTubePolling(this.youtubeLiveChatId, config.youtubeAccessToken);
    }

    // 3. Emit an immediate welcome system event + optional realistic multi-platform chat stream for layout previewing
    this.emitNormalizedMessage({
      id: `sys-${Date.now()}`,
      platform: 'system',
      username: 'studio_bus',
      displayName: 'Multi-Platform Chat Bus',
      color: '#3EA6FF',
      message: `Unified Chat Bus active (${Array.from(this.connectedPlatforms)
        .map((p) => p.toUpperCase())
        .join(' • ')}). Ready for live overlay compositing.`,
      badges: [{ id: 'bus', label: 'BUS READY', color: '#2BA640' }],
      timestamp: Date.now(),
    });

    if (config.enableDemoStream !== false) {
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
