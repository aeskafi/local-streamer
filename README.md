# LocalStreamer — Multi-Target Local FFmpeg Broadcast Studio

<div align="center">

**A standalone, 100% local, cross-platform desktop application for streaming pre-recorded video files directly to multiple live RTMP/RTMPS destinations (YouTube Live, Twitch, Kick, and Custom RTMP) simultaneously.**

[![Electron](https://img.shields.io/badge/Electron-34.x-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19.0-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.0-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![FFmpeg](https://img.shields.io/badge/FFmpeg-Multi--Stream_Tee-007808?logo=ffmpeg&logoColor=white)](https://ffmpeg.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](LICENSE)

</div>

---

## Overview

**LocalStreamer** turns local video files (`.mp4`, `.mkv`, `.mov`, `.avi`, `.webm`, `.flv`, `.ts`, `.m4v`) into rock-solid live broadcasts across multiple platforms simultaneously—**with zero cloud uploads, zero third-party relays, and zero recurring monthly fees**.

Built on an **Electron + Node.js** desktop core with a **React 19 + Tailwind CSS 4** control deck, LocalStreamer spawns and monitors a single optimized FFmpeg `tee` muxer pipeline capable of broadcasting to YouTube Live, Twitch, Kick, and custom RTMP/RTMPS servers at the same time while consuming minimal CPU and bandwidth.

---

## Key Features

### 1. Multi-Destination Simultaneous Restreaming (`FFmpeg Tee Muxer`)
- **Single-Encode, Multi-Push Architecture:** Encodes or remuxes your media stream once and fans out packets to multiple RTMP/RTMPS endpoints concurrently via FFmpeg's `tee` muxer.
- **Fault-Isolated Outputs (`onfail=ignore`):** If one destination drops or rejects a connection, all other active live streams continue uninterrupted.
- **Pre-Configured Platform Presets:** Built-in templates for **YouTube Live**, **Twitch**, **Kick (RTMPS)**, plus unlimited **Custom RTMP/RTMPS** targets.

### 2. Ingest Buffer Guard (`GUARD ON` vs. `DIRECT COPY`)
Live RTMP ingest servers (YouTube, Twitch, Kick) typically take **2.5–3.0 seconds** after the initial TCP/RTMP handshake to spin up their live transcoders and lock onto the first IDR keyframe—causing standard `-c:v copy` streams to lose the first ~3 seconds of video, stall mid-stream on variable GOPs, or clip the final ~2 seconds at EOF.
- **Ingest Buffer Guard Mode (`GUARD ON` — Default for Single & Sequential Play):**
  - **+3s Pre-Roll Warmup (`tpad` + `adelay`):** Clones the opening frame with silent audio for 3 seconds while the destination platform locks onto the stream, ensuring **0 frames of your actual video start are lost**.
  - **Strict 2-Second Keyframe Interval & CBR Pacing:** Transcodes with `libx264` (`-preset veryfast -tune zerolatency -b:v 4500k -maxrate 4500k -bufsize 9000k -g 2*fps`) and `realtime`/`arealtime` filters for 1.00x pacing with zero mid-stream buffering warnings.
  - **+3s Post-Roll Tail Flush (`tpad` + `apad`):** Holds the final frame for 3 seconds so the remote HLS/DASH segmenter seals the final chunk before `FCUnpublish` is sent.
- **Direct Copy Mode (`DIRECT COPY` / `24/7 Infinite Loop`):**
  - Uses a **dual-demuxer input pipeline** (`-re -i <file> -re -i <file> -map 0:v:0 -map 1:a:<best>? -c:v copy -tag:v 7`) so non-interleaved MP4 video/audio chunks never block each other during zero-CPU pass-through streaming.

### 3. Smart Media Queue & `ffprobe` Inspector
- **Deep Stream Inspection:** Automatically extracts video codec, resolution, frame rate, duration, file size, and inspects all audio tracks to automatically map the highest-bitrate audio stream (skipping low-bitrate timecode/ancillary tracks).
- **3 Playback Modes:**
  - **Single File:** Broadcasts the selected video item once and cleanly sends RTMP `FCUnpublish` & `deleteStream` at EOF.
  - **Sequential Queue:** Streams every video in the playlist in order, advancing automatically with visual progress bars.
  - **24/7 Infinite Loop (`-stream_loop -1`):** Loops your playlist continuously for 24/7 "always-on" channels.
- **Native & Browser File Picker:** Supports native OS file dialogs in Electron, drag-and-drop, and a built-in local filesystem browser modal when running in web mode (`http://localhost:5173`).

### 4. Real-Time Telemetry HUD & Masked Live Console
- **Live Telemetry Cards:** Real-time **Encoding FPS**, **Output Bitrate (kbps)**, **Speed (`1.00x`)**, **Dropped Frame Counter**, and **Stream Uptime (`HH:MM:SS`)**.
- **Security-First Stream Key Redaction:** Automatically masks stream keys (e.g., `h0f••••vxf`) across UI inputs, command previews, and live `stderr` console logs so you can safely share your screen or logs.
- **Dark & Light Studio Themes:** One-click theme switcher in the header (`DARK` / `LIGHT`) persisted locally.

---

## System Architecture

```mermaid
flowchart LR
    subgraph UI["React 19 + Tailwind 4 Studio UI"]
        PM["Playlist Manager\n(Single / Sequential / 24/7)"]
        DM["Destination Matrix\n(YouTube / Twitch / Kick / Custom)"]
        HUD["Telemetry HUD &\nLive Output Console"]
    end

    subgraph IPC["Electron ContextBridge / Local API"]
        BR["window.streamerApi\n(IPC + HTTP Fallback)"]
    end

    subgraph Core["Node.js / Electron Main Process"]
        STORE["Local JSON Store\n(userData/local-streamer-config.json)"]
        PROBE["FFprobe Inspector\n(Smart Audio & Codec Resolver)"]
        ENG["FFmpeg Broadcast Engine\n(Buffer Guard + Dual-Demuxer)"]
    end

    subgraph Targets["Live RTMP / RTMPS Ingests"]
        YT["YouTube Live\nrtmp://a.rtmp.youtube.com/live2"]
        TW["Twitch\nrtmp://live.twitch.tv/app"]
        KK["Kick\nrtmps://...live-video.net/app"]
        CU["Custom RTMP/S"]
    end

    PM --> BR
    DM --> BR
    BR <--> ENG
    BR <--> PROBE
    BR <--> STORE
    ENG -->|"-f tee [f=flv:onfail=ignore]"| YT
    ENG -->|"-f tee [f=flv:onfail=ignore]"| TW
    ENG -->|"-f tee [f=flv:onfail=ignore]"| KK
    ENG -->|"-f tee [f=flv:onfail=ignore]"| CU
    ENG -.->|"Real-time stderr Telemetry"| HUD
```

---

## Project Structure

```text
local-streamer/
├── build/                        # Native application icons (.png, .ico, .icns)
├── electron/                     # Electron Main Process & Node.js Broadcast Engine
│   ├── main.ts                   # OS window lifecycle, native tray, IPC handlers
│   ├── preload.ts                # Secure contextBridge API exposure
│   ├── ffmpegEngine.ts           # FFmpeg child_process manager, ffprobe inspector, telemetry emitter
│   ├── telemetryParser.ts        # FFmpeg tee command builder, stderr parser, key masking
│   ├── storage.ts                # Local persistence & .env seeding
│   ├── types.ts                  # Shared TypeScript interfaces
│   └── viteLocalServerPlugin.ts  # Local HTTP bridge for standalone browser mode
├── scripts/
│   ├── afterPack.cjs             # electron-builder hook for executable binary permissions
│   └── run-electron.cjs          # Clean Linux Electron launcher (filters Chromium/Mesa stderr noise)
├── src/                          # React 19 Frontend (Vite + Tailwind CSS 4)
│   ├── components/
│   │   ├── SystemHeader.tsx      # Binary status badges, active targets, Dark/Light theme toggle
│   │   ├── PlaylistManager.tsx   # Media queue, playback modes, Ingest Buffer Guard toggle
│   │   ├── DestinationMatrix.tsx # RTMP/RTMPS target cards & YouTube Auto-stop guide
│   │   ├── LiveConsoleMonitor.tsx# Telemetry HUD cards & filterable live FFmpeg console
│   │   └── BottomActionBar.tsx   # Master GO LIVE / STOP ALL / EMERGENCY KILL controls
│   ├── hooks/
│   │   └── useStreamerTelemetry.ts# State synchronization hook (Electron IPC + Web API)
│   ├── __tests__/
│   │   └── telemetryParser.test.ts# Unit & integration tests for command builder & parser
│   ├── App.tsx                   # Studio layout & local file browser modal
│   └── index.css                 # Dark & Light theme design tokens
├── electron-builder.yml          # Cross-platform packaging config (Linux, macOS, Windows)
├── package.json
└── vite.config.ts
```

---

## Getting Started

### Prerequisites
- **Node.js** `>= 20.x` and **npm** `>= 10.x`
- **FFmpeg & FFprobe**:
  - LocalStreamer automatically detects `ffmpeg` and `ffprobe` in your system `PATH`.
  - If not found on the system, it automatically falls back to bundled static binaries via `ffmpeg-static` and `ffprobe-static`.

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/aeskafi/local-streamer.git
cd local-streamer
npm install
```

### 2. Optional: Configure Default Stream Keys in `.env`

Copy `.env.example` to `.env` if you want pre-populated stream URLs/keys on first launch (all changes made in the UI are persisted in your OS user data directory):

```bash
cp .env.example .env
```

### 3. Run in Development Mode

```bash
npm run dev
```
This launches both the Vite HMR renderer (`http://localhost:5173`) and the native **Electron Desktop Window** concurrently.

---

## Testing & Verification

Run the TypeScript compiler checks and Vitest test suite:

```bash
# Type-check both React renderer and Electron main process
npm run typecheck

# Run unit tests for FFmpeg command generation, key masking, and stderr parsing
npm test
```

---

## Building Native Desktop Binaries

LocalStreamer is pre-configured with `electron-builder` ([`electron-builder.yml`](electron-builder.yml)) to package standalone native binaries with bundled static FFmpeg/FFprobe binaries:

```bash
# Compile frontend + Electron TypeScript only
npm run build

# Package for Linux (.AppImage, .deb, .tar.gz for x64 & arm64)
npm run build:linux

# Package for macOS (.dmg & .zip for x64 & Apple Silicon arm64)
npm run build:mac

# Package for Windows (NSIS .exe installer & Portable .exe)
npm run build:win
```

Packaged installers and binaries are output to the `release/` directory.

---

## Platform Best Practices & Troubleshooting

### Why doesn't YouTube Studio automatically end the broadcast when my video finishes?
When a video finishes in **Single** or **Sequential** mode, LocalStreamer cleanly sends the RTMP `FCUnpublish` and `deleteStream` signals before closing the connection:
- **Twitch & Kick** automatically end the live stream immediately upon receiving `FCUnpublish`.
- **YouTube Live** keeps the broadcast open by default (in case your encoder disconnected accidentally). To make YouTube automatically stop and archive the stream when your video finishes:
  1. Open **[YouTube Studio](https://studio.youtube.com) → Go Live**.
  2. Under **Stream Settings**, toggle ON **"Enable Auto-stop"** (located right below *Enable Auto-start*).

### When should I use `GUARD ON` vs. `DIRECT COPY`?
- **Use `GUARD ON` (Default)** for **Single** or **Sequential** pre-recorded videos, especially short clips or videos with variable bitrates/keyframe intervals. It adds a 3-second pre-roll warmup and 3-second post-roll flush with strict 2-second IDR keyframes so zero content is clipped at the start, middle, or end.
- **Use `DIRECT COPY`** when your source MP4 files are already encoded specifically for live streaming (H.264, 2-second keyframe interval, CBR) or when running **24/7 Infinite Loop** mode where near-zero CPU usage is desired.

---

## License

MIT License — Built for 100% local, privacy-first multi-platform broadcasting.
