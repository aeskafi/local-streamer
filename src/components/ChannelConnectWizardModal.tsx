import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileJson,
  KeyRound,
  Link2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Tv,
  Upload,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import {
  ConnectedAccount,
  OAuthClientCredentials,
  OAuthProvider,
} from '../types/ipc';

interface ChannelConnectWizardModalProps {
  isOpen: boolean;
  initialProvider?: OAuthProvider;
  accounts: Record<OAuthProvider, ConnectedAccount>;
  oauthCredentials: OAuthClientCredentials;
  onClose: () => void;
  onConnectWithToken: (payload: {
    provider: OAuthProvider;
    accessToken: string;
    refreshToken?: string;
    clientId?: string;
  }) => Promise<{
    ok: boolean;
    account?: ConnectedAccount;
    quotaWarning?: string;
    error?: string;
  }>;
  onStartBrowserOAuth: (provider: OAuthProvider) => Promise<{
    ok: boolean;
    authUrl?: string;
    error?: string;
  }>;
  onUpdateCredentials: (patch: Partial<OAuthClientCredentials>) => void;
}

type WizardMethodTab = 'instant-token' | 'json-wizard' | 'browser-oauth';

const GOOGLE_OAUTH_PLAYGROUND_PREFILLED_URL =
  'https://developers.google.com/oauthplayground/#step1&apisSelect=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fyoutube%2Chttps%3A%2F%2Fwww.googleapis.com%2Fauth%2Fyoutube.force-ssl%2Chttps%3A%2F%2Fwww.googleapis.com%2Fauth%2Fyoutube.upload&url=https%3A%2F%2Fwww.googleapis.com%2Fyoutube%2Fv3%2Fchannels%3Fpart%3Dsnippet%2Cstatistics%26mine%3Dtrue&content_type=application%2Fjson&http_method=GET';

function parseClientSecretJsonText(
  rawText: string
): { clientId: string; clientSecret: string } | null {
  try {
    const parsed = JSON.parse(rawText);
    const block = parsed?.installed || parsed?.web || parsed;
    const clientId = String(block?.client_id || block?.youtubeClientId || '').trim();
    const clientSecret = String(block?.client_secret || block?.youtubeClientSecret || '').trim();
    if (clientId && clientSecret) {
      return { clientId, clientSecret };
    }
  } catch {
    // Ignore invalid JSON
  }
  return null;
}

