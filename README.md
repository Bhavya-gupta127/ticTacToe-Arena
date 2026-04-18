# Multiplayer Tic-Tac-Toe with Nakama

A production-ready, real-time multiplayer Tic-Tac-Toe game using a **server-authoritative architecture** powered by [Nakama](https://heroiclabs.com/nakama/).

**Live Demo:** [https://tic-tac-toe-arena-silk.vercel.app](https://tic-tac-toe-arena-silk.vercel.app)  
**Nakama Server:** [https://nakama.fitshake.co.in](https://nakama.fitshake.co.in)  
**Health check:** [https://nakama.fitshake.co.in/healthcheck](https://nakama.fitshake.co.in/healthcheck)

---

## Architecture

```
React Frontend (Vite + TypeScript)
        │  WebSocket (WSS) + REST (HTTPS)
        ▼
Nginx (TLS termination, reverse proxy)
        │
        ▼
Nakama 3.22 (Docker on AWS EC2 t3.micro)
        │
        ▼
PostgreSQL 14 (Docker, same host)
```

All game logic — move validation, win detection, turn management, scoring — runs exclusively on the Nakama server. The React client is a pure render layer.

### Design Decisions

| Decision | Rationale |
|----------|-----------|
| Server-authoritative match handler | Prevents cheating; single source of truth |
| Device ID auth | Frictionless onboarding — no password required |
| Zustand for state | Lightweight global state without boilerplate |
| Op-code based messaging | Clear contract between client and server |
| Grace period on disconnect | Fair play — opponent gets 15 s before forfeit |
| `localStorage` for identity | Persistent leaderboard identity across page refreshes |
| Matchmaker query always `'*'` | Allows rematch and find-next players to pair with each other |

---

## Project Structure

```
tictactoe/
├── frontend/                  # React + Vite app
│   ├── src/
│   │   ├── constants/nakama.ts        # Op codes, storage keys, timing constants
│   │   ├── types/game.ts              # Shared TypeScript types
│   │   ├── services/nakamaService.ts  # Nakama JS SDK wrapper
│   │   ├── store/gameStore.ts         # Zustand global state
│   │   └── features/
│   │       ├── auth/                  # NicknameEntry screen
│   │       ├── matchmaking/           # Matchmaking screen + socket lifecycle
│   │       ├── game/                  # GameBoard + Cell
│   │       └── result/               # ResultScreen + leaderboard
│   └── Dockerfile
├── nakama/
│   ├── src/
│   │   ├── main.ts                    # Authoritative match handler + RPCs
│   │   └── __tests__/                 # Jest test suites (76 tests)
│   ├── scripts/patch-nakama-output.js # Post-build goja compatibility patch
│   ├── tsconfig.json
│   └── package.json
├── nakama-data/modules/          # Compiled JS (gitignored, auto-generated)
├── nginx/default.conf            # Reverse proxy + TLS config
├── docker-compose.yml
└── .env.example
```

---

## Local Development Setup

### Prerequisites

- Node.js ≥ 18
- Docker & Docker Compose

### 1. Clone and install dependencies

```bash
git clone <your-repo-url>
cd tictactoe

cd frontend && npm install && cd ..
cd nakama && npm install && cd ..
```

### 2. Compile the Nakama server module

```bash
mkdir -p nakama-data/modules
cd nakama && npm run build && cd ..
# Output: nakama-data/modules/main.js
```

> **Build internals:** `npm run build` runs `tsc` then `scripts/patch-nakama-output.js`. The patch prepends an `exports` polyfill required by Nakama's goja JS runtime, which evaluates `main.js` in the global scope without a CommonJS wrapper. Do **not** skip this step or replace the compiled file manually.

### 3. Configure environment

```bash
cp .env.example .env
# Defaults work for local dev — no changes needed

cp frontend/.env.example frontend/.env.local
# Defaults point to localhost:7350 — no changes needed
```

### 4. Start Nakama + PostgreSQL

```bash
docker compose up -d
```

Nakama will be available at:
- API / WebSocket: `http://localhost:7350`
- Console (admin): `http://localhost:7351` (credentials: `admin` / `password`)

Confirm the JS module loaded correctly:
```bash
docker logs ttt-nakama | grep -E "JS runtime|tictactoe"
# Should show:
# {"level":"info","msg":"JS runtime modules loaded"}
# {"level":"info","msg":"Initialising match handler","id":"tictactoe"}
```

> **Fast matchmaking:** `docker-compose.yml` sets `--matchmaker.interval_sec 1`, reducing the default 15 s poll to ~1 s so local testing pairs players almost instantly.

### 5. Start the React dev server

```bash
cd frontend
npm run dev
# App runs at http://localhost:3000
```

### 6. Test multiplayer locally

Open `http://localhost:3000` in **two different browser profiles** (e.g., normal window + Incognito, or two separate Chrome profiles).  
Enter different nicknames and click Continue — both enter matchmaking and pair automatically.

> **Why two profiles?** The game uses `localStorage` for persistent player identity (required for leaderboard continuity). Two tabs in the same profile share the same identity and cannot be treated as separate players.

---

## Deployment

### Deployed Infrastructure

| Component | Service | Details |
|-----------|---------|---------|
| Frontend | Vercel | Auto-deploys from `main` branch |
| Nakama + PostgreSQL | AWS EC2 | `t3.micro`, `ap-south-1` (Mumbai), Docker Compose |
| TLS / Reverse proxy | Nginx + Certbot | Domain: `nakama.fitshake.co.in` |

### Backend — AWS EC2

#### 1. Launch EC2 instance

- AMI: Ubuntu 22.04 LTS
- Instance type: `t3.micro` (1 vCPU, 1 GB RAM — sufficient for development/demo)
- Region: `ap-south-1` (Mumbai)
- Security group — open inbound ports:

| Port | Protocol | Purpose |
|------|----------|---------|
| 22 | TCP | SSH |
| 80 | TCP | HTTP (redirects to HTTPS) |
| 443 | TCP | HTTPS / WSS |
| 7351 | TCP | Nakama console (**restrict to your IP in production**) |

#### 2. Connect and install dependencies

```bash
ssh -i your-key.pem ubuntu@13.201.7.143

# Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker ubuntu && newgrp docker

# Docker Compose plugin
sudo apt install docker-compose-plugin -y

# Node.js 20 (for building the Nakama module)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install nodejs -y

# Nginx + Certbot
sudo apt install nginx certbot python3-certbot-nginx -y
```

#### 3. Deploy the repo

```bash
git clone <your-repo-url> tictactoe
cd tictactoe

# Build Nakama server module
mkdir -p nakama-data/modules
cd nakama && npm install && npm run build && cd ..
```

#### 4. Configure environment

```bash
cp .env.example .env
nano .env
```

```env
NAKAMA_SERVER_KEY=<strong-random-key>
POSTGRES_PASSWORD=<strong-password>
POSTGRES_DB=nakama
POSTGRES_USER=postgres
```

#### 5. Start services

```bash
docker compose up -d postgres nakama
docker logs ttt-nakama --follow
# Wait for "Initialising match handler" before proceeding
```

#### 6. Configure TLS and Nginx

```bash
# Point nakama.fitshake.co.in → 13.201.7.143 in your DNS first, then:
sudo certbot certonly --nginx -d nakama.fitshake.co.in

sudo cp nginx/default.conf /etc/nginx/sites-available/tictactoe
sudo nano /etc/nginx/sites-available/tictactoe
# Replace `your-domain.com` with `nakama.fitshake.co.in`
# Update ssl_certificate paths:
#   /etc/letsencrypt/live/nakama.fitshake.co.in/fullchain.pem
#   /etc/letsencrypt/live/nakama.fitshake.co.in/privkey.pem

sudo ln -s /etc/nginx/sites-available/tictactoe /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

Verify: `curl https://nakama.fitshake.co.in/healthcheck` → should return `{}`

#### 7. Redeploying after code changes

```bash
cd tictactoe
git pull
cd nakama && npm run build && cd ..
docker compose restart nakama
```

---

### Frontend — Vercel

#### 1. Import the repo

- Go to [vercel.com](https://vercel.com) → New Project → import your GitHub repo
- Set **Root Directory** to `frontend`
- Framework preset: **Vite**

#### 2. Set environment variables

In Vercel → Project → Settings → Environment Variables:

| Variable | Value |
|----------|-------|
| `VITE_NAKAMA_HOST` | `nakama.fitshake.co.in` |
| `VITE_NAKAMA_PORT` | `443` |
| `VITE_NAKAMA_SERVER_KEY` | same value as `NAKAMA_SERVER_KEY` on the server |
| `VITE_NAKAMA_USE_SSL` | `true` |

#### 3. Deploy

Vercel auto-deploys on every push to `main`. To trigger manually:

```bash
npx vercel --prod
```

---

## Server Configuration

### Nginx reverse proxy (`nginx/default.conf`)

- Port 80 → 301 redirect to HTTPS
- Port 443 → TLS termination with Let's Encrypt certificates
- `/v2/*` → proxied to Nakama HTTP API (`nakama:7350`)
- `/ws` → proxied to Nakama WebSocket with upgrade headers and 24 h timeouts
- `/*` → static frontend files (for self-hosted frontend option)

### Nakama (`docker-compose.yml`)

Key flags passed to the Nakama binary:

| Flag | Value | Purpose |
|------|-------|---------|
| `--matchmaker.interval_sec` | `1` | Fast pairing in dev/demo (default is 15 s) |
| `--session.token_expiry_sec` | `86400` | 24 h sessions |
| `--runtime.js_entrypoint` | `main.js` | Entry point for the goja JS runtime |
| `--runtime.path` | `/nakama/data/modules` | Module directory (volume-mounted from `nakama-data/`) |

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
    "X": { "user_id": "...", "display_name": "ACE" },
    "O": { "user_id": "...", "display_name": "BOO" }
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
    "X": { "user_id": "...", "display_name": "ACE", "stats": { "wins": 11, "losses": 2, "draws": 1, "score": 2300, "total_time_played_seconds": 500 } },
    "O": { "user_id": "...", "display_name": "BOO", "stats": { "wins": 2, "losses": 11, "draws": 1, "score": 500, "total_time_played_seconds": 650 } }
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
| `rpc_request_rematch` | `{ "opponent_id": "..." }` | `{ "ok": true }` |

`rpc_request_rematch` sends a non-persistent notification to the opponent. The client sets a `rematchKey` in the Zustand store and advertises it as a matchmaker string property so the two players find each other quickly.

---

## Environment Variables

### Root `.env` (backend server)

| Variable | Default | Description |
|----------|---------|-------------|
| `NAKAMA_SERVER_KEY` | `defaultkey` | Nakama server key — **change in production** |
| `POSTGRES_DB` | `nakama` | PostgreSQL database name |
| `POSTGRES_USER` | `postgres` | PostgreSQL user |
| `POSTGRES_PASSWORD` | `localdb` | PostgreSQL password — **change in production** |

### `frontend/.env.local` (local dev)

| Variable | Value | Description |
|----------|-------|-------------|
| `VITE_NAKAMA_HOST` | `127.0.0.1` | Nakama server hostname |
| `VITE_NAKAMA_PORT` | `7350` | Nakama port |
| `VITE_NAKAMA_SERVER_KEY` | `defaultkey` | Must match server-side key |
| `VITE_NAKAMA_USE_SSL` | `false` | HTTP for local dev |

### Vercel environment variables (production)

| Variable | Value |
|----------|-------|
| `VITE_NAKAMA_HOST` | `nakama.fitshake.co.in` |
| `VITE_NAKAMA_PORT` | `443` |
| `VITE_NAKAMA_SERVER_KEY` | *(same as server .env)* |
| `VITE_NAKAMA_USE_SSL` | `true` |

---

## Unit Tests

The Nakama server module has a Jest test suite covering all core logic:

```bash
cd nakama
npm test
```

76 tests across 3 suites:
- **gameLogic** — board helpers, win detection, draw detection, scoring
- **matchHandlers** — matchInit, matchJoin, matchLeave, move processing, grace period, timer mode
- **rpcs** — leaderboard, player stats, rematch RPC

Tests run against the TypeScript source directly via `ts-jest` and do not require a running Nakama instance.

---

## Testing Multiplayer

### Against the live server

Open [https://tic-tac-toe-arena-silk.vercel.app](https://tic-tac-toe-arena-silk.vercel.app) in two different browser profiles (normal window + Incognito). Enter different nicknames — both players will be paired automatically within ~1–2 seconds.

### Locally

Follow the [Local Development Setup](#local-development-setup) steps above. Open `http://localhost:3000` in two different browser profiles.

### Verifying the backend directly

```bash
# Health check
curl https://nakama.fitshake.co.in/healthcheck

# Leaderboard (no auth required for this RPC)
curl -X POST https://nakama.fitshake.co.in/v2/rpc/rpc_get_leaderboard \
  -H "Content-Type: application/json" \
  -d '{"limit": 10}'
```

---

## Bonus Features Implemented

- **Leaderboard system** — persists W/L/D and score per player; displayed post-match
- **Concurrent games** — each authoritative match is fully isolated in its own handler
- **Timer mode** — 30-second per-turn countdown with auto-skip on timeout (pass `mode=timed` matchmaker property)
- **Grace period** — 15 seconds for disconnected player to rejoin before forfeit; second disconnect cleanly abandons the match without awarding a spurious draw
- **Session restore** — returning players skip the nickname screen automatically
- **Turn indicator** — animated banner and player card highlight show whose turn it is in real time
- **Rematch system** — after a game ends, players can request a rematch (targets the same opponent via matchmaker string properties) or find a new random player
- **Auto-reconnect** — WebSocket reconnects on drop and re-enters matchmaking automatically
