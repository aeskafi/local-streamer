import React, { useState } from 'react';
import {
  CheckCircle2,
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

interface IntegrationsViewProps {
  accounts: Record<OAuthProvider, ConnectedAccount>;
  oauthCredentials: OAuthClientCredentials;
  destinations: StreamDestination[];
  onStartOAuth: (provider: OAuthProvider) => Promise<{
    ok: boolean;
    authUrl?: string;
    error?: string;
  }>;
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
  onDisconnectOAuth,
  onRefreshOAuth,
  onUpdateCredentials,
  onUpdateDestination,
  onAddCustomDestination,
  onRemoveDestination,
}) => {
  const [connectingProvider, setConnectingProvider] = useState<OAuthProvider | null>(null);
  const [refreshingProvider, setRefreshingProvider] = useState<OAuthProvider | null>(null);
  const [lastAuthUrl, setLastAuthUrl] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [showSecrets, setShowSecrets] = useState(false);

  const handleConnect = async (provider: OAuthProvider) => {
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

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4 font-mono">
      {/* Header Banner */}
      <div className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-400" />
            <h1 className="text-sm font-bold uppercase tracking-wider text-slate-100">
              Integrations & OAuth 2.0 Account Hub
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Connect YouTube Live and Twitch via the local loopback listener (
            <code>127.0.0.1:{oauthCredentials.loopbackPort || 8989}</code>) or configure direct
            RTMP/RTMPS ingest keys. Tokens are encrypted with Electron <code>safeStorage</code>.
          </p>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-300">
          <ShieldCheck className="w-4 h-4" />
          <span>OS Keychain Token Encryption Active</span>
        </div>
      </div>

      {lastAuthUrl && (
        <div className="bg-cyan-950/30 border border-cyan-500/40 rounded-lg px-4 py-2.5 flex items-center justify-between text-xs text-cyan-200">
          <span>
            Loopback OAuth listener active. If your browser did not open automatically, click to
            complete authorization:
          </span>
          <a
            href={lastAuthUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 px-3 py-1 rounded bg-cyan-500 text-slate-950 font-bold uppercase hover:bg-cyan-400"
          >
            <span>Open OAuth Consent</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {/* OAuth 2.0 Platform Cards: YouTube & Twitch */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* YouTube OAuth Card */}
        <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400">
                  <Youtube className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xs font-bold uppercase text-slate-100">
                    YouTube Live Data API v3
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    OAuth 2.0 Loopback • Auto-Broadcast & Stream Key Binding
                  </span>
                </div>
              </div>

              <span
                className={`px-2.5 py-0.5 rounded border text-[10px] font-bold uppercase ${
                  ytAcc?.connected
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                {ytAcc?.connected ? 'CONNECTED' : 'DISCONNECTED'}
              </span>
            </div>

            {ytAcc?.connected ? (
              <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-rose-500/20 border border-rose-500/50 flex items-center justify-center text-rose-300 font-bold text-sm">
                      {ytAcc.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-100">{ytAcc.displayName}</div>
                      <div className="text-[11px] text-slate-400">{ytAcc.handle}</div>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-semibold">
                      <Users className="w-3 h-3" />
                      {ytAcc.subscriberOrFollowerCount}
                    </span>
                    <span className="block text-[10px] text-slate-500 mt-1">
                      Vault: {ytAcc.encryptionBackend}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800/80">
                  {ytAcc.scopes.map((s) => (
                    <span
                      key={s}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800/80 text-xs text-slate-400 leading-relaxed">
                Connect your YouTube account to automatically create/update live broadcasts, push
                16:9 thumbnails, toggle Auto-Start/Auto-Stop, and fetch your primary RTMP stream key.
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
            {ytAcc?.connected ? (
              <>
                <button
                  type="button"
                  onClick={() => handleRefresh('youtube')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      refreshingProvider === 'youtube' ? 'animate-spin' : ''
                    }`}
                  />
                  <span>Refresh Token</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDisconnectOAuth('youtube')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 text-xs cursor-pointer"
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
                className="w-full py-2 px-4 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>
                  {connectingProvider === 'youtube'
                    ? 'Starting Loopback Listener...'
                    : 'Connect YouTube Account (OAuth 2.0)'}
                </span>
              </button>
            )}
          </div>
        </section>

        {/* Twitch OAuth Card */}
        <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-purple-500/15 border border-purple-500/40 flex items-center justify-center text-purple-400">
                  <Tv className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xs font-bold uppercase text-slate-100">
                    Twitch Helix Broadcast API
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    OAuth 2.0 Loopback • Category Search, Stream Tags & Ingest Key
                  </span>
                </div>
              </div>

              <span
                className={`px-2.5 py-0.5 rounded border text-[10px] font-bold uppercase ${
                  twAcc?.connected
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                {twAcc?.connected ? 'CONNECTED' : 'DISCONNECTED'}
              </span>
            </div>

            {twAcc?.connected ? (
              <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-purple-500/20 border border-purple-500/50 flex items-center justify-center text-purple-300 font-bold text-sm">
                      {twAcc.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-100">{twAcc.displayName}</div>
                      <div className="text-[11px] text-slate-400">{twAcc.handle}</div>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[10px] font-semibold">
                      <Radio className="w-3 h-3" />
                      {twAcc.subscriberOrFollowerCount}
                    </span>
                    <span className="block text-[10px] text-slate-500 mt-1">
                      Vault: {twAcc.encryptionBackend}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800/80">
                  {twAcc.scopes.map((s) => (
                    <span
                      key={s}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800/80 text-xs text-slate-400 leading-relaxed">
                Connect your Twitch account to synchronize stream titles, Game/Category IDs, custom
                tags, and automatically fetch your Twitch ingest stream key.
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
            {twAcc?.connected ? (
              <>
                <button
                  type="button"
                  onClick={() => handleRefresh('twitch')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      refreshingProvider === 'twitch' ? 'animate-spin' : ''
                    }`}
                  />
                  <span>Refresh Token</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDisconnectOAuth('twitch')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 text-xs cursor-pointer"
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
                className="w-full py-2 px-4 rounded bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>
                  {connectingProvider === 'twitch'
                    ? 'Starting Loopback Listener...'
                    : 'Connect Twitch Account (OAuth 2.0)'}
                </span>
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Direct RTMP / RTMPS Ingest Destinations & Stream Keys */}
      <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-cyan-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              RTMP / RTMPS Ingest Endpoints & Stream Keys (Offline-Ready)
            </h2>
          </div>

          <button
            type="button"
            onClick={onAddCustomDestination}
            className="flex items-center gap-1.5 px-3 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-300 text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Custom RTMP Target</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {destinations.map((dest) => {
            const revealed = Boolean(revealedKeys[dest.id]);
            return (
              <div
                key={dest.id}
                className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={dest.enabled}
                      onChange={(e) =>
                        onUpdateDestination(dest.id, { enabled: e.target.checked })
                      }
                      className="accent-emerald-500 w-4 h-4"
                    />
                    <span className="text-xs font-bold text-slate-100">{dest.name}</span>
                    <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-900 text-slate-400">
                      {dest.platform}
                    </span>
                  </div>

                  {dest.platform === 'custom' && (
                    <button
                      type="button"
                      onClick={() => onRemoveDestination(dest.id)}
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div>
                  <label className="text-[10px] text-slate-500 uppercase block mb-1">
                    Ingest Server URL
                  </label>
                  <input
                    type="text"
                    value={dest.rtmpUrl}
                    onChange={(e) => onUpdateDestination(dest.id, { rtmpUrl: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 text-xs text-slate-200"
                  />
                </div>

                <div>
                  <label className="text-[10px] text-slate-500 uppercase block mb-1">
                    Stream Key
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type={revealed ? 'text' : 'password'}
                      value={dest.streamKey}
                      onChange={(e) =>
                        onUpdateDestination(dest.id, { streamKey: e.target.value })
                      }
                      placeholder="Paste RTMP stream key..."
                      className="flex-1 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 text-xs text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => toggleRevealKey(dest.id)}
                      className="p-1.5 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      {revealed ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Developer OAuth 2.0 Client Credentials Configuration */}
      <section className="bg-[#0d1119] border border-slate-800/90 rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Developer OAuth 2.0 API Client Credentials (Optional)
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowSecrets((v) => !v)}
            className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            {showSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showSecrets ? 'Hide Secrets' : 'Show Secrets'}</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-400">
          Provide your Google Cloud Console or Twitch Developer Portal OAuth 2.0 credentials to perform
          live remote API exchanges. When left blank, LocalStreamer uses its built-in{' '}
          <strong className="text-emerald-300">Zero-Config Local Loopback Handshake</strong> on{' '}
          <code>http://127.0.0.1:{oauthCredentials.loopbackPort || 8989}/oauth/callback</code>.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="text-[10px] text-slate-400 uppercase block mb-1">
              YouTube OAuth Client ID
            </label>
            <input
              type="text"
              value={oauthCredentials.youtubeClientId}
              onChange={(e) => onUpdateCredentials({ youtubeClientId: e.target.value })}
              placeholder="xxxx.apps.googleusercontent.com"
              className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </div>

          <div>
            <label className="text-[10px] text-slate-400 uppercase block mb-1">
              YouTube OAuth Client Secret
            </label>
            <input
              type={showSecrets ? 'text' : 'password'}
              value={oauthCredentials.youtubeClientSecret}
              onChange={(e) => onUpdateCredentials({ youtubeClientSecret: e.target.value })}
              placeholder="GOCSPX-..."
              className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </div>

          <div>
            <label className="text-[10px] text-slate-400 uppercase block mb-1">
              Twitch Helix Client ID
            </label>
            <input
              type="text"
              value={oauthCredentials.twitchClientId}
              onChange={(e) => onUpdateCredentials({ twitchClientId: e.target.value })}
              placeholder="Twitch Application Client ID"
              className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </div>

          <div>
            <label className="text-[10px] text-slate-400 uppercase block mb-1">
              Twitch Helix Client Secret
            </label>
            <input
              type={showSecrets ? 'text' : 'password'}
              value={oauthCredentials.twitchClientSecret}
              onChange={(e) => onUpdateCredentials({ twitchClientSecret: e.target.value })}
              placeholder="Twitch Application Secret"
              className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-200"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-2">
            <span>Loopback Redirect URI:</span>
            <code className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-emerald-300">
              http://127.0.0.1:{oauthCredentials.loopbackPort || 8989}/oauth/callback
            </code>
          </div>
          <div className="flex items-center gap-1.5 text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Auto-saved to local state store</span>
          </div>
        </div>
      </section>
    </div>
  );
};
