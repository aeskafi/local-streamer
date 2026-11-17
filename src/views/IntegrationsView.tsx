import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Lock,
  Plus,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  Tv,
  Unlink,
  Users,
  Youtube,
} from 'lucide-react';
import {
  ConnectedAccount,
  OAuthClientCredentials,
  OAuthProvider,
  StreamDestination,
} from '../types/ipc';
import { useI18n } from '../i18n';

interface IntegrationsViewProps {
  accounts: Record<OAuthProvider, ConnectedAccount>;
  oauthCredentials: OAuthClientCredentials;
  destinations: StreamDestination[];
  onStartOAuth: (provider: OAuthProvider) => Promise<{
    ok: boolean;
    authUrl?: string;
    error?: string;
  }>;
  onOpenConnectWizard?: (provider: OAuthProvider) => void;
  onDisconnectOAuth: (provider: OAuthProvider) => Promise<void>;
  onRefreshOAuth: (provider: OAuthProvider) => Promise<any>;
  onUpdateCredentials: (patch: Partial<OAuthClientCredentials>) => void;
  onUpdateDestination: (id: string, patch: Partial<StreamDestination>) => void;
  onAddCustomDestination: () => void;
  onRemoveDestination: (id: string) => void;
}

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  accounts,
  oauthCredentials,
  destinations,
  onStartOAuth,
  onOpenConnectWizard,
  onDisconnectOAuth,
  onRefreshOAuth,
  onUpdateCredentials,
  onUpdateDestination,
  onAddCustomDestination,
  onRemoveDestination,
}) => {
  const { t } = useI18n();
  const [connectingProvider, setConnectingProvider] = useState<OAuthProvider | null>(null);
  const [refreshingProvider, setRefreshingProvider] = useState<OAuthProvider | null>(null);
  const [lastAuthUrl, setLastAuthUrl] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [showSecrets, setShowSecrets] = useState(false);
  const [devDrawerOpen, setDevDrawerOpen] = useState(false);

  const handleConnect = async (provider: OAuthProvider) => {
    if (onOpenConnectWizard) {
      onOpenConnectWizard(provider);
      return;
    }
    setConnectingProvider(provider);
    setLastAuthUrl(null);
    try {
      const res = await onStartOAuth(provider);
      if (res?.authUrl) {
        setLastAuthUrl(res.authUrl);
      }
    } finally {
      setTimeout(() => setConnectingProvider(null), 1000);
    }
  };

  const handleRefresh = async (provider: OAuthProvider) => {
    setRefreshingProvider(provider);
    try {
      await onRefreshOAuth(provider);
    } finally {
      setRefreshingProvider(null);
    }
  };

  const toggleRevealKey = (id: string) => {
    setRevealedKeys((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const ytAcc = accounts.youtube;
  const twAcc = accounts.twitch;
  const loopbackPort = oauthCredentials.loopbackPort || 8989;

  return (
    <div className="h-full overflow-y-auto px-[32px] py-[24px] space-y-6 yt-canvas font-sans">
      {/* Header Banner */}
      <div className="border-b border-[var(--yt-border)] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-[#0066ff]" />
            <h1 className="yt-title-page">{t('integrations.title')}</h1>
          </div>
          <p className="yt-text-secondary mt-1">
            Authenticate YouTube Live and Twitch via the embedded loopback server (
            <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] text-[var(--yt-text-primary)]">
              127.0.0.1:{loopbackPort}
            </code>
            ) or configure direct RTMP/RTMPS ingest keys. Refresh tokens are encrypted at rest via{' '}
            <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--yt-bg-surface)] border border-[var(--yt-border)] text-[#2BA640]">
              safeStorage
            </code>
            .
          </p>
        </div>

        <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-zinc-950/90 border border-zinc-800 text-[13px] text-zinc-200">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>{t('integrations.vaultActive')}</span>
        </div>
      </div>

      {lastAuthUrl && (
        <div className="bg-zinc-900/90 border border-sky-500/40 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-zinc-200">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
            <span>
              Loopback OAuth listener ready on{' '}
              <code className="font-mono text-xs text-sky-300">127.0.0.1:{loopbackPort}</code>. If
              your browser did not open automatically, click to authorize:
            </span>
          </div>
          <a
            href={lastAuthUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-600/80 text-zinc-100 font-medium text-xs transition-colors"
          >
            <span>Open OAuth Consent</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {/* OAuth 2.0 Platform Cards: YouTube & Twitch */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* YouTube OAuth Card */}
        <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center text-rose-400">
                  <Youtube className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-zinc-100">
                    YouTube Live Data API v3
                  </h2>
                  <span className="text-[13px] text-zinc-400">
                    Live Broadcasts • Stream Key Binding • Custom Thumbnails
                  </span>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${
                  ytAcc?.connected
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    ytAcc?.connected ? 'bg-emerald-500' : 'bg-zinc-600'
                  }`}
                />
                <span>{ytAcc?.connected ? 'Connected' : 'Not Connected'}</span>
              </span>
            </div>

            {ytAcc?.connected ? (
              <div className="p-4 rounded-lg bg-zinc-950/90 border border-zinc-800/90 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {ytAcc.avatarUrl ? (
                      <img
                        src={ytAcc.avatarUrl}
                        alt={ytAcc.displayName}
                        className="w-10 h-10 rounded-full border border-zinc-700 object-cover"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-200 font-semibold text-sm">
                        {ytAcc.displayName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <div className="text-sm font-semibold text-zinc-100">{ytAcc.displayName}</div>
                      <div className="text-[13px] text-zinc-400 font-mono">{ytAcc.handle}</div>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 text-xs font-medium">
                      <Users className="w-3.5 h-3.5 text-rose-400" />
                      {ytAcc.subscriberOrFollowerCount}
                    </span>
                    <span className="block text-xs text-zinc-400 mt-1 font-mono">
                      Vault: {ytAcc.encryptionBackend}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-zinc-800/80">
                  {ytAcc.scopes.map((s) => (
                    <span
                      key={s}
                      className="font-mono text-xs px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800/80 text-zinc-300"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-zinc-950/60 border border-zinc-800/80 text-[13px] text-zinc-300 leading-relaxed">
                Connect your YouTube channel to automatically create or bind live broadcasts, upload
                16:9 thumbnails via <code className="font-mono text-xs text-zinc-200">thumbnails.set</code>,
                and retrieve your primary RTMP stream key.
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-800/80">
            {ytAcc?.connected ? (
              <>
                {onOpenConnectWizard && (
                  <button
                    type="button"
                    onClick={() => onOpenConnectWizard('youtube')}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Switch Channel</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRefresh('youtube')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 text-[13px] font-medium transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-zinc-400 ${
                      refreshingProvider === 'youtube' ? 'animate-spin text-emerald-400' : ''
                    }`}
                  />
                  <span>Refresh Token</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDisconnectOAuth('youtube')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-rose-950/40 border border-zinc-700/80 hover:border-rose-500/40 text-zinc-300 hover:text-rose-300 text-[13px] font-medium transition-colors cursor-pointer"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={connectingProvider === 'youtube'}
                onClick={() => handleConnect('youtube')}
                className="w-full py-2.5 px-4 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 hover:border-zinc-600 text-zinc-100 font-medium text-[13px] flex items-center justify-between transition-all cursor-pointer group"
              >
                <span className="flex items-center gap-2.5">
                  <Youtube className="w-4 h-4 text-rose-400 group-hover:scale-105 transition-transform" />
                  <span>
                    {connectingProvider === 'youtube'
                      ? 'Connecting to Google Loopback...'
                      : 'Connect YouTube Channel (OAuth 2.0)'}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 text-xs text-zinc-400 group-hover:text-zinc-200">
                  <span className="w-2 h-2 rounded-full bg-zinc-600 group-hover:bg-emerald-400 transition-colors" />
                  <Link2 className="w-3.5 h-3.5" />
                </span>
              </button>
            )}
          </div>
        </section>

        {/* Twitch OAuth Card */}
        <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center text-purple-400">
                  <Tv className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Twitch Helix Broadcast API
                  </h2>
                  <span className="text-[13px] text-zinc-400">
                    Channel Metadata • Game Categories • Stream Key Discovery
                  </span>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${
                  twAcc?.connected
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    twAcc?.connected ? 'bg-emerald-500' : 'bg-zinc-600'
                  }`}
                />
                <span>{twAcc?.connected ? 'Connected' : 'Not Connected'}</span>
              </span>
            </div>

            {twAcc?.connected ? (
              <div className="p-4 rounded-lg bg-zinc-950/90 border border-zinc-800/90 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {twAcc.avatarUrl ? (
                      <img
                        src={twAcc.avatarUrl}
                        alt={twAcc.displayName}
                        className="w-10 h-10 rounded-full border border-zinc-700 object-cover"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-200 font-semibold text-sm">
                        {twAcc.displayName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <div className="text-sm font-semibold text-zinc-100">{twAcc.displayName}</div>
                      <div className="text-[13px] text-zinc-400 font-mono">{twAcc.handle}</div>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 text-xs font-medium">
                      <Radio className="w-3.5 h-3.5 text-purple-400" />
                      {twAcc.subscriberOrFollowerCount}
                    </span>
                    <span className="block text-xs text-zinc-400 mt-1 font-mono">
                      Vault: {twAcc.encryptionBackend}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-zinc-800/80">
                  {twAcc.scopes.map((s) => (
                    <span
                      key={s}
                      className="font-mono text-xs px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800/80 text-zinc-300"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-zinc-950/60 border border-zinc-800/80 text-[13px] text-zinc-300 leading-relaxed">
                Connect your Twitch account to synchronize live stream titles, Game/Category IDs,
                custom tags via <code className="font-mono text-xs text-zinc-200">PATCH /helix/channels</code>,
                and auto-fill your ingest stream key.
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-800/80">
            {twAcc?.connected ? (
              <>
                {onOpenConnectWizard && (
                  <button
                    type="button"
                    onClick={() => onOpenConnectWizard('twitch')}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/40 text-purple-300 text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Switch Channel</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRefresh('twitch')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 text-[13px] font-medium transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-zinc-400 ${
                      refreshingProvider === 'twitch' ? 'animate-spin text-emerald-400' : ''
                    }`}
                  />
                  <span>Refresh Token</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDisconnectOAuth('twitch')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-rose-950/40 border border-zinc-700/80 hover:border-rose-500/40 text-zinc-300 hover:text-rose-300 text-[13px] font-medium transition-colors cursor-pointer"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={connectingProvider === 'twitch'}
                onClick={() => handleConnect('twitch')}
                className="w-full py-2.5 px-4 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 hover:border-zinc-600 text-zinc-100 font-medium text-[13px] flex items-center justify-between transition-all cursor-pointer group"
              >
                <span className="flex items-center gap-2.5">
                  <Tv className="w-4 h-4 text-purple-400 group-hover:scale-105 transition-transform" />
                  <span>
                    {connectingProvider === 'twitch'
                      ? 'Connecting to Twitch Loopback...'
                      : 'Connect Twitch Channel (OAuth 2.0)'}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 text-xs text-zinc-400 group-hover:text-zinc-200">
                  <span className="w-2 h-2 rounded-full bg-zinc-600 group-hover:bg-emerald-400 transition-colors" />
                  <Link2 className="w-3.5 h-3.5" />
                </span>
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Direct RTMP / RTMPS Ingest Destinations & Stream Keys */}
      <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                RTMP / RTMPS Ingest Endpoints & Stream Keys
              </h2>
            </div>
            <p className="text-[13px] text-zinc-400 mt-0.5">
              Configure manual stream keys or verify auto-discovered keys bound to the FFmpeg tee muxer.
            </p>
          </div>

          <button
            type="button"
            onClick={onAddCustomDestination}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 text-[13px] font-medium transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 text-emerald-400" />
            <span>Add Custom RTMP Target</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {destinations.map((dest) => {
            const revealed = Boolean(revealedKeys[dest.id]);
            return (
              <div
                key={dest.id}
                className="p-4 rounded-lg bg-zinc-950/90 border border-zinc-800/90 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={dest.enabled}
                      onChange={(e) =>
                        onUpdateDestination(dest.id, { enabled: e.target.checked })
                      }
                      className="accent-emerald-500 w-4 h-4 cursor-pointer"
                    />
                    <span className="text-sm font-semibold text-zinc-100">{dest.name}</span>
                    <span className="font-mono text-xs uppercase px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                      {dest.platform}
                    </span>
                  </div>

                  {dest.platform === 'custom' && (
                    <button
                      type="button"
                      onClick={() => onRemoveDestination(dest.id)}
                      className="text-zinc-400 hover:text-rose-400 p-1 rounded transition-colors cursor-pointer"
                      title="Remove custom target"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div>
                  <label className="text-xs font-medium text-zinc-300 block mb-1">
                    Ingest Server URL
                  </label>
                  <input
                    type="text"
                    value={dest.rtmpUrl}
                    onChange={(e) => onUpdateDestination(dest.id, { rtmpUrl: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-zinc-300 block mb-1">
                    Stream Key
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type={revealed ? 'text' : 'password'}
                      value={dest.streamKey}
                      onChange={(e) =>
                        onUpdateDestination(dest.id, { streamKey: e.target.value })
                      }
                      placeholder="Paste RTMP stream key..."
                      className="flex-1 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => toggleRevealKey(dest.id)}
                      className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-zinc-100 transition-colors cursor-pointer"
                      title={revealed ? 'Mask stream key' : 'Reveal stream key'}
                    >
                      {revealed ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Collapsible Drawer: Advanced Developer OAuth 2.0 Client Credentials */}
      <section className="bg-zinc-900/60 border border-zinc-800/90 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setDevDrawerOpen((v) => !v)}
          className="w-full p-5 flex items-center justify-between text-left hover:bg-zinc-900/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center text-amber-400">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Advanced Developer OAuth 2.0 Overrides (Optional)
              </h2>
              <p className="text-[13px] text-zinc-400">
                Supply custom Google Cloud or Twitch Developer Client IDs, or use the built-in Zero-Config Loopback Handshake.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
            <span>{devDrawerOpen ? 'Collapse' : 'Configure'}</span>
            {devDrawerOpen ? (
              <ChevronDown className="w-4 h-4 text-zinc-400" />
            ) : (
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            )}
          </div>
        </button>

        {devDrawerOpen && (
          <div className="px-5 pb-5 pt-2 border-t border-zinc-800/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] text-zinc-300 leading-relaxed max-w-3xl">
                When left blank, LocalStreamer uses its built-in{' '}
                <strong className="text-emerald-300 font-medium">
                  Zero-Config Local Loopback Handshake
                </strong>{' '}
                on{' '}
                <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-200">
                  http://127.0.0.1:{loopbackPort}/oauth2callback
                </code>
                .
              </p>

              <button
                type="button"
                onClick={() => setShowSecrets((v) => !v)}
                className="text-[13px] text-zinc-300 hover:text-zinc-100 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 cursor-pointer"
              >
                {showSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showSecrets ? 'Hide Secrets' : 'Show Secrets'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                  YouTube OAuth Client ID
                </label>
                <input
                  type="text"
                  value={oauthCredentials.youtubeClientId}
                  onChange={(e) => onUpdateCredentials({ youtubeClientId: e.target.value })}
                  placeholder="xxxx.apps.googleusercontent.com"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                  YouTube OAuth Client Secret
                </label>
                <input
                  type={showSecrets ? 'text' : 'password'}
                  value={oauthCredentials.youtubeClientSecret}
                  onChange={(e) => onUpdateCredentials({ youtubeClientSecret: e.target.value })}
                  placeholder="GOCSPX-..."
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                  Twitch Helix Client ID
                </label>
                <input
                  type="text"
                  value={oauthCredentials.twitchClientId}
                  onChange={(e) => onUpdateCredentials({ twitchClientId: e.target.value })}
                  placeholder="Twitch Application Client ID"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1.5">
                  Twitch Helix Client Secret
                </label>
                <input
                  type={showSecrets ? 'text' : 'password'}
                  value={oauthCredentials.twitchClientSecret}
                  onChange={(e) => onUpdateCredentials({ twitchClientSecret: e.target.value })}
                  placeholder="Twitch Application Secret"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[13px] text-zinc-300">
              <div className="flex flex-wrap items-center gap-2">
                <span>Loopback Redirect URIs:</span>
                <code className="font-mono text-xs px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-emerald-300">
                  http://127.0.0.1:{loopbackPort}/oauth2callback
                </code>
                <code className="font-mono text-xs px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-purple-300">
                  http://127.0.0.1:{loopbackPort}/twitch/callback
                </code>
              </div>
              <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Auto-saved to local state store</span>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