export const ChannelConnectWizardModal: React.FC<ChannelConnectWizardModalProps> = ({
  isOpen,
  initialProvider = 'youtube',
  accounts,
  oauthCredentials,
  onClose,
  onConnectWithToken,
  onStartBrowserOAuth,
  onUpdateCredentials,
}) => {
  const [provider, setProvider] = useState<OAuthProvider>(initialProvider);
  const [methodTab, setMethodTab] = useState<WizardMethodTab>('instant-token');

  // Instant Token state
  const [accessTokenInput, setAccessTokenInput] = useState('');
  const [refreshTokenInput, setRefreshTokenInput] = useState('');
  const [isVerifyingToken, setIsVerifyingToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenQuotaWarning, setTokenQuotaWarning] = useState<string | null>(null);
  const [tokenSuccessAccount, setTokenSuccessAccount] = useState<ConnectedAccount | null>(null);

  // JSON Dropzone state
  const [isDragOverJson, setIsDragOverJson] = useState(false);
  const [jsonStatusMessage, setJsonStatusMessage] = useState<string | null>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);

  // Browser Loopback state
  const [isLaunchingBrowser, setIsLaunchingBrowser] = useState(false);
  const [lastAuthUrl, setLastAuthUrl] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setProvider(initialProvider);
      setTokenError(null);
      setTokenSuccessAccount(null);
    }
  }, [isOpen, initialProvider]);

  if (!isOpen) return null;

  const isYt = provider === 'youtube';
  const currentAccount = accounts[provider];
  const hasConfiguredClientId = isYt
    ? Boolean(oauthCredentials.youtubeClientId.trim() && oauthCredentials.youtubeClientSecret.trim())
    : Boolean(oauthCredentials.twitchClientId.trim() && oauthCredentials.twitchClientSecret.trim());

  const handleVerifyAndConnectToken = async () => {
    setTokenError(null);
    setTokenQuotaWarning(null);
    setTokenSuccessAccount(null);
    setIsVerifyingToken(true);
    try {
      const res = await onConnectWithToken({
        provider,
        accessToken: accessTokenInput,
        refreshToken: refreshTokenInput || undefined,
      });
      if (res.ok && res.account) {
        setTokenSuccessAccount(res.account);
        if (res.quotaWarning) {
          setTokenQuotaWarning(res.quotaWarning);
        }
        setAccessTokenInput('');
        setRefreshTokenInput('');
      } else {
        setTokenError(
          res.error || 'Could not verify token. Please check scopes and try again.'
        );
      }
    } finally {
      setIsVerifyingToken(false);
    }
  };

  const handleJsonFileLoaded = (file: File) => {
    setJsonError(null);
    setJsonStatusMessage(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseClientSecretJsonText(text);
      if (!parsed) {
        setJsonError(
          'Invalid JSON file. Please drop the official client_secret_*.json downloaded from Google Cloud Console.'
        );
        return;
      }
      onUpdateCredentials({
        youtubeClientId: parsed.clientId,
        youtubeClientSecret: parsed.clientSecret,
      });
      setJsonStatusMessage(
        `Loaded Google Client ID (${parsed.clientId.slice(0, 22)}...) from ${file.name}`
      );
    };
    reader.readAsText(file);
  };

  const handleLaunchBrowserHandshake = async () => {
    setIsLaunchingBrowser(true);
    setLastAuthUrl(null);
    try {
      const res = await onStartBrowserOAuth(provider);
      if (res?.authUrl) {
        setLastAuthUrl(res.authUrl);
      }
    } finally {
      setTimeout(() => setIsLaunchingBrowser(false), 900);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 font-sans"
      >
        <motion.div
          initial={{ scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.96, opacity: 0 }}
          className="w-full max-w-3xl rounded-2xl bg-[#0d1119] border border-zinc-700/90 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Modal Header + Platform Switcher */}
          <div className="px-6 py-4 bg-[#090c12] border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                  isYt
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                    : 'bg-purple-500/15 border-purple-500/40 text-purple-400'
                }`}
              >
                {isYt ? <Youtube className="w-5 h-5" /> : <Tv className="w-5 h-5" />}
              </div>
              <div>
                <h2 className="text-base font-bold text-zinc-100">
                  Connect Live Channel — Beginner to Pro Guided Handshake
                </h2>
                <p className="text-xs text-zinc-400">
                  Switch or link any YouTube or Twitch channel at runtime for live metadata &amp;
                  16:9 thumbnail sync
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Platform Selector */}
              <div className="flex rounded-lg bg-zinc-950 border border-zinc-800 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setProvider('youtube');
                    setTokenError(null);
                    setTokenSuccessAccount(null);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition ${
                    isYt
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Youtube className="w-3.5 h-3.5" />
                  <span>YouTube</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProvider('twitch');
                    setTokenError(null);
                    setTokenSuccessAccount(null);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition ${
                    !isYt
                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>Twitch</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 3-Path Method Selector Bar */}
          <div className="px-6 pt-3 bg-[#0b0e15] border-b border-zinc-800 grid grid-cols-1 sm:grid-cols-3 gap-2 pb-3">
            <button
              type="button"
              onClick={() => setMethodTab('instant-token')}
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                methodTab === 'instant-token'
                  ? 'bg-emerald-500/12 border-emerald-500/50 text-zinc-100'
                  : 'bg-zinc-950/70 border-zinc-800/90 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  <span>1. Instant Connect (30s)</span>
                </span>
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                  EASIEST
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                No Google Cloud project needed. Authorize via OAuth Playground &amp; paste token.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMethodTab('json-wizard')}
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                methodTab === 'json-wizard'
                  ? 'bg-sky-500/12 border-sky-500/50 text-zinc-100'
                  : 'bg-zinc-950/70 border-zinc-800/90 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                  <FileJson className="w-3.5 h-3.5" />
                  <span>2. Drop client_secret.json</span>
                </span>
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                  PRO / PERMANENT
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                Guided 3-click Cloud setup + drag-and-drop JSON for auto-refreshing tokens.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMethodTab('browser-oauth')}
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                methodTab === 'browser-oauth'
                  ? 'bg-purple-500/12 border-purple-500/50 text-zinc-100'
                  : 'bg-zinc-950/70 border-zinc-800/90 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>3. 1-Click Browser Sign-In</span>
                </span>
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  LOOPBACK
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                Direct loopback handshake on 127.0.0.1:{oauthCredentials.loopbackPort || 8989} with
                account picker.
              </p>
            </button>
          </div>

          {/* Modal Body */}
          <div className="p-6 overflow-y-auto space-y-5 flex-1">
            {/* Currently Connected Banner if any */}
            {currentAccount?.connected && (
              <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {currentAccount.avatarUrl ? (
                    <img
                      src={currentAccount.avatarUrl}
                      alt={currentAccount.displayName}
                      className="w-9 h-9 rounded-full border border-emerald-500/50 object-cover"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-emerald-900/60 border border-emerald-500/50 flex items-center justify-center text-xs font-bold text-emerald-200">
                      {currentAccount.displayName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-emerald-200">
                        Active Channel: {currentAccount.displayName}
                      </span>
                      <span className="text-[11px] font-mono text-emerald-300">
                        ({currentAccount.handle} • {currentAccount.subscriberOrFollowerCount})
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-300">
                      You can switch to any other {isYt ? 'YouTube' : 'Twitch'} channel below at
                      any time.
                    </p>
                  </div>
                </div>
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              </div>
            )}

            {/* ===============================================================
                METHOD 1: INSTANT 30-SECOND TOKEN CONNECT (ZERO CLOUD PROJECT)
                =============================================================== */}
            {methodTab === 'instant-token' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      <span>
                        {isYt
                          ? 'Connect Any YouTube Channel in 2 Clicks (No Google Cloud Setup)'
                          : 'Connect Any Twitch Channel via Direct OAuth Token'}
                      </span>
                    </h3>
                    <span className="text-xs font-mono text-emerald-400">
                      Real API Verification
                    </span>
                  </div>

                  {isYt ? (
                    <ol className="space-y-2 text-xs text-zinc-300 list-decimal list-inside leading-relaxed">
                      <li>
                        Click the button below to open{' '}
                        <strong className="text-zinc-100">Google OAuth 2.0 Playground</strong> with
                        all 3 required YouTube scopes (<code className="font-mono">youtube</code>,{' '}
                        <code className="font-mono">youtube.force-ssl</code>,{' '}
                        <code className="font-mono">youtube.upload</code>) already pre-selected.
                      </li>
                      <li>
                        Click <strong className="text-sky-300">&quot;Authorize APIs&quot;</strong>,
                        pick <strong className="text-zinc-100">any YouTube channel</strong> you want
                        to stream to, then click{' '}
                        <strong className="text-sky-300">
                          &quot;Exchange authorization code for tokens&quot;
                        </strong>
                        .
                      </li>
                      <li>
                        Copy the <strong className="text-emerald-300">Access token</strong> (starts
                        with <code className="font-mono">ya29...</code>) and paste it below.
                      </li>
                      <li>
                        <strong className="text-amber-300">Pro Tip (Avoid HTTP 403 Quota Exceeded):</strong>{' '}
                        OAuth Playground&apos;s default Client ID is shared by thousands of users and
                        often hits its 10,000-unit daily limit. For your own dedicated 10,000 units/day,
                        click the <strong className="text-zinc-100">⚙️ Gear icon</strong> (top-right of
                        OAuth Playground) &rarr; check{' '}
                        <strong className="text-zinc-100">&quot;Use your own OAuth credentials&quot;</strong>,
                        or use <strong className="text-sky-300">Tab 2 (Drop client_secret.json)</strong>.
                      </li>
                    </ol>
                  ) : (
                    <ol className="space-y-2 text-xs text-zinc-300 list-decimal list-inside leading-relaxed">
                      <li>
                        Generate a Twitch User Access Token with scopes{' '}
                        <code className="font-mono text-purple-300">channel:manage:broadcast</code>{' '}
                        and{' '}
                        <code className="font-mono text-purple-300">channel:read:stream_key</code>.
                      </li>
                      <li>
                        Paste the Access Token below — LocalStreamer will automatically validate it
                        with <code className="font-mono">id.twitch.tv/oauth2/validate</code>, fetch
                        your channel &amp; RTMP stream key, and link your account.
                      </li>
                    </ol>
                  )}

                  <div className="pt-1">
                    {isYt ? (
                      <a
                        href={GOOGLE_OAUTH_PLAYGROUND_PREFILLED_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs uppercase tracking-wide transition shadow-sm"
                      >
                        <span>1. Open Pre-Filled Google OAuth Playground</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href="https://twitchtokengenerator.com/quick/b9P8B7k1f2"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-purple-500 hover:bg-purple-400 text-zinc-950 font-bold text-xs uppercase tracking-wide transition shadow-sm"
                        >
                          <span>1. Open Twitch Token Generator</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href="https://dashboard.twitch.tv/settings/stream"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold text-xs transition"
                        >
                          <span>Twitch Creator Dashboard (Stream Key)</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                {/* Paste Access Token Box */}
                <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-zinc-200 block mb-1.5">
                      2. Paste {isYt ? 'Google / YouTube' : 'Twitch'} Access Token (
                      <code className="font-mono text-emerald-300">
                        {isYt ? 'ya29.a0...' : 'oauth:...'}
                      </code>
                      )
                    </label>
                    <input
                      type="text"
                      value={accessTokenInput}
                      onChange={(e) => setAccessTokenInput(e.target.value)}
                      placeholder={
                        isYt
                          ? 'ya29.a0AXeO80... (Paste Access token from Step 2 of OAuth Playground)'
                          : 'Paste Twitch OAuth Access Token...'
                      }
                      className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-900 border border-zinc-700 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-zinc-400 block mb-1">
                      Optional Refresh Token (for automatic renewal)
                    </label>
                    <input
                      type="text"
                      value={refreshTokenInput}
                      onChange={(e) => setRefreshTokenInput(e.target.value)}
                      placeholder={isYt ? '1//04... (Optional)' : 'Optional refresh token...'}
                      className="w-full px-3.5 py-2 rounded-lg bg-zinc-900/70 border border-zinc-800 font-mono text-xs text-zinc-200 focus:border-zinc-600 focus:outline-none"
                    />
                  </div>

                  {tokenError && (
                    <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/50 flex items-start gap-2 text-xs text-rose-200">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{tokenError}</span>
                    </div>
                  )}

                  {tokenSuccessAccount && (
                    <div className="space-y-2">
                      <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-500/50 flex items-center justify-between text-xs text-emerald-200">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>
                            Verified &amp; Connected:{' '}
                            <strong>{tokenSuccessAccount.displayName}</strong> (
                            {tokenSuccessAccount.handle} •{' '}
                            {tokenSuccessAccount.subscriberOrFollowerCount})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={onClose}
                          className="px-3 py-1 rounded bg-emerald-500 text-zinc-950 font-bold uppercase text-[11px] cursor-pointer"
                        >
                          Done
                        </button>
                      </div>

                      {tokenQuotaWarning && (
                        <div className="p-3 rounded-lg bg-amber-950/60 border border-amber-500/50 flex items-start gap-2.5 text-xs text-amber-200 leading-relaxed">
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          <div className="space-y-1.5">
                            <div>{tokenQuotaWarning}</div>
                            <button
                              type="button"
                              onClick={() => setMethodTab('json-wizard')}
                              className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-semibold text-[11px] cursor-pointer transition"
                            >
                              Switch to Tab 2: Set Up Dedicated 10,000 Quota/Day (client_secret.json) &rarr;
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!accessTokenInput.trim() || isVerifyingToken}
                    onClick={handleVerifyAndConnectToken}
                    className="w-full py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-bold text-xs uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    {isVerifyingToken ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying Channel &amp; Fetching Stream Key...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>Verify Token &amp; Connect Channel Now</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* ===============================================================
                METHOD 2: GUIDED 3-CLICK SETUP + DRAG & DROP client_secret.json
                =============================================================== */}
            {methodTab === 'json-wizard' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-3">
                  <h3 className="text-sm font-bold text-zinc-100">
                    Guided 3-Step Google Cloud OAuth Setup (Dedicated 10,000 Quota/Day)
                  </h3>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Follow these 3 direct links once, download your{' '}
                    <code className="font-mono text-sky-300">client_secret_*.json</code> file, and
                    drop it below. You never have to type Redirect URIs or copy-paste strings.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <a
                      href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                      target="_blank"
                      rel="noreferrer"
                      className="p-3 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-sky-500/50 transition block"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-sky-300 mb-1">
                        <span>Step 1: Enable API</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Click &quot;Enable&quot; on YouTube Data API v3 in Google Cloud.
                      </p>
                    </a>

                    <a
                      href="https://console.cloud.google.com/apis/credentials/consent"
                      target="_blank"
                      rel="noreferrer"
                      className="p-3 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-sky-500/50 transition block"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-sky-300 mb-1">
                        <span>Step 2: Add Test User</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Under &quot;Test users&quot;, add the Gmail of the channel(s) you want to
                        connect.
                      </p>
                    </a>

                    <a
                      href="https://console.cloud.google.com/apis/credentials"
                      target="_blank"
                      rel="noreferrer"
                      className="p-3 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-sky-500/50 transition block"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-sky-300 mb-1">
                        <span>Step 3: Download JSON</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Create Credentials → OAuth Client ID → <strong>Desktop app</strong> →
                        Download JSON.
                      </p>
                    </a>
                  </div>
                </div>

                {/* Drag & Drop client_secret.json Zone */}
                <input
                  ref={jsonFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleJsonFileLoaded(f);
                  }}
                  className="hidden"
                />

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOverJson(true);
                  }}
                  onDragLeave={() => setIsDragOverJson(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOverJson(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) handleJsonFileLoaded(f);
                  }}
                  onClick={() => jsonFileInputRef.current?.click()}
                  className={`p-6 rounded-xl border-2 border-dashed text-center cursor-pointer transition ${
                    isDragOverJson
                      ? 'border-sky-400 bg-sky-950/20'
                      : 'border-zinc-700 hover:border-sky-500/60 bg-zinc-950'
                  }`}
                >
                  <Upload className="w-7 h-7 mx-auto mb-2 text-sky-400" />
                  <div className="text-xs font-bold text-zinc-100">
                    Drag &amp; drop Google&apos;s <code className="font-mono text-sky-300">client_secret_*.json</code> here, or click to browse
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Automatically extracts <code className="font-mono">client_id</code> and{' '}
                    <code className="font-mono">client_secret</code> into your local vault.
                  </p>
                </div>

                {jsonError && (
                  <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/50 text-xs text-rose-200">
                    {jsonError}
                  </div>
                )}

                {jsonStatusMessage && (
                  <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-500/50 flex items-center justify-between gap-2 text-xs text-emerald-200">
                    <span>✓ {jsonStatusMessage}</span>
                    <button
                      type="button"
                      onClick={handleLaunchBrowserHandshake}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold uppercase text-[11px] cursor-pointer"
                    >
                      Launch Google Sign-In Now
                    </button>
                  </div>
                )}

                {/* Manual Client ID / Secret Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-zinc-950 border border-zinc-800">
                  <div>
                    <label className="text-xs font-medium text-zinc-300 block mb-1">
                      {isYt ? 'YouTube OAuth Client ID' : 'Twitch Helix Client ID'}
                    </label>
                    <input
                      type="text"
                      value={
                        isYt
                          ? oauthCredentials.youtubeClientId
                          : oauthCredentials.twitchClientId
                      }
                      onChange={(e) =>
                        onUpdateCredentials(
                          isYt
                            ? { youtubeClientId: e.target.value }
                            : { twitchClientId: e.target.value }
                        )
                      }
                      placeholder={
                        isYt ? 'xxxx.apps.googleusercontent.com' : 'Twitch Application Client ID'
                      }
                      className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-zinc-300 block mb-1">
                      {isYt ? 'YouTube OAuth Client Secret' : 'Twitch Helix Client Secret'}
                    </label>
                    <input
                      type="password"
                      value={
                        isYt
                          ? oauthCredentials.youtubeClientSecret
                          : oauthCredentials.twitchClientSecret
                      }
                      onChange={(e) =>
                        onUpdateCredentials(
                          isYt
                            ? { youtubeClientSecret: e.target.value }
                            : { twitchClientSecret: e.target.value }
                        )
                      }
                      placeholder={isYt ? 'GOCSPX-...' : 'Twitch Application Client Secret'}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 font-mono text-xs text-zinc-100"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ===============================================================
                METHOD 3: 1-CLICK BROWSER LOOPBACK HANDSHAKE (127.0.0.1:8989)
                =============================================================== */}
            {methodTab === 'browser-oauth' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-purple-400" />
                      <span>
                        1-Click Browser OAuth 2.0 Loopback Handshake (Account &amp; Channel Picker)
                      </span>
                    </h3>
                    <span className="font-mono text-xs text-zinc-400">
                      http://127.0.0.1:{oauthCredentials.loopbackPort || 8989}
                      {isYt ? '/oauth2callback' : '/twitch/callback'}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Opens your default system browser with{' '}
                    <code className="font-mono text-emerald-300">
                      {isYt ? 'prompt=select_account consent' : 'force_verify=true'}
                    </code>{' '}
                    so you can choose <strong>any Google/YouTube Brand Channel or Twitch account</strong>{' '}
                    at the moment you connect.
                  </p>

                  {!hasConfiguredClientId && (
                    <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <strong>Note:</strong> No custom {isYt ? 'Google' : 'Twitch'} Client ID is
                        configured yet. Clicking below will open the Local Loopback Simulator, or
                        you can use <strong>Tab 1 (Instant Connect)</strong> or{' '}
                        <strong>Tab 2 (Drop client_secret.json)</strong> for real Google/Twitch API
                        tokens.
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isLaunchingBrowser}
                    onClick={handleLaunchBrowserHandshake}
                    className="w-full py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <Link2 className="w-4 h-4" />
                    <span>
                      {isLaunchingBrowser
                        ? 'Starting Loopback Listener...'
                        : `Sign In & Pick ${isYt ? 'YouTube' : 'Twitch'} Channel in Browser`}
                    </span>
                  </button>

                  {lastAuthUrl && (
                    <div className="p-3 rounded-lg bg-zinc-950 border border-sky-500/40 flex items-center justify-between gap-2 text-xs">
                      <span className="text-zinc-300">
                        Loopback listener ready. If browser didn&apos;t open automatically:
                      </span>
                      <a
                        href={lastAuthUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-sky-300 font-semibold"
                      >
                        <span>Open Authorization Page</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <div className="px-6 py-3.5 bg-[#090c12] border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Tokens encrypted at rest via OS Keychain (safeStorage)</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium cursor-pointer"
            >
              Close
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
