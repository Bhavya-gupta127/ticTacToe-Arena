# Multiplayer Tic-Tac-Toe with Nakama

A production-ready, real-time multiplayer Tic-Tac-Toe game using a **server-authoritative architecture** powered by [Nakama](https://heroiclabs.com/nakama/).

**Live Demo:** `https://your-deployed-url.com`  
**Nakama Server:** `https://your-nakama-server.com`

---

## Architecture

```
React Frontend (Vite + TypeScript)
        │  WebSocket (WSS) + REST (HTTPS)
        ▼
Nakama Server (Docker, cloud-hosted)
        │
        ▼
PostgreSQL Database
```

All game logic — move validation, win detection, turn management, scoring — runs exclusively on the Nakama server. The React client is a pure render layer.

### Design Decisions

| Decision | Rationale |
|----------|-----------|
| Server-authoritative match handler | Prevents cheating; single source of truth |
| Device ID auth | Frictionless onboarding — no password required |
| Zustand for state | Lightweight global state without boilerplate |
| Op-code based messaging | Clear contract between client and server |
| Grace period on disconnect | Fair play — opponent gets 15 s to reconnect |

---

## Project Structure

```
tictactoe/
├── frontend/                  # React + Vite app
│   ├── src/
│   │   ├── constants/nakama.ts   # Op codes, storage keys
│   │   ├── types/game.ts         # Shared TypeScript types
│   │   ├── services/nakamaService.ts  # Nakama JS SDK wrapper
│   │   ├── store/gameStore.ts    # Zustand global state
│   │   └── features/
│   │       ├── auth/             # NicknameEntry screen
│   │       ├── matchmaking/      # Matchmaking screen
│   │       ├── game/             # GameBoard + Cell
│   │       └── result/           # ResultScreen + leaderboard
│   └── Dockerfile
├── nakama/
│   └── src/main.ts               # Authoritative match handler + RPCs
├── nakama-data/modules/          # Compiled JS (gitignored, auto-generated)
├── docker-compose.yml
├── nginx/default.conf
└── .env.example
```

---

## Local Development Setup

### Prerequisites

- Node.js ≥ 18
- Docker & Docker Compose
- (Optional) `npm` globally installed

### 1. Clone and install dependencies

```bash
git clone <your-repo-url>
cd tictactoe

# Install frontend dependencies
cd frontend && npm install && cd ..

# Install Nakama module dependencies (for TypeScript types)
cd nakama && npm install && cd ..
```

### 2. Compile the Nakama server module

```bash
mkdir -p nakama-data/modules
cd nakama && npm run build && cd ..
# Compiled JS appears in nakama-data/modules/main.js
```

### 3. Configure environment

```bash
cp .env.example .env
# Edit .env if you need non-default values (defaults work for local dev)

cp frontend/.env.example frontend/.env.local
# Defaults point to localhost:7350
```

### 4. Start Nakama + PostgreSQL

```bash
docker compose up -d
```

Nakama will be available at:
- API / WebSocket: `http://localhost:7350`
- Console (admin): `http://localhost:7351` (credentials: `admin` / `password`)

### 5. Start the React dev server

```bash
cd frontend
npm run dev
# App runs at http://localhost:3000
```

### 6. Test multiplayer locally

Open **two browser tabs** at `http://localhost:3000`.  
Enter different nicknames in each tab and click Continue → both will enter matchmaking and be paired automatically.

---

## Op Code Reference

| Op Code | Direction | Payload | Description |
|---------|-----------|---------|-------------|
| `1` | Client → Server | `{ "position": 0-8 }` | Submit a move |
| `2` | Server → Client | `GameStatePayload` | Board state broadcast |
| `3` | Server → Client | `MatchOverPayload` | Match completed |
| `4` | Server → Client | `{ "error": string }` | Move rejected |
| `5` | Server → Client | `{ "grace_seconds": number }` | Opponent disconnected |
| `6` | Server → Client | `{ "timer_remaining": number }` | Turn timer tick (timed mode) |

### GameStatePayload (op 2)

```json
{
  "board": [null, "X", null, "O", null, null, null, "X", "O"],
  "active_turn": "<user_id>",
  "players": {
    "X": { "userId": "...", "displayName": "ACE" },
    "O": { "userId": "...", "displayName": "BOO" }
  },
  "status": "in_progress",
  "move_count": 4,
  "timer_remaining": 28
}
```

### MatchOverPayload (op 3)

```json
{
  "result": "win",
  "winner_id": "<user_id>",
  "points_gained": 200,
  "players": {
    "X": { "userId": "...", "displayName": "ACE", "stats": { "wins": 11, "losses": 2, "draws": 1, "score": 2300, "total_time_played_seconds": 500 } },
    "O": { "userId": "...", "displayName": "BOO", "stats": { "wins": 2, "losses": 11, "draws": 1, "score": 500, "total_time_played_seconds": 650 } }
  },
  "match_duration_seconds": 47
}
```

---

## Storage Schema

**Collection:** `player_stats` | **Key:** `stats`

```json
{
  "wins": 10,
  "losses": 2,
  "draws": 1,
  "score": 2100,
  "total_time_played_seconds": 480
}
```

**Leaderboard ID:** `global_score` — sorted descending by score, no reset.

---

## RPC Endpoints

| RPC | Payload | Response |
|-----|---------|----------|
| `rpc_get_leaderboard` | `{ "limit": 20 }` | `{ "records": [...] }` |
| `rpc_get_player_stats` | `{ "user_id": "..." }` | `{ "stats": {...} }` |

---

## Deployment

### 1. Provision a cloud server

Recommended: DigitalOcean Droplet, AWS EC2, GCP Compute Engine (2 vCPU, 2 GB RAM minimum).

Install Docker and Docker Compose on the server.

### 2. Set up DNS

Point your domain (e.g., `nakama.yourdomain.com`) to the server IP.

### 3. Configure TLS with Certbot

```bash
sudo apt install certbot
sudo certbot certonly --standalone -d nakama.yourdomain.com
# Certificates placed in /etc/letsencrypt/live/nakama.yourdomain.com/
```

### 4. Deploy Nakama

```bash
# On the server
git clone <repo> && cd tictactoe
cp .env.example .env
# Edit .env — set strong POSTGRES_PASSWORD and NAKAMA_SERVER_KEY
nano .env

# Compile server module
cd nakama && npm install && npm run build && cd ..

# Start services
docker compose up -d
```

### 5. Configure Nginx as TLS reverse proxy

```bash
sudo apt install nginx
sudo cp nginx/default.conf /etc/nginx/sites-available/tictactoe
# Edit the file: replace domain, update ssl_certificate paths
sudo ln -s /etc/nginx/sites-available/tictactoe /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### 6. Deploy frontend to Vercel / Netlify

```bash
cd frontend
# Set environment variables in the hosting dashboard:
# VITE_NAKAMA_HOST=nakama.yourdomain.com
# VITE_NAKAMA_PORT=443
# VITE_NAKAMA_SERVER_KEY=<your-server-key>
# VITE_NAKAMA_USE_SSL=true

npm run build
# Upload dist/ or connect the repo to Vercel/Netlify
```

---

## Environment Variables

### Root `.env`

| Variable | Default | Description |
|----------|---------|-------------|
| `NAKAMA_SERVER_KEY` | `defaultkey` | Nakama server key — **change in production** |
| `POSTGRES_DB` | `nakama` | PostgreSQL database name |
| `POSTGRES_USER` | `postgres` | PostgreSQL user |
| `POSTGRES_PASSWORD` | `localdb` | PostgreSQL password — **change in production** |

### `frontend/.env.local`

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_NAKAMA_HOST` | `127.0.0.1` | Nakama server hostname |
| `VITE_NAKAMA_PORT` | `7350` | Nakama port (443 in production with TLS) |
| `VITE_NAKAMA_SERVER_KEY` | `defaultkey` | Must match server-side key |
| `VITE_NAKAMA_USE_SSL` | `false` | Set `true` in production |

---

## Bonus Features Implemented

- **Leaderboard system** — persists W/L/D and score per player; displayed post-match
- **Concurrent games** — each authoritative match is fully isolated in its own handler
- **Timer mode** — 30-second per-turn countdown with auto-skip on timeout (pass `mode=timed` matchmaker property)
- **Grace period** — 15 seconds for disconnected player to rejoin before forfeit
- **Session restore** — returning players skip the nickname screen automatically
