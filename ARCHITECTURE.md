# Architecture — Multiplayer Tic-Tac-Toe

## Overview

The system uses a **server-authoritative** design. All game logic runs on the Nakama server; the React frontend is a pure render layer that sends inputs and displays whatever the server broadcasts.

```
┌──────────────────────────────────┐
│  Browser (React + Vite + TS)     │
│  • Zustand store (UI state)      │
│  • nakamaService.ts (SDK calls)  │
└────────────┬─────────────────────┘
             │  WebSocket (real-time)
             │  REST (auth, RPC)
             ▼
┌──────────────────────────────────┐
│  Nakama 3.22 (Docker)            │
│  • matchmaker                    │
│  • authoritative match handler   │
│  • storage, leaderboard, RPCs    │
└────────────┬─────────────────────┘
             │  SQL
             ▼
┌──────────────────────────────────┐
│  PostgreSQL 14                   │
└──────────────────────────────────┘
```

---

## Frontend

### Screen flow

```
'auth'  →  'matchmaking'  →  'game'  →  'result'
                ↑                           │
                └───────────────────────────┘
                    (rematch / find-new)
```

`App.tsx` renders the active screen based on `screen` in the Zustand store. Screen transitions are driven by server events, never by timers or local logic.

### Zustand store (`store/gameStore.ts`)

Single global store. Slices:

| Slice | Fields |
|-------|--------|
| Navigation | `screen` |
| Auth | `session`, `nickname` |
| Socket | `socket` |
| Matchmaking | `matchmakerTicket`, `rematchKey` |
| Active match | `matchId`, `board`, `players`, `mySymbol`, `activeTurn`, `gameStatus`, `moveCount`, `timerRemaining` |
| Result | `matchResult`, `pointsGained`, `myStats`, `opponentStats`, `matchDurationSeconds`, `resultPlayers` |
| UX | `errorMessage`, `graceCountdown` |

Two complex actions:

- `applyServerState(GameStatePayload)` — merges a full board snapshot from op 2
- `applyMatchOver(MatchOverPayload, myUserId)` — splits result payload into "me" / "opponent" stats and transitions to `'result'`

### `nakamaService.ts`

Thin wrapper around the Nakama JS SDK:

- `getOrCreateSession()` — device-ID auth backed by `localStorage`; falls back to creating a new device ID on first visit
- `createSocket()` — factory for a Nakama `Socket` instance
- `encodePayload` / `decodeMatchData` — JSON encode/decode for match messages

**Identity persistence:** `localStorage` stores `device_id`, the serialized `session` object, and `nickname`. This gives each browser profile a stable identity across page refreshes — required so leaderboard records accumulate on the same account. Two tabs in the same profile share storage and therefore share identity; use two different browser profiles to simulate two players locally.

### `features/matchmaking/Matchmaking.tsx`

Handles the full socket lifecycle during matchmaking:

1. Creates a `Socket` and stores it in Zustand before `connect()` resolves, so React StrictMode's second effect invocation finds the existing socket and skips creation.
2. A `connectingRef` holds the in-flight `connect()` promise; any re-entrant call awaits it before calling `addMatchmaker`.
3. `matchmakerAddedRef` prevents two matchmaker tickets from being added in StrictMode dev mode.
4. `ondisconnect` reconnects after 2 s and re-enters matchmaking.
5. Matchmaker query is always `'*'`. If a `rematchKey` exists it is advertised as a string property (`{ rematch: key }`) so the opponent's rematch query can target this player, while this player remains open to any match.

### Constants (`constants/nakama.ts`)

All op codes, storage keys, leaderboard IDs, point values, and timing constants are defined once here and shared across all frontend modules. Server-side constants in `nakama/src/main.ts` must be kept in sync manually.

---

## Nakama Server Module (`nakama/src/main.ts`)

A single TypeScript file compiled to CommonJS JS and loaded by Nakama's goja JavaScript runtime.

### goja compatibility constraints

Nakama's goja runtime evaluates `main.js` in the **global scope** — it is not wrapped in a CommonJS module function. Two consequences:

