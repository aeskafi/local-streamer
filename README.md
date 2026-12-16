# LocalStreamer Studio — YouTube Studio Live Control Room & Multi-Target Broadcast Suite

<div align="center">

**A standalone, 100% local, cross-platform desktop broadcast studio engineered with a familiar studio control-room UI for streaming pre-recorded video files directly to multiple live RTMP/RTMPS destinations (YouTube Live, Twitch, Kick, Instagram Live 9:16, Steam Store Broadcast, and Custom RTMP) simultaneously—complete with a Smart Time-Slot Queue & Drag-and-Drop Media Library, Bilingual Localization (English LTR & Persian RTL `فارسی`) with a Dual Calendar Engine (Gregorian & Jalali Solar Hijri), 24/7 Broadcast Playout Scheduler, interactive 16:9 & 9:16 Scene & Layout Designer with real-time live stream hot-swap, Multi-Source BRB Intermission Studio, Unified Multi-Platform Live Chat Inbox, OAuth 2.0 channel authorization, quota-optimized metadata & thumbnail synchronization, zero-CPU `-c:v copy` streaming, live `pipe:3` confidence monitoring, stereo VU metering, and automatic RTMP pipe recovery.**

[![CI](https://github.com/aeskafi/local-streamer/actions/workflows/ci.yml/badge.svg)](https://github.com/aeskafi/local-streamer/actions/workflows/ci.yml)
[![Release](https://github.com/aeskafi/local-streamer/actions/workflows/release.yml/badge.svg)](https://github.com/aeskafi/local-streamer/releases)
[![Electron](https://img.shields.io/badge/Electron-34.x-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19.0-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.0-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![FFmpeg](https://img.shields.io/badge/FFmpeg-Multi--Stream_Tee-007808?logo=ffmpeg&logoColor=white)](https://ffmpeg.org/)
[![SteamOS Ready](https://img.shields.io/badge/Steam_Deck-SteamOS_Ready-1A9FFF?logo=steamdeck&logoColor=white)](#steam-deck-standalone-bundle--linux-desktop-shortcut)
[![License: MIT](https://img.shields.io/badge/License-MIT-2BA640.svg)](LICENSE)

</div>

---

## Table of Contents

1. [Overview](#overview)
2. [YouTube Studio Production Design System & UI Architecture](#youtube-studio-production-design-system--ui-architecture)
3. [Broadcast Playout Scheduler & 24/7 Stream Automation](#broadcast-playout-scheduler--247-stream-automation)
4. [OAuth 2.0 Channel Connection (3-Path Beginner-to-Pro Wizard)](#oauth-20-channel-connection-3-path-beginner-to-pro-wizard)
5. [Quota-Optimized YouTube Data API v3 & Twitch Helix Sync](#quota-optimized-youtube-data-api-v3--twitch-helix-sync)
6. [FFmpeg Broadcast Engine, Real-Time Layout Hot-Swap & BRB Intermission Studio](#ffmpeg-broadcast-engine-real-time-layout-hot-swap--brb-intermission-studio)
7. [System Architecture Diagram](#system-architecture-diagram)
8. [Steam Deck Standalone Bundle & Linux Desktop Shortcut](#steam-deck-standalone-bundle--linux-desktop-shortcut)
9. [Getting Started & Commands](#getting-started--commands)
10. [Project Structure](#project-structure)

---

## Overview

**LocalStreamer Studio** transforms local FFmpeg restreaming into a studio-grade desktop broadcast control room modeled directly after **YouTube Studio**:
- **YouTube Studio UI/UX Design System:** Built on YouTube Studio's exact Dark (`#1F1F1F` canvas, `#282828` header/drawer, `#212121` cards) and Light (`#F9F9F9` / `#FFFFFF`) color tokens, typography scale (`Roboto`), `56px` global top bar, `256px`/`72px` collapsible left navigation drawer with `112x112px` channel identity card, and `72px`-row content data tables with hover action toolbars.
- **Real OAuth 2.0 & Instant Channel Switching:** Connect any YouTube or Twitch channel at runtime using the 3-path guided wizard (30-second OAuth Playground token paste, drag-and-drop `client_secret.json`, or 1-click loopback browser sign-in on `127.0.0.1:8989`).
- **Pre-Flight Metadata & Custom 16:9 Thumbnail Uplink:** Automatically normalizes custom thumbnails to `1280×720` JPEG (`< 2 MB`), pushes title, description, category, COPPA `selfDeclaredMadeForKids`, privacy visibility, and latency preferences to your active YouTube Studio Control Room broadcast and Twitch channel before FFmpeg starts, and re-verifies thumbnail persistence once the stream transitions to `LIVE`.
- **Rock-Solid Long-Form & Short-Clip Streaming:** Automatically uses **zero-CPU Direct Stream Copy (`-c:v copy`)** on full-length H.264 recordings (e.g., 60-minute 1080p OBS recordings) to maintain `1.0x` real-time speed, while supporting `+3s` Pre/Post Buffer Guard (`tpad`) for short clips and automatic RTMP socket reconnect (`-ss` resume) on network drops.

---

## YouTube Studio Production Design System & UI Architecture

Defined in [`src/index.css`](src/index.css), [`SystemHeader.tsx`](src/components/SystemHeader.tsx), [`StudioSidebar.tsx`](src/components/StudioSidebar.tsx), [`PlaylistManager.tsx`](src/components/PlaylistManager.tsx), and [`LiveControlRoomView.tsx`](src/views/LiveControlRoomView.tsx):

### 1. Typography Scale (`Roboto` fallback to system sans)
| Element | Class | Spec |
| :--- | :--- | :--- |
| **Page / Channel Header Title** | `.yt-title-page` | `20px` / line-height `24px` / weight `600` |
| **Section Headers & Card Titles** | `.yt-title-section` | `16px` / line-height `22px` / weight `500` |
| **Primary Body & Table Cells** | `.yt-text-body` | `13px` / line-height `18px` / weight `400` |
| **Sidebar & Tab Navigation** | `.yt-text-nav` | `14px` / line-height `20px` / weight `500` |
| **Secondary Metadata & Labels** | `.yt-text-secondary` | `12px` / line-height `16px` / weight `400` |
| **Badges, Micro-Counters & Tags** | `.yt-badge` | `11px` / line-height `14px` / weight `500` |
| **KPI Big Numbers** | `.yt-kpi-value` | `28px` / line-height `36px` / weight `600` |

### 2. Theme-Aware Color Palette (Dark Mode Default + Light Mode)
| Token | Dark Mode (Default) | Light Mode |
| :--- | :--- | :--- |
| **App Canvas (`--yt-bg-canvas`)** | `#1F1F1F` | `#F9F9F9` |
| **Header & Sidebar (`--yt-bg-header`)** | `#282828` | `#FFFFFF` |
| **Card Surface (`--yt-bg-surface`)** | `#212121` | `#FFFFFF` |
| **Row Hover (`--yt-row-hover`)** | `rgba(255, 255, 255, 0.08)` | `rgba(0, 0, 0, 0.04)` |
| **Dividers & Borders (`--yt-border`)** | `1px solid rgba(255, 255, 255, 0.12)` | `1px solid #E5E5E5` |
| **Primary / Secondary Text** | `#FFFFFF` / `#AAAAAA` | `#0D0D0D` / `#606060` |
| **Interactive Accents** | YouTube Red `#FF0000` • Action Blue `#3EA6FF` • Analytics Green `#2BA640` • Danger `#CC0000` | Action Blue `#065FD4` |

### 3. Master Layout & Core Components
- **Global App Header (`56px` fixed height — [`SystemHeader.tsx`](src/components/SystemHeader.tsx)):**
  - `40×40px` circular hamburger button, YouTube Studio play badge, centered global studio search bar (`max-width: 520px`, `border-radius: 8px`) with instant queue filtering, Stream Health pill (`EXCELLENT / GOOD / NO DATA`), Broadcast State badge (`READY / LIVE / ENDED`), `36px`-high `18px`-radius **Create** and **Go Live** pill buttons, `40×40px` circular utility icons (`Help`, `Notifications`, `Theme`, `Fullscreen Toggle F11`), and `32×32px` user avatar with channel switcher, keyboard shortcuts (`?`), and **Exit LocalStreamer Studio (`Ctrl+Q`)** menu.
- **Collapsible Left Navigation Drawer (`256px` expanded / `72px` collapsed — [`StudioSidebar.tsx`](src/components/StudioSidebar.tsx)):**
  - Top **Channel Identity Card** with centered `112×112px` circular avatar, `15px` bold channel name, and `12px` handle/subscriber count.
  - `40px`-high navigation items (`Dashboard`, `Content`, `Smart Queue Board`, `Content Calendar`, `Platform Profiles`, `Layout & Chat Overlay`, `Analytics`, `Comments & Logs`, `Subtitles & Metadata`, `Stream Keys & OAuth`) with `20×20px` icons, `24px` icon margin, and `#FF0000` accent indicator bar.
  - Fixed bottom footer entries for `Settings`, `Send feedback`, and **`Exit Studio` (`Ctrl+Q`)** with a fullscreen-safe confirmation & OS Sleep/Shutdown modal.
- **Studio Data Tables ([`PlaylistManager.tsx`](src/components/PlaylistManager.tsx) & [`AnalyticsView.tsx`](src/views/AnalyticsView.tsx)):**
  - `48px` sticky Filter Bar with `Filter` icon and removable `16px`-radius filter chips.
  - `48px` Table Header (`12px` medium weight) and `72px` minimum-height rows with **`100×56px` (16:9) thumbnails** (`border-radius: 4px`), bottom-right `rgba(0, 0, 0, 0.8)` duration timestamp badges, 2-line clamped `13px` titles, visibility status icons, and a **Hover Action Bar** (`Edit`, `Analytics`, `Comments/Logs`, `Delete`).

---

## Broadcast Playout Scheduler, Buffer-Inspired Smart Queue & Dual Calendar Engine (Gregorian & Jalali)

Implemented in [`electron/queueEngine.ts`](electron/queueEngine.ts), [`electron/schedulerService.ts`](electron/schedulerService.ts), [`src/store/hybridSchedulerStore.ts`](src/store/hybridSchedulerStore.ts), [`electron/schedulerEngine.ts`](electron/schedulerEngine.ts), [`src/views/SchedulerView.tsx`](src/views/SchedulerView.tsx), [`src/components/scheduler/SmartQueuePanel.tsx`](src/components/scheduler/SmartQueuePanel.tsx), [`src/components/scheduler/ContentCalendarPanel.tsx`](src/components/scheduler/ContentCalendarPanel.tsx), and [`src/lib/calendar/jalali.ts`](src/lib/calendar/jalali.ts):

### 1. Buffer-Inspired Smart Time-Slot Queue & Advanced Media Library ([`SmartQueuePanel.tsx`](src/components/scheduler/SmartQueuePanel.tsx))
- **Weekly Recurring Time Slots (`QueueSlotTemplate[]` / `TimeSlots`):** Define weekly recurring broadcast slots once (e.g., everyday at `18:00` Prime Time and `21:00` Late Evening) instead of manually picking dates and times for every video.
- **Drag-and-Drop Auto-Fill Queue (`QueueEntry[]` / `Queue`):** Drop local video files directly into the **Media Library** (automatically probing duration, resolution, codecs, and bitrate via `ffprobe`) and click **Add to next free slot** or drag videos onto any upcoming slot occurrence to schedule, reorder, or swap slots automatically.
- **Non-Destructive `SchedulerService` Wrapper ([`electron/schedulerService.ts`](electron/schedulerService.ts)):** Runs a 1-second background check against upcoming `TimeSlots` and `Queue` occurrences, feeds the resolved launch payload directly into `ffmpegEngine.startBroadcast`, tracks `queued` $\rightarrow$ `running` $\rightarrow$ `aired` status, and increments `timesAired` per library asset.
- **Hybrid JSON + IndexedDB Schema Store ([`src/store/hybridSchedulerStore.ts`](src/store/hybridSchedulerStore.ts)):** Automatically mirrors `Profiles` (`{ id, platform, aspectRatio, videoBitrate, overlayConfig }`), `TimeSlots` (`{ id, dayOfWeek[], time }`), and `Queue` (`{ id, mediaPath, assignedDate, assignedSlotId, status, activeProfiles }`) into both `LocalStreamerHybridSchedulerDB` (IndexedDB) and JSON storage.

### 2. Bilingual Localization (EN / FA) & Dual Calendar Engine ([`ContentCalendarPanel.tsx`](src/components/scheduler/ContentCalendarPanel.tsx))
- **Dual Gregorian & Jalali (Solar Hijri) Monthly Content Calendar:** Toggle instantaneously between **Gregorian** and **Jalali (`شمسی`)** calendars with accurate 33-year-cycle leap-year calculation (`gregorianToJalali` / `jalaliToGregorian`), localized Persian digits (`۰`–`۹`), and configurable first day of week (`Saturday`, `Sunday`, or `Monday`).
- **Drag-and-Drop Day Rescheduling:** Drag any queued broadcast chip onto another day cell in the monthly calendar grid to move it into that day's first available time slot.
- **Full English (`LTR`) & Persian (`RTL`) i18n ([`src/i18n/`](src/i18n/index.tsx)):** Switch language and document direction (`<html lang="fa" dir="rtl">`) on the fly via the top header **`EN / فا`** button or in **Settings $\rightarrow$ Language & Region**, complete with `Vazirmatn` Persian typography and logical CSS layout properties.

### 3. Advanced One-Off & Recurring Broadcast Slots ([`SchedulerView.tsx`](src/views/SchedulerView.tsx))
- **Multi-Slot Broadcast Calendar & Recurring Playout Queue (`ScheduledBroadcastSlot[]`):**
  - Schedule unlimited broadcast slots with **One-Time (`once`)**, **Every Day (`daily`)**, **Weekdays (`weekdays`, Mon–Fri)**, **Weekends (`weekends`, Sat–Sun)**, or **Weekly Custom Days (`weekly`, Sun–Sat)** recurrence patterns.
  - Recurring slots automatically advance their `startIsoTime` to the next valid occurrence immediately after triggering.
- **Granular Per-Slot Playout Overrides:**
  - **Scene Layout Profile Override:** Assign `Horizontal 16:9 Studio` or `Vertical 9:16 Mobile` (Instagram Live / Shorts) per scheduled slot.
  - **Target Platform Overrides:** Broadcast to all enabled RTMP destinations or select specific platforms per slot.
  - **Media Source & Loop Mode:** Stream the entire active Media Queue or pick a specific subset of videos with per-slot `Sequential`, `Infinite Loop`, or `Single` playback mode.
  - **Metadata Preset & Custom Title Override:** Automatically apply a saved metadata preset or custom broadcast title when the slot launches.
  - **BRB "Starting Soon" Warmup Lead-In:** Optional warmup period (`30s`–`300s`) that starts the stream on the BRB intermission slate before automatically transitioning to the main video program.
  - **Slot Duration Limits & End-of-Slot Actions:** Automatically end slots after a set duration (`15m`–`240m`) by **Stopping the Broadcast Cleanly**, **Switching to the BRB Intermission Slate**, or **Keeping the Queue Streaming**.
- **Quick Countdown Timer & Conflict Detection:**
  - One-click countdown presets (`+5m`, `+15m`, `+30m`, `+1h`, `+2h`), live `NEXT: HH:MM:SS` countdown pill in the top header, real-time overlap conflict detection (`detectScheduleConflicts`), media/destination readiness validation (`validateSlotReadiness`), and a persistent **Automated Playout Execution Log**.

---

## OAuth 2.0 Channel Connection (3-Path Beginner-to-Pro Wizard)

Click the top-right **Avatar** or sidebar **Channel Card** to open [`ChannelConnectWizardModal.tsx`](src/components/ChannelConnectWizardModal.tsx), supporting 3 ways to connect any YouTube or Twitch channel at runtime:

1. **Path 1 — Instant Connect (30 Seconds, Zero Cloud Project Setup):**
   - Opens Google OAuth 2.0 Playground with all 3 required YouTube scopes pre-filled (`youtube`, `youtube.force-ssl`, `youtube.upload`), lets you sign into your channel and copy the `ya29...` Access Token (and optional Refresh Token), verifies the channel live via `GET /youtube/v3/channels?part=snippet,statistics&mine=true`, and auto-discovers your active bound RTMP stream key.
2. **Path 2 — Drag-and-Drop `client_secret.json` (Permanent Auto-Refresh):**
   - Drop your downloaded Google Cloud Desktop OAuth JSON file directly into the modal to auto-populate `youtubeClientId` and `youtubeClientSecret`.
3. **Path 3 — 1-Click Loopback Browser Sign-In (`127.0.0.1:8989`):**
   - Starts the native HTTP loopback listener ([`electron/auth/oauthServer.ts`](electron/auth/oauthServer.ts)) on `http://127.0.0.1:8989/oauth2callback` (YouTube) or `http://127.0.0.1:8989/twitch/callback` (Twitch) and encrypts tokens at rest via Electron `safeStorage`.

---

## Quota-Optimized YouTube Data API v3 & Twitch Helix Sync

Implemented in [`electron/platforms/youtube-api.ts`](electron/platforms/youtube-api.ts), [`electron/platforms/twitch-api.ts`](electron/platforms/twitch-api.ts), and [`src/lib/thumbnail.ts`](src/lib/thumbnail.ts):

- **~75% Lower YouTube Quota Consumption (~102–152 units per sync vs ~553 units):**
  - Reuses cached `activeBroadcastId` and `boundStreamId`, updates title/description/category/privacy via a single `50`-unit `PUT /youtube/v3/videos?part=snippet,status` call, and only invokes `thumbnails.set` (`50` units) when the SHA-256 hash of the normalized `1280×720` JPEG thumbnail changes.
  - **10,000 Units/Day Default Quota:** Allows **65 to 95+ metadata & thumbnail syncs per day** per Google Cloud project.
- **Guaranteed Custom 16:9 Thumbnail Persistence:**
  - Client-side [`normalizeThumbnailDataUrl`](src/lib/thumbnail.ts) center-crops/scales any selected `.jpg`, `.png`, or `.webp` image onto a `1280×720` (16:9) canvas and encodes it as a JPEG strictly under YouTube's `2 MB` API limit.
  - When FFmpeg starts streaming, [`reapplyYouTubeThumbnailWhenLive`](electron/platforms/youtube-api.ts) re-applies the thumbnail at `+8s` and `+22s` so YouTube Studio's live video frame extractor never overwrites your custom key art.

---

## FFmpeg Broadcast Engine, Real-Time Layout Hot-Swap & BRB Intermission Studio

Implemented in [`electron/ffmpegEngine.ts`](electron/ffmpegEngine.ts) and [`electron/telemetryParser.ts`](electron/telemetryParser.ts):

- **Automatic Zero-CPU Direct Stream Copy (`-c:v copy`) for Long H.264 Videos (`> 2 min`):**
  - Prevents software `libx264` re-encoding bottlenecks on long 1080p60/1080p30 OBS recordings so streams run at rock-solid `1.0x` real-time speed with near-zero CPU load.
- **Smart Platform CBR Bitrate Optimizer (YouTube vs. Kick vs. Twitch — [`resolvePlatformBitratePolicy`](electron/telemetryParser.ts)):**
  - Automatically adapts target video bitrate and CBR protection to the active RTMP/RTMPS destinations:
    | Platform | Recommended Resolution & CBR | Max Ingest Ceiling | Keyframe (`-g`) | Ingest Protocol & Behavior |
    | :--- | :--- | :--- | :--- | :--- |
    | **YouTube Live** | `1920×1080` (`16:9`) • `8,000`–`12,000 kbps` (`18,000k` 1440p / `35,000k` 4K) | `51,000 kbps` | `2s` (`-g 60`) | `rtmp://a.rtmp.youtube.com/live2` — Google transcodes all streams (VP9/AV1), so `-c:v copy` works at any source bitrate. |
    | **Kick** | `1920×1080` (`16:9`) • `6,000`–`8,000 kbps` CBR | `8,000 kbps` CBR | `2s` (`-g 60`) | `rtmps://...global-contribute.live-video.net/app` (AWS IVS) — Auto-normalizes `rtmp://` to `rtmps://.../app` and caps CBR at `8,000 kbps`. |
    | **Steam Store Broadcast** | `1920×1080` (`16:9`) • `5,000`–`7,000 kbps` CBR | `7,000 kbps` CBR | `2s` (`-g 60`) | `rtmp://ingest-rtmp.broadcast.steamcontent.com/app` — Supports continuous `-stream_loop -1` store page broadcasts with `7,000 kbps` CBR cap. |
    | **Twitch** | `1920×1080` (`16:9`) • `6,000 kbps` CBR | `6,000 kbps` (`8,000k` hard limit) | `2s` (`-g 60`) | Regional `rtmp://live-*.twitch.tv/app` — Auto-transcodes $>8,200\text{ kbps}$ source recordings down to `6,000 kbps` CBR to prevent Twitch **Error 2000**. |
    | **Instagram Live (`9:16`)** | `1080×1920` (`9:16` Vertical) • `3,500`–`4,500 kbps` CBR | `4,500 kbps` CBR | `2s` (`-g 60`) | `rtmps://live-upload.instagram.com:443/rtmp` — Applies automatic `1080×1920` blurred background fill + centered video filter (`buildSceneLayoutVideoFilter`) and `44.1 kHz` AAC (`-ar 44100`). |
- **Dynamic Scene & Layout Designer (`16:9` & `9:16` Vertical) + Real-Time Live Stream Hot-Swap ([`LayoutDesignerView.tsx`](src/views/LayoutDesignerView.tsx), [`sceneCompositor.ts`](src/lib/sceneCompositor.ts), [`chatAggregator.ts`](electron/chatAggregator.ts)):**
  - **Interactive Composition Canvas:** Drag, resize, grid-snap, center-align, and z-order scene layers (`video` source, `chat-overlay`, `background-fill` blur, and `banner` branding) across `16:9` (`1920×1080`) and `9:16` (`1080×1920`) aspect ratios with per-destination layout profile assignment.
  - **Real-Time Live Stream Updates (`burnOverlaysIntoStream`):** Banner and chat text changes update on-air instantaneously via atomic disk writes (`drawtext=textfile=...:reload=1`), while structural/geometry changes seamlessly hot-swap the FFmpeg pipeline (`hotSwapPipeline`) at the exact current playback second (`computeCurrentPlaybackOffsetSec`) without restarting the video.
  - **Unified Multi-Platform Chat Bus:** Ingests real-time chat from **Twitch IRC over TLS (`irc.chat.twitch.tv:6697`)**, **YouTube LiveChat polling**, and **Steam Broadcast chat** into a normalized `UnifiedChatMessage` stream with zero-GC `FrameBufferRingPool` compositing.
- **Professional Multi-Source BRB (Be Right Back) Intermission Studio ([`SettingsView.tsx`](src/views/SettingsView.tsx), [`buildBrbSlateFfmpegCommand`](electron/telemetryParser.ts)):**
  - Supports **4 Intermission Source Modes**: **Slate Card** (custom background/accent colors + live-editable titles), **Looping Video** (`-stream_loop -1` with silent stereo `anullsrc` audio bed fallback), **Still Image** (`-loop 1`), and **Active Scene Layout** (keeps live chat + banners active over the intermission card).
  - Clicking **BRB Slate** pauses the main sequence and loops the intermission feed; clicking **Resume Live** seamlessly resumes the main video from the exact paused timestamp.
- **Synchronized `pipe:3` Confidence Monitor + `tpad` Buffer Guard (`<= 2 min` clips):**
  - Extracts `320×180` MJPEG preview frames at `2 FPS` over `pipe:3` while keeping `Output #0` (RTMP tee muxer) and `Output #1` (`pipe:3`) header-synchronized with zero frame-burst stalls.
- **Smart Multi-Track OBS Audio Selection:**
  - Inspects all audio streams via `ffprobe` and automatically selects **Track 0 (`Stream #0:1`, OBS Master Mix)** whenever it carries active audio (`>= 48 kbps`).
- **Automatic RTMP Broken-Pipe Recovery (`code 224`):**
  - Detects transient Wi-Fi or ingest socket disconnects (`Broken pipe` / `code 224`) and automatically reconnects within `1.5s` (up to 5 attempts), seeking (`-ss`) to the exact elapsed second where the stream was interrupted.
- **Cross-Platform Post-Stream Power Automation (`Auto Sleep` / `Auto Shut Down` — [`electron/powerManager.ts`](electron/powerManager.ts)):**
  - Designed for unattended or late-night broadcasts: when a `Single` or `Sequential` stream reaches end-of-file (`eof`), LocalStreamer displays a **Safety Grace Countdown Modal** (`15s`–`300s`, default `60s`) with a one-click **"Cancel — Keep System Awake"** button or **"Execute Now"** button, then invokes the native OS power management chain:
    - **Linux / SteamOS / KDE Plasma:** `systemctl suspend -i` / `systemctl poweroff -i` $\rightarrow$ `busctl org.freedesktop.login1.Manager` (`Suspend` / `PowerOff`) $\rightarrow$ `dbus-send` $\rightarrow$ `loginctl` / `qdbus` / `shutdown -h now`.
    - **Windows (`win32`):** PowerShell `System.Windows.Forms.Application::SetSuspendState` / `rundll32.exe powrprof.dll` (Sleep) and `shutdown.exe /s /t 0 /f` (Shut Down).
    - **macOS (`darwin`):** `pmset sleepnow` / `osascript System Events` (`sleep` / `shut down`).
    - **Quit Application (`quit-app`):** Cleanly exits LocalStreamer Studio (`app.quit()`).

---

## System Architecture Diagram

```mermaid
flowchart LR
    subgraph UI["YouTube Studio Production UI (React 19 + Tailwind 4)"]
        HD["56px Global Header\n(Search + Countdown + Go Live + Avatar)"]
        SB["256px/72px Navigation Drawer\n(112px Channel Card + 7 Routes)"]
        CR["Live Control Room\n(16:9 Monitor + VU Meter + Sub-Tabs)"]
        SC["Broadcast Playout Scheduler\n(Multi-Slot 24/7 + Conflict Detector)"]
        LD["16:9 & 9:16 Layout Designer\n(Live Hot-Swap + Multi-Chat Overlay)"]
        DT["72px-Row Content Data Table\n(100x56 Thumbnails + Hover Toolbar)"]
        AN["Analytics & KPI Cards\n(28px Metrics + Audit Table)"]
    end

    subgraph Main["Electron Main Process & Local Broadcast Engine"]
        OA["3-Path OAuth 2.0 Vault\n(127.0.0.1:8989 + safeStorage)"]
        PF["Quota-Optimized Pre-Flight Sync\n(YouTube v3 + Twitch Helix + SHA-256 Thumb Cache)"]
        SE["Playout Scheduler Engine\n(Recurrence + Warmup + Auto-Stop)"]
        ENG["FFmpeg Multi-Stream Engine\n(-c:v copy + Live Hot-Swap + BRB Loop + Auto-Reconnect)"]
        STG["Local State & Session Store"]
    end

    subgraph Out["Live RTMP / RTMPS Ingest Endpoints"]
        YT["YouTube Live\n(rtmp://a.rtmp.youtube.com/live2)"]
        TW["Twitch Ingest"]
        KK["Kick (RTMPS)"]
        IG["Instagram Live (9:16 RTMPS)"]
        ST["Steam Store Broadcast"]
        CU["Custom RTMP/S"]
    end

    HD & SB --> CR & SC & LD & DT & AN
    CR <--> OA & PF & ENG
    SC <--> SE & ENG
    LD <--> ENG
    DT <--> ENG
    AN <--> STG
    ENG -->|"-f tee [f=flv:onfail=ignore]"| YT & TW & KK & IG & ST & CU
```

---

## Steam Deck Standalone Bundle & Linux Desktop Shortcut

LocalStreamer is built for **SteamOS (Steam Deck)** and Linux desktops with adaptive window sizing ([`electron/main.ts`](electron/main.ts)) that fits the primary display's `workAreaSize`, embeds the native app icon (`build/icon.png`), and automatically maximizes on compact handheld/laptop screens (`<= 1366×820`, including Steam Deck's `1280×800` display).

### 1. Standalone Steam Deck Transfer Bundle (`npm run build:steamdeck`)
Build a self-contained transfer folder on any Linux/x64 machine with [`scripts/build-steamdeck.sh`](scripts/build-steamdeck.sh):

```bash
npm run build:steamdeck
```

This compiles the renderer and Electron bundles, packages a standalone Linux x64 AppImage (including bundled FFmpeg & FFprobe and `build/icon.png`), and assembles `release/steam-deck/` containing:
- `LocalStreamer-<version>.AppImage` — Standalone application binary with bundled FFmpeg & FFprobe.
- `launch-steamdeck.sh` — SteamOS-safe launcher using `--no-sandbox`, automatic `APPIMAGE_EXTRACT_AND_RUN=1` fallback when FUSE2 (`libfuse.so.2`) is unavailable, and logging to `/tmp/local-streamer-steamdeck.log`.
- `install-steamdeck.sh` — One-click installer for Steam Deck Desktop Mode.
- `Local Streamer.desktop`, `icon.png` (`512×512`), and `README-STEAMDECK.txt`.

**Installing on Steam Deck (Desktop Mode):**
1. Copy `release/steam-deck/` to your Steam Deck (e.g., via USB or `~/Downloads`).
2. Open the folder in Dolphin and run `bash install-steamdeck.sh` (or right-click $\rightarrow$ **Run in Konsole**).
3. The installer copies the bundle to `~/Applications/LocalStreamer` and creates `~/Desktop/Local Streamer.desktop` plus an Application Menu entry (**Local Streamer**).
4. **Optional — Add to Gaming Mode:** Right-click `Local Streamer.desktop` on the Desktop $\rightarrow$ **Add to Steam** (or add `~/Applications/LocalStreamer/launch-steamdeck.sh` as a Non-Steam Game).

### 2. Local Repo Auto-Build Shortcut (`npm run launch:deck`)
When developing directly on a Steam Deck or Linux desktop with the repository cloned, [`scripts/launch-deck.sh`](scripts/launch-deck.sh) compiles the latest renderer and Electron TypeScript bundle in **~3 seconds** (`npm run build`) and launches the production app directly:

```bash
# Build latest changes (~3s) and launch production app
npm run launch:deck

# Launch already-compiled production bundle immediately
npm start
```

---

## Getting Started & Releases

### 1. Download Prebuilt Installers (Recommended)
Prebuilt binaries for **Windows (`x64` NSIS installer & portable zip)**, **macOS (`arm64` Apple Silicon & `x64` Intel `.dmg`/`.zip`)**, **Linux (`x64` & `arm64` AppImage / `.deb` / `.tar.gz`)**, and the **Steam Deck standalone transfer bundle** are built automatically via GitHub Actions and published on the [GitHub Releases](https://github.com/aeskafi/local-streamer/releases) page.

To cut a new release, push a version tag:
```bash
npm version patch   # or minor / major
git push origin main --follow-tags
```

### 2. Clone & Install from Source
```bash
git clone https://github.com/aeskafi/local-streamer.git
cd local-streamer
npm install
```

### 3. Development, Testing & Production Packaging
```bash
# Start Vite HMR dev server + Electron
npm run dev

# Run TypeScript checks (Renderer + Electron Main) and Vitest suite
npm run typecheck
npm test

# Build production bundle (dist/ + dist-electron/)
npm run build

# Package standalone Steam Deck bundle (release/steam-deck/)
npm run build:steamdeck

# Package standalone OS installers (AppImage/deb, macOS dmg, Windows NSIS)
npm run build:linux
npm run build:mac
npm run build:win
```

---

## Project Structure

```text
local-streamer/
├── electron/
│   ├── auth/oauthServer.ts          # Local HTTP loopback OAuth 2.0 listener (127.0.0.1:8989) & token vault
│   ├── platforms/youtube-api.ts     # Quota-optimized YouTube Data API v3 sync & live thumbnail re-application
│   ├── platforms/twitch-api.ts      # Twitch Helix channel metadata, category search & stream key discovery
│   ├── chatAggregator.ts            # Unified Twitch IRC TLS, YouTube LiveChat & Steam chat aggregator bus
│   ├── ffmpegEngine.ts              # FFmpeg process manager, live layout hot-swap, BRB loop & auto-reconnect
│   ├── queueEngine.ts               # Buffer-style Smart Time-Slot Queue & Media Library playout engine
│   ├── schedulerService.ts          # Non-destructive SchedulerService wrapper feeding FFmpeg/RTMP engine
│   ├── schedulerEngine.ts           # Multi-slot playout scheduler, recurrence engine & conflict detector
│   ├── powerManager.ts              # Cross-platform OS Auto Sleep / Auto Shut Down engine (Linux/Win/macOS)
│   ├── telemetryParser.ts           # FFmpeg CLI builder, 9:16 filter builder, BRB builder & astats parser
│   ├── preFlightSync.ts             # Atomic Pre-Flight orchestrator (YouTube, Twitch, Kick, Instagram, Steam)
│   ├── storage.ts                   # Persistent JSON state, layout profiles, smart queue, library & session store
│   └── main.ts                      # Electron main process, IPC handlers, native dialogs & system tray
├── src/
│   ├── components/
│   │   ├── SystemHeader.tsx         # 56px YouTube Studio top bar (search, EN/فا toggle, countdown pill, Go Live)
│   │   ├── StudioSidebar.tsx        # 256px/72px collapsible drawer with 112x112px channel identity card
│   │   ├── PlaylistManager.tsx      # 72px-row YouTube Studio content table with 100x56px thumbnails
│   │   ├── ChannelConnectWizardModal.tsx # 3-path guided OAuth 2.0 channel connection modal
│   │   ├── BottomActionBar.tsx      # Persistent broadcast status bar & confirmation modals
│   │   ├── scheduler/               # SmartQueuePanel (Buffer queue + Media Library) & ContentCalendarPanel (Jalali/Gregorian)
│   │   └── hud/                     # LivePreviewCanvas (pipe:3 2fps MJPEG) & AudioVUMeter (stereo dBFS)
│   ├── i18n/                        # Bilingual English (LTR) & Persian (RTL) dictionaries and I18nProvider
│   ├── store/
│   │   └── hybridSchedulerStore.ts  # Dual JSON + IndexedDB store for Profiles, TimeSlots & Queue schemas
│   ├── lib/
│   │   ├── calendar/                # Dependency-free Jalali (Solar Hijri) <-> Gregorian conversion & monthGrid
│   │   ├── sceneCompositor.ts       # OffscreenCanvas compositor & zero-GC FrameBufferRingPool
│   │   └── thumbnail.ts             # Client-side 1280x720 (16:9) JPEG <2MB thumbnail normalizer
│   └── index.css                    # YouTube Studio Dark/Light design tokens & typography scale
└── scripts/
    ├── build-steamdeck.sh           # Packages standalone Linux x64 AppImage & Steam Deck installer bundle
    ├── launch-deck.sh               # Steam Deck auto-build (~3s) & launch script
    └── run-electron.cjs             # Production Electron launcher with benign Linux log filtering
```

---

## License

MIT License — 100% local, privacy-first multi-platform broadcast studio.
