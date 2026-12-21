# SyncSound — Real-Time YouTube Listening Party

SyncSound lets up to **5 friends** join a private room (no accounts or login required), listen to **official YouTube** music together in real time, import public YouTube playlists, discover genre-based recommendations, and chat inside a **dynamically themed live chat** controlled by the host.

## Features

- **Private Rooms (No Login Required)** — Create a room to become host, get a cryptographic 8-character room code (`XXXX-XXXX`) and a 192-bit shareable invitation link (`/room/<inviteToken>`). Rooms are unlisted and capped at 5 participants including the host.
- **Secure Server-Enforced Host Controls** — Every participant receives an opaque session token stored hashed (`SHA-256`) in the database. All host-only actions (search, playlist import, play/pause/seek/skip, queue edits, genre changes, recommendations) are enforced on the backend via HTTP middleware and Socket.IO authorization checks.
- **Synchronized YouTube Playback** — Official YouTube IFrame Player API driven by a server-authoritative playback clock (`status`, `positionSec`, `updatedAtMs`, monotonic `version`) with client RTT clock-offset estimation, late-joiner sync, buffering indicators, and autoplay-unlock handling.
- **YouTube Data API v3 Integration** — Backend-only `YOUTUBE_API_KEY` powers video search (with durations & embeddability checks), paginated playlist imports (filtering deleted/private/unavailable videos), and curated genre-based top-5 recommendations with database caching.
- **10 Dynamic Chat Themes** — Host picks from `Romantic`, `Chill`, `Hip-Hop`, `Pop`, `Rock`, `EDM`, `Classical`, `Sad`, `Lo-fi`, and `Party`. Every connected participant's live chat and room ambiance update automatically in real time.
- **Persistent Storage** — Uses Node.js 24's built-in SQLite (`node:sqlite`, persisted to `server/data/syncsound.sqlite`) out of the box with zero external setup, and includes full PostgreSQL/Supabase support when `DATABASE_URL` is configured.

## Quick Start

### 1. Install Dependencies

```bash
npm run install:all
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Add your **YouTube Data API v3** key (kept strictly on the backend):

```env
YOUTUBE_API_KEY=your_real_youtube_data_api_v3_key
```

> **Note:** Room creation, joining, live chat, dynamic genre themes, and playback synchronization all work immediately without a YouTube key. Search, playlist import, and live recommendations require a valid `YOUTUBE_API_KEY` and clearly display a setup banner when unconfigured.

#### Using PostgreSQL / Supabase (Optional)

1. Run [`server/src/db/schema.postgres.sql`](server/src/db/schema.postgres.sql) in your database.
2. Set `DATABASE_URL=postgres://user:pass@host:5432/db` in `.env`.

### 3. Run in Development

Start the backend (`http://localhost:3001`) and frontend (`http://localhost:5173`) in separate terminals:

```bash
npm run dev:server
```

```bash
npm run dev:client
```

### 4. Run Backend Integration Tests

```bash
npm test
```

### 5. Build & Serve Production Bundle

```bash
npm run build
npm start
```

The Express server automatically serves the built `client/dist` bundle alongside `/api` and `/socket.io` on `PORT` (default `3001`).

## Architecture Overview

See the detailed architecture document and folder breakdown:

- `server/src/db/` — Database adapter (`sqlite.js`, `postgres.js`, `schema.postgres.sql`)
- `server/src/services/youtubeService.js` — Backend-only YouTube Data API v3 search, batched `videos.list` enrichment, and paginated playlist import
- `server/src/services/recommendations.js` — Structured genre query profiles, metadata scoring, and queue deduplication
- `server/src/services/roomService.js` — Server-authoritative room, participant, queue, playback, auto-advance timer, and chat engine
- `server/src/socket/handlers.js` — Socket.IO real-time hub with host RBAC and clock sync
- `client/src/hooks/useYouTubePlayer.js` — Official YouTube IFrame Player API wrapper with drift correction
- `client/src/index.css` — Modern dark UI + 10 dynamic `[data-genre="..."]` theme definitions