1. **`exports` is undefined.** TypeScript's CommonJS emit starts with `Object.defineProperty(exports, "__esModule", ...)`, which throws `ReferenceError` in goja. The post-build script (`scripts/patch-nakama-output.js`) prepends:
   ```js
   var exports = (typeof exports !== "undefined") ? exports : {};
   ```
   This is a no-op in Node.js (test environment) and defines a safe empty object in goja.

2. **Match handler functions must be global identifiers.** `initializer.registerMatch()` resolves handler names as global identifiers at runtime. If TypeScript rewrites `matchInit` to `exports.matchInit` (which happens with `export const matchInit = function(...)`), the name lookup fails with *"function literal found: javascript functions cannot be inlined"*. Fix: declare handlers with plain `const` and export them via a named export group at the bottom of the file (`export { matchInit, ... }`), which does not rewrite internal references.

### Match lifecycle

```
matchInit       → initialise MatchState (waiting, empty board)
matchJoinAttempt→ always allow (auth happens at session level)
matchJoin (×2)  → assign symbols X/O, broadcast first UPDATE_STATE
                  → status transitions waiting → in_progress
matchLoop       → called TICK_RATE (5) times/second
  • process incoming MOVE messages
  • run grace-period countdown if a player disconnected
  • run turn timer in timed mode
  • broadcast UPDATE_STATE after any state change
  • call finalizeMatch() on win/draw/grace-expiry, then return null
matchLeave      → record disconnectedUserId; loop handles grace
```

### `MatchState` fields

| Field | Purpose |
|-------|---------|
| `board` | 9-cell array of `'X' \| 'O' \| null` |
| `symbolMap` | `userId → 'X' \| 'O'` |
| `players` | `{ X: PlayerInfo, O: PlayerInfo }` |
| `presences` | Live presence map; used to detect disconnection |
| `activeTurn` | userId of the player whose turn it is |
| `moveCount` | Total moves played (0–9) |
| `status` | `'waiting' \| 'in_progress' \| 'finished'` |
| `winner` | userId of winner, `''` for draw |
| `startedAt` | `Date.now()` ms when match started |
| `disconnectedUserId` | Set in `matchLeave`; cleared if player returns |
| `disconnectedTick` | `tickCount` when disconnect was first detected |
| `tickCount` | Incremented every `matchLoop` call |
| `mode` | `'classic' \| 'timed'` (set from matchmaker label) |
| `turnTicksRemaining` | Countdown for timed mode (resets on each move) |

### Move processing (inside `matchLoop`)

1. Decode JSON payload; validate `position` is 0–8.
2. Check it is the sender's turn.
3. Check the cell is empty.
4. Place the symbol; increment `moveCount`; reset turn timer.
5. Check for winner via `checkWinner()` (8 fixed win-lines).
6. Check for draw via `isDraw()` (all cells filled).
7. If game over → `finalizeMatch()` → `return null` (terminates match).
8. Swap `activeTurn`; broadcast `UPDATE_STATE`.

### Grace period

When `matchLeave` fires, `disconnectedUserId` and `disconnectedTick` are recorded. Each subsequent `matchLoop` tick checks:

- If the disconnected player's presence has returned → clear grace state, resume.
- If `tickCount - disconnectedTick >= GRACE_TICKS (75)` → the connected player wins by forfeit → `finalizeMatch()` → `return null`.
- Otherwise → broadcast `OPPONENT_DISCONNECTED` with `grace_seconds` remaining.

`GRACE_TICKS = 75` at `TICK_RATE = 5` gives a 15-second window.

### Timed mode

Activated by a matchmaker label property `mode=timed`. Each tick decrements `turnTicksRemaining`. On expiry the active player's turn is auto-skipped (move-count incremented without placing a symbol, turn swapped). `TIMER_TICK` (op 6) is broadcast every tick with the remaining seconds.

### Scoring and persistence (`finalizeMatch`)

Called once per match, always from inside `matchLoop` before returning `null`.

1. Compute duration (`Date.now() - startedAt`).
2. Read each player's `PlayerStats` from `player_stats` storage collection.
3. Add wins/losses/draws and points (win: 200, draw: 50, loss: 0).
4. Write updated stats back to storage.
5. Update `global_score` leaderboard.
6. Broadcast `MATCH_OVER` (op 3) to both players.

### RPCs

