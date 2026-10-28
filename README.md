# LocalStreamer Studio v2.0 — Multi-Target FFmpeg Broadcast Suite

<div align="center">

**A standalone, 100% local, cross-platform desktop broadcast studio for streaming pre-recorded video files directly to multiple live RTMP/RTMPS destinations (YouTube Live, Twitch, Kick, and Custom RTMP) simultaneously—with OAuth 2.0 metadata sync, live frame monitoring, stereo VU metering, and zero external cloud relays.**

[![Electron](https://img.shields.io/badge/Electron-34.x-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19.0-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.0-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![FFmpeg](https://img.shields.io/badge/FFmpeg-Multi--Stream_Tee-007808?logo=ffmpeg&logoColor=white)](https://ffmpeg.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](LICENSE)

</div>

---

## Overview

**LocalStreamer Studio v2.0** evolves local FFmpeg restreaming into a commercial-grade content creator suite. Designed around a modular 5-workspace studio deck, it lets creators queue local media files, manage universal and per-platform titles/tags/thumbnails via OAuth 2.0, monitor live output frames and stereo decibel levels in real time, trigger emergency BRB intermission slates without dropping RTMP connections, and audit historical session bandwidth—**100% locally on your machine**.

---

## Studio v2.0 Architecture & Workspaces

LocalStreamer is organized around a collapsible left navigation sidebar ([`StudioSidebar.tsx`](src/components/StudioSidebar.tsx)) with 5 dedicated workspaces:

1. **Studio Control (`studio`):**
   - **Playlist Queue & `ffprobe` Inspector:** Supports Single, Sequential, and 24/7 Infinite Loop modes with smart multi-track audio selection.
   - **Real-Time Telemetry & Live Preview Canvas:** Extracts low-overhead JPEG frames every 3 seconds (`-frames:v 1 -vf scale=320:-1`), renders dual-channel **Stereo Audio VU Meters (`L/R dBFS`)**, and tracks live **Network Health (RTT, Jitter, Packet Loss, Stability)**.
   - **Emergency BRB / Intermission Slate:** One-click panic toggle seamlessly swaps the live output to a loopable SMPTE HD / custom intermission slate without severing downstream RTMP connections.
2. **Broadcast Hub (`broadcast-hub` — [`BroadcastHubView.tsx`](src/views/BroadcastHubView.tsx)):**
   - **Global Metadata Editor:** Stream Title with live character counters (`100` for YouTube, `140` for Twitch), Markdown Description editor with live preview, and Visibility selector (`Public`, `Unlisted`, `Private`).
   - **YouTube Live Specifics:** Category ID selector, COPPA `Made for Kids` toggle, and `enableAutoStart` / `enableAutoStop` triggers.
   - **Twitch Helix Specifics:** Real-time Game/Category autocomplete search and interactive Stream Tags manager (up to 10 tags).
   - **Custom 16:9 Thumbnail Uplink & Template Engine:** Upload `.jpg`/`.png` key art and save/load recurring metadata presets.
   - **Atomic Pre-Flight Pipeline Hook ([`preFlightSync.ts`](electron/preFlightSync.ts)):** Automatically verifies local media via `ffprobe`, pushes metadata to YouTube Data API v3 & Twitch Helix API, binds discovered RTMP keys, and provides a one-click *"Fall back to manual RTMP stream"* HUD prompt if an external API is unreachable.
3. **Integrations & Accounts (`integrations` — [`IntegrationsView.tsx`](src/views/IntegrationsView.tsx)):**
   - **Native OAuth 2.0 Loopback Engine ([`oauthServer.ts`](electron/auth/oauthServer.ts)):** Spins up an ephemeral HTTP listener on `127.0.0.1:8989`, launches the system browser via `shell.openExternal`, exchanges authorization codes for refresh tokens, and serves a branded completion page.
   - **OS Keychain Encryption:** Encrypts OAuth tokens using Electron's `safeStorage` (with AES-256-GCM fallback on headless Linux).
4. **Analytics & Logs (`analytics` — [`AnalyticsView.tsx`](src/views/AnalyticsView.tsx)):**
   - Tracks total streamed hours, broadcast success rate (`%`), total egress bandwidth (`GB`/`MB`), throughput distribution charts, and exportable JSON session audit logs.
5. **Engine Settings (`settings` — [`SettingsView.tsx`](src/views/SettingsView.tsx)):**
   - **Hardware Acceleration:** Toggle between `libx264` (CPU), `h264_vaapi` (Linux AMD/Intel VA-API), `h264_nvenc` (NVIDIA NVENC), `h264_qsv` (Intel QuickSync), and `h264_videotoolbox` (macOS Apple Silicon).
   - **Audio Normalization:** Choose between standard async resample, **EBU R128 Broadcast Loudnorm (`-16 LUFS`)**, or **Broadcast Dynamic Range Compressor**.

---

## System Architecture Diagram

```mermaid
flowchart LR
    subgraph UI["React 19 + Tailwind 4 Modular Studio"]
        SB["Collapsible Sidebar\n(5 Studio Workspaces)"]
        ST["Studio Control Deck\n(Live Canvas + VU + RTT)"]
        BH["Broadcast Hub\n(Metadata + Presets + Thumbnails)"]
        IN["Integrations Hub\n(YouTube / Twitch / RTMP)"]
        AN["Analytics & Settings\n(HW Accel + Loudnorm)"]
    end

    subgraph Main["Electron Main Process & Local Engine"]
        OA["Loopback OAuth Server\n(127.0.0.1:8989 + safeStorage)"]
        PF["Pre-Flight Sync Hook\n(YouTube v3 + Twitch Helix)"]
        ENG["FFmpeg Broadcast Engine\n(Buffer Guard + BRB Slate + Preview)"]
        STG["Local State & Session Store"]
    end

    subgraph Out["Multi-Target Live Ingests"]
        YT["YouTube Live"]
        TW["Twitch"]
        KK["Kick (RTMPS)"]
        CU["Custom RTMP/S"]
    end

    SB --> ST & BH & IN & AN
    IN <--> OA
    BH <--> PF
    ST <--> ENG
    AN <--> STG
    ENG -->|"-f tee [f=flv:onfail=ignore]"| YT & TW & KK & CU
```

---

## Getting Started

### 1. Clone & Install

```bash
git clone https://github.com/aeskafi/local-streamer.git
cd local-streamer
npm install
```

### 2. Run in Development Mode

```bash
npm run dev
```

### 3. Type-Check, Test & Build Native Packages

```bash
npm run typecheck
npm test

# Build cross-platform desktop installers
npm run build:linux
npm run build:mac
npm run build:win
```

---

## License

MIT License — 100% local, privacy-first multi-platform broadcast studio.
