# ClipShot

**Turn YouTube videos and live streams into edited, subtitled viral clips — 100% free, with zero watermarks.**

![ClipShot Home](public/screenshots/home.png)

ClipShot analyzes any YouTube VOD, Short, or Live Stream URL, scores the highest-engagement segments using **YouTube Most Replayed retention heatmaps**, **YouTube Data API v3 comment timestamp traffic**, **live chat burst velocity**, and **transcript hook heuristics**, and lets you preview, customize, and export crisp **1080p / 720p MP4** clips with burned-in kinetic subtitles or standalone `.SRT` / `.VTT` / `.ASS` subtitle files.

---

## Features

- **Multi-Signal Viral Clip Detection**
  - Mines YouTube's `Most Replayed` retention curve (`MARKER_TYPE_HEATMAP` / `heatMarkerRenderer`).
  - Extracts upvoted viewer timestamp clusters from YouTube Data API v3 `commentThreads`.
  - Scores transcript hooks, speech cadence (words/sec), and snaps cuts cleanly to sentence boundaries.
  - Supports `30s Shorts`, `50s Mid`, and `75s Deep` target clip lengths.
- **YouTube Live Stream Support**
  - Accepts `/live/<id>` and `@handle/live` channel links.
  - Polls YouTube Data API v3 `liveStreamingDetails` and `liveChat/messages` for concurrent viewer counts, chat velocity (msgs/min), hype keyword spikes, and 1-click **45s Live Moment Capture**.
- **60fps Studio Preview & Multi-Audio Dub Switching**
  - Synced YouTube IFrame Player viewport in **9:16** (`Center Crop` or `Split Blur`), **1:1 Square**, and **16:9 Wide**.
  - Switch between **creator-uploaded dubbed audio tracks** (`Audio: English (Original)`, `Hindi (Dub)`, `Spanish (Dub)`, etc.) in both live preview (`/api/audio-stream`) and final MP4 export.
- **Kinetic Subtitle Studio & Inline Editor**
  - Switch between all creator-uploaded and auto-generated YouTube subtitle tracks (`/api/transcript`) with zero-width cleanup and non-overlapping cue alignment.
  - 4 visual presets: **Kinetic Punch**, **Broadcast Lower**, **Editorial Serif**, and **Mono Telemetry**, with live vertical position, font scale, color swatches, uppercase toggle, and inline cue text editing.
- **100% Free Local 1080p / 720p FFmpeg Export**
  - Async background FFmpeg render queue (`/api/export`) with live progress polling (no HTTP timeouts).
  - Downloads exact `[start, end]` segments via `yt-dlp --download-sections`, renders `1080p` or `720p` MP4 with `ffmpeg-static`, normalizes audio loudness, and burns in `.ASS` word-highlighted subtitles — or downloads `.SRT`, `.VTT`, and `.ASS` directly.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack, JavaScript) + React 19
- **Styling & Motion**: Tailwind CSS v4, Framer Motion, Lucide Icons
- **YouTube & Media Pipeline**: YouTube Data API v3, YouTube IFrame Player API, `youtubei.js`, `yt-dlp`, `ffmpeg-static`

---

## Getting Started

### Prerequisites

- **Node.js** `20+` (tested on `v22.19.0`)
- **yt-dlp** (`2026+` recommended) available in your system `PATH` for MP4 clip & dubbed audio export:
  ```bash
  python -m pip install -U yt-dlp
  ```

### Installation

1. **Clone and install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and add your free Google Cloud **YouTube Data API v3** key:
   ```bash
   cp .env.example .env
   ```
   ```env
   YOUTUBE_API_KEY=your_youtube_data_api_v3_key
   NEXT_PUBLIC_GITHUB_URL=https://github.com/your-username/clipshot
   ```

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) (and [http://localhost:3000/docs](http://localhost:3000/docs) for in-app documentation).

---

## API Routes

| Route | Method | Purpose |
| :--- | :--- | :--- |
| `/api/analyze` | `POST` | Parses VOD/Live URL, extracts heatmap, comments, chapters, audio tracks, captions, and ranked clips. |
| `/api/transcript` | `POST` | Loads or switches YouTube subtitle tracks (`json3` / XML) in any available language. |
| `/api/audio-stream` | `GET` | Streams a creator-uploaded dubbed audio track with HTTP `Range` support for live preview sync. |
| `/api/live-pulse` | `GET` | Polls concurrent viewers and live chat velocity/hype spikes via YouTube Data API v3. |
| `/api/trending` | `GET` | Fetches YouTube Trending (`chart=mostPopular`) feed or curated studio demos. |
| `/api/export` | `POST` / `GET` | Exports `.srt`/`.vtt`/`.ass` directly or runs background `1080p`/`720p` FFmpeg MP4 render jobs with progress polling. |