| Function | ID | Purpose |
|----------|----|---------|
| `rpcGetLeaderboard` | `rpc_get_leaderboard` | Returns top-N records from `global_score` leaderboard |
| `rpcGetPlayerStats` | `rpc_get_player_stats` | Returns stats object for a given `user_id` |
| `rpcRequestRematch` | `rpc_request_rematch` | Sends a non-persistent notification to `opponent_id` |

### `InitModule`

Registers:
- The `tictactoe` authoritative match handler (all five callbacks)
- The three RPC functions
- Creates the `global_score` leaderboard (descending, no authoritative override, no reset)

---

## Build Pipeline

```
nakama/src/main.ts
        │
        │  tsc (tsconfig.json → commonjs, target ES5)
        ▼
nakama-data/modules/main.js   (raw CommonJS output)
        │
        │  scripts/patch-nakama-output.js
        ▼
nakama-data/modules/main.js   (with exports polyfill prepended)
        │
        │  docker volume mount → Nakama container
        ▼
goja runtime loads main.js, calls InitModule
```

Run the full pipeline: `cd nakama && npm run build`

---

## Data Flow — Full Match Sequence

```
Player A                    Nakama Server                   Player B
─────────────────────────────────────────────────────────────────────
deviceAuth() ─────────────────────────────────────────────────────►
◄────────────────────────── session token ─────────────────────────

connect(session) ──────────────────────────────────────────────────►
addMatchmaker('*') ─────────────────────────────────────────────────►

                                                 connect(session) ◄──
                                              addMatchmaker('*') ◄──

                 [matchmaker pairs A + B]
                 matchInit() → MatchState{waiting}
                 matchJoin(A) → symbolMap{A→X}, status→in_progress
                 matchJoin(B) → players{X,O} set
                 broadcast UPDATE_STATE ──────────────────────────►◄

Player A sees board,                            Player B sees board,
their turn (X)                                  waiting (O)

sendMatchState(MOVE, {position:4}) ────────────►
                 matchLoop processes:
                 board[4]='X', checkWinner=null
                 activeTurn → B
                 broadcast UPDATE_STATE ──────────────────────────►◄

                            …game continues…

                 board filled, isDraw()=true
                 finalizeMatch(draw)
                   readStats, write+50pts each
                   broadcast MATCH_OVER ────────────────────────►◄
                 return null  (match terminates)

Player A → ResultScreen                         Player B → ResultScreen

[either player requests rematch]
rpc_request_rematch({opponent_id: B}) ──────────►
                 nk.notificationsSend to B
Player A enters matchmaking with rematchKey prop
                                                 B receives notification
                                                 B enters matchmaking with rematchKey prop
                 [matchmaker pairs A+B again]
```

---

## Deployment Architecture

```
Internet
   │
   ▼
Nginx (TLS termination, 443)
   │  /api/*  →  proxy_pass http://nakama:7350
   │  /*      →  serve React static files (dist/)
   │
   ▼
Docker network (ttt-net)
   ├── ttt-nakama   heroiclabs/nakama:3.22.0   ports 7349-7351
   └── ttt-postgres postgres:14-alpine         internal only
```

In production the frontend is typically deployed to a CDN (Vercel/Netlify) and Nakama is cloud-hosted with TLS via Nginx or a managed load balancer. The `docker-compose.yml` frontend service is commented out; it is only used for fully self-hosted deployments.

---

## Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| Server-authoritative match loop | Prevents cheating; Nakama handles synchronisation |
| `localStorage` for identity | Persistent leaderboard identity across refreshes; each browser profile = one player |
| Zustand (not Redux/Context) | Minimal boilerplate, synchronous reads via `getState()` needed in async event handlers |
| Op-code messaging (not GraphQL/REST) | Sub-100 ms round trips via existing WebSocket; no extra infrastructure |
| `export { }` group instead of `export const` | Keeps internal TypeScript references as bare identifiers, compatible with goja's global-scope evaluation |
| Grace period `return null` (not `return { state }`) | Returning `null` from `matchLoop` terminates the match cleanly in Nakama; returning state keeps it alive indefinitely |
| Matchmaker query always `'*'` | Allows rematch and find-next players to pair with each other; rematch preference is advisory via advertised string property, not exclusive |
