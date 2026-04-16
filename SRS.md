# Software Requirements Specification (SRS)
## Multiplayer Tic-Tac-Toe Game with Nakama Backend

**Version:** 1.0  
**Date:** 2026-04-12  
**Type:** Full-Stack Assignment  
**Frontend Stack:** React (Web)

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [Overall Description](#2-overall-description)
3. [System Architecture](#3-system-architecture)
4. [Functional Requirements](#4-functional-requirements)
5. [Non-Functional Requirements](#5-non-functional-requirements)
6. [UI/UX Requirements](#6-uiux-requirements)
7. [API and Server Requirements](#7-api-and-server-requirements)
8. [Data Models](#8-data-models)
9. [Nakama-Specific Requirements](#9-nakama-specific-requirements)
10. [Deployment Requirements](#10-deployment-requirements)
11. [Optional / Bonus Features](#11-optional--bonus-features)
12. [Deliverables Checklist](#12-deliverables-checklist)
13. [Constraints and Assumptions](#13-constraints-and-assumptions)
14. [Glossary](#14-glossary)

---

## 1. Introduction

### 1.1 Purpose

This document defines the complete software requirements for a production-ready, real-time multiplayer Tic-Tac-Toe game. The system employs a **server-authoritative architecture** using **Nakama** as the game backend, ensuring all game logic is validated and managed server-side to prevent cheating and ensure fair play.

### 1.2 Scope

The system comprises:
- A **React web frontend** for player interaction
- A **Nakama game server** handling matchmaking, game state, and leaderboards
- A **cloud-deployed backend** with public accessibility

### 1.3 Intended Audience

- Developers implementing the system
- Technical reviewers evaluating the assignment
- DevOps engineers handling deployment

### 1.4 Definitions and Acronyms

| Term | Definition |
|------|------------|
| Nakama | Open-source game server by Heroic Labs |
| SRS | Software Requirements Specification |
| Authoritative Server | Server that holds the single source of truth for game state |
| Match | A single game session between two players |
| Matchmaking | Automated process of pairing players together |
| RPC | Remote Procedure Call — Nakama's server-side callable functions |
| Socket | WebSocket connection for real-time communication |

---

## 2. Overall Description

### 2.1 Product Perspective

The game is a networked, real-time, two-player Tic-Tac-Toe application. React clients connect to a centrally deployed Nakama server. All game logic — move validation, win detection, turn management — executes on the server. The client only renders state and sends player input.

```
┌──────────────────┐        WebSocket / HTTP        ┌────────────────────┐
│  React Client A  │ ◄────────────────────────────► │                    │
│   (Browser)      │                                 │   Nakama Server    │
│                  │                                 │   (Cloud-hosted)   │
├──────────────────┤                                 │                    │
│  React Client B  │ ◄────────────────────────────► │  ┌──────────────┐  │
│   (Browser)      │                                 │  │  PostgreSQL  │  │
└──────────────────┘                                 │  └──────────────┘  │
                                                     └────────────────────┘
```

### 2.2 Product Functions (Summary)

- Player authentication via nickname / device ID
- Automatic matchmaking or manual room joining
- Real-time, server-authoritative Tic-Tac-Toe gameplay
- Live game state broadcast to both players
- Win / draw detection and result announcement
- Persistent leaderboard with global rankings *(bonus)*
- Turn timers with auto-forfeit *(bonus)*

### 2.3 User Classes

| User Class | Description |
|------------|-------------|
| Anonymous Player | Enters a nickname; no persistent account required |
| Returning Player | Recognized via stored device ID; session auto-restored |
| Spectator *(optional)* | Watches an ongoing match without interacting |

### 2.4 Technology Stack

| Component | Technology |
|-----------|------------|
| Frontend | React (TypeScript), Vite build tool |
| State Management | React Context API or Zustand |
| Nakama Client SDK | `@heroiclabs/nakama-js` |
| Styling | CSS Modules / Tailwind CSS |
| Backend | Nakama Server (TypeScript runtime) |
| Database | PostgreSQL (bundled with Nakama) |
| Hosting — Backend | AWS / GCP / Azure / DigitalOcean |
| Hosting — Frontend | Vercel / Netlify / GitHub Pages |
| Protocol | HTTPS (REST), WSS (WebSocket) |

---

## 3. System Architecture

### 3.1 Architecture Overview

The system follows a **server-authoritative, event-driven** architecture:

```
React UI Action ──► Nakama JS Client ──► [WSS] ──►  Nakama Match Handler
                                                            │
                    React State Update  ◄───────────── State Broadcast
                    (re-render both clients simultaneously)
```

### 3.2 Component Breakdown

#### 3.2.1 React Frontend
- **Pages/Screens:** NicknameEntry, Matchmaking, GameBoard, ResultScreen
- **Hooks:** `useNakama` (connection management), `useMatch` (game state), `useLeaderboard`
- **Services:** `nakamaService.ts` — wraps all Nakama JS SDK calls
- Sends player moves as match data messages (op codes)
- Listens for state updates via WebSocket and re-renders accordingly

#### 3.2.2 Nakama Server
- **Authentication module** — device ID auth
- **Matchmaker** — queues players and creates matches
- **Match Handler (authoritative)** — runs game loop, validates moves, detects wins
- **Storage Engine** — persists leaderboard and player stats
- **Leaderboard API** — global ranking system

#### 3.2.3 Database (PostgreSQL)
- Player profiles and stats
- Match history
- Leaderboard records (managed by Nakama)

---

## 4. Functional Requirements

### 4.1 Authentication & Player Identity

| ID | Requirement |
|----|-------------|
| FR-AUTH-01 | The system shall prompt the player to enter a nickname on first launch via a modal dialog. |
| FR-AUTH-02 | The React app shall authenticate with Nakama using **Device ID authentication** (UUID generated and stored in `localStorage`). |
| FR-AUTH-03 | After authentication, the app shall call Nakama's `updateAccount` to set the player's display name to the entered nickname. |
| FR-AUTH-04 | The session token returned by Nakama shall be stored in `localStorage` and reused on subsequent visits to avoid re-authentication. |
| FR-AUTH-05 | If the stored session is expired, the app shall silently re-authenticate with the stored device ID before proceeding. |
| FR-AUTH-06 | The player's nickname shall be displayed throughout the game session (game board header, result screen). |

**UI Reference:** Screen 1 — "Who are you?" dialog with a Nickname text field and Continue button.

---

### 4.2 Matchmaking System

| ID | Requirement |
|----|-------------|
| FR-MM-01 | The React app shall call Nakama's matchmaker `addMatchmaker` with `minCount: 2`, `maxCount: 2` when the player initiates a game. |
| FR-MM-02 | The app shall display a "Finding a random player…" loading screen with estimated wait time while in the matchmaker queue. |
| FR-MM-03 | The app shall provide a "Cancel" button that calls `removeMatchmaker` and returns the player to the main menu. |
| FR-MM-04 | On receiving the `matchmakerMatched` socket event, the app shall automatically join the created authoritative match using the provided match token. |
| FR-MM-05 | If no match is found within 60 seconds, the app shall notify the player and offer options to retry or exit. |
| FR-MM-06 | Each match shall be fully isolated — events in one match shall never affect another concurrent match session. |

**UI Reference:** Screen 2 — "Finding a random player… It usually takes 20 seconds." with a Cancel button.

---

### 4.3 Game Session — Server-Authoritative Logic

| ID | Requirement |
|----|-------------|
| FR-GAME-01 | All game state (board positions, current turn, move history) shall be stored and managed exclusively by the Nakama authoritative match handler. |
| FR-GAME-02 | At match start (`MatchInit`), the server shall randomly assign one player as "X" and the other as "O" and immediately broadcast the initial state. |
| FR-GAME-03 | The server shall maintain a `activeTurn` field (player user ID); only messages from that player for op code `1` (move) shall be processed. |
| FR-GAME-04 | On receiving a move message, the server shall validate: (a) it is that player's turn, (b) the target cell index (0–8) is unoccupied, (c) the game status is `"in_progress"`. |
| FR-GAME-05 | If the move is invalid, the server shall send an error message (op code `4`) only to the submitting client; the game state shall remain unchanged. |
| FR-GAME-06 | If the move is valid, the server shall update the board array, switch `activeTurn`, and broadcast the full updated game state (op code `2`) to all match presences. |
| FR-GAME-07 | After each valid move, the server shall evaluate all 8 winning lines. If a winner is found, or if all 9 cells are filled with no winner (draw), the server shall transition status to `"finished"`. |
| FR-GAME-08 | On match completion, the server shall broadcast a result message (op code `3`) containing `result` (`"win"/"draw"/"lose"` per recipient), `winner_id`, and updated stats. |
| FR-GAME-09 | The React client shall **never** compute or apply game state changes locally; it shall only render the state received from the server. |
| FR-GAME-10 | On player disconnection (`MatchLeave`), the server shall start a 15-second grace timer. If the player does not rejoin, the opponent is declared winner and the match ends. |

---

### 4.4 Game Board & Turn Management

| ID | Requirement |
|----|-------------|
| FR-BOARD-01 | The React component shall render a 3×3 grid of `<button>` elements, each mapped to a cell index 0–8. |
| FR-BOARD-02 | The local player's symbol (X or O) shall be displayed as assigned by the server; the opponent's symbol shall be the other. |
| FR-BOARD-03 | The game header shall display both players' nicknames: local player with "(you)" label, opponent with "(opp)" label. |
| FR-BOARD-04 | A turn indicator label shall update in real-time to reflect whose turn it is (e.g., "O Turn" or "X Turn"). |
| FR-BOARD-05 | Occupied cells shall be rendered with the placed symbol and have `pointer-events: none` (non-interactive). |
| FR-BOARD-06 | When it is not the local player's turn, all empty cells shall also be non-interactive (disabled state). |
| FR-BOARD-07 | Clicking an empty cell during the local player's turn shall dispatch op code `1` with `{ "position": cellIndex }` via the Nakama socket. |

**UI Reference:** Screen 3 — Game board with "ACE (you)" and "BOO (opp)" headers, "O Turn" indicator, partially filled board.

---

### 4.5 Match Result & Points

| ID | Requirement |
|----|-------------|
| FR-RESULT-01 | Upon receiving op code `3` (match over), the React app shall navigate to the Result screen. |
| FR-RESULT-02 | The Result screen shall display "WINNER!", "LOSER!", or "DRAW!" based on the local player's outcome. |
| FR-RESULT-03 | Points awarded: Win = **+200 pts**, Draw = **+50 pts**, Loss = **+0 pts** (configurable on the server). |
| FR-RESULT-04 | The points gained in the match (e.g., "+200 pts") shall be displayed prominently on the result screen. |
| FR-RESULT-05 | A leaderboard table shall be displayed on the result screen showing both players': rank, nickname, W/L/D record, total time played, and cumulative score. |
| FR-RESULT-06 | A "Play Again" button shall clear match state and return the player to the matchmaking screen. |
| FR-RESULT-07 | On match completion, the server shall update each player's stats in Nakama Storage and submit a leaderboard record via `LeaderboardRecordWrite`. |

**UI Reference:** Screen 4 — "WINNER! +200 pts" banner, leaderboard table, "Play Again" button.

---

### 4.6 Real-Time Communication

| ID | Requirement |
|----|-------------|
| FR-RT-01 | The React app shall establish a Nakama WebSocket connection via `client.createSocket()` immediately after authentication. |
| FR-RT-02 | All in-game messages shall use Nakama's `socket.sendMatchState()` with defined op codes. |
| FR-RT-03 | Incoming messages shall be handled via `socket.onmatchdata` callback, dispatching to the appropriate React state update. |
| FR-RT-04 | On WebSocket disconnection, the app shall display a "Reconnecting…" indicator and attempt to reconnect (max 3 retries, exponential backoff). |
| FR-RT-05 | If reconnection fails, the app shall show an error state and allow the user to refresh/restart. |

---

## 5. Non-Functional Requirements

### 5.1 Performance

| ID | Requirement |
|----|-------------|
| NFR-PERF-01 | Move broadcast latency (client sends → both clients receive updated state) shall be ≤ 200ms under normal network conditions. |
| NFR-PERF-02 | The React bundle size shall not exceed 500KB (gzipped) to ensure fast initial load on mobile browsers. |
| NFR-PERF-03 | The system shall support at least 50 concurrent match sessions without perceptible degradation. |
| NFR-PERF-04 | Initial page load (Time to Interactive) shall be ≤ 3 seconds on a 4G mobile connection. |

### 5.2 Reliability

| ID | Requirement |
|----|-------------|
| NFR-REL-01 | Nakama server uptime shall target ≥ 99% availability during the evaluation period. |
| NFR-REL-02 | Player stats shall be written atomically in Nakama Storage; partial writes shall not corrupt leaderboard data. |
| NFR-REL-03 | React app state shall be managed such that a WebSocket reconnect does not require a full page reload — match state shall be re-fetched from the server. |

### 5.3 Security

| ID | Requirement |
|----|-------------|
| NFR-SEC-01 | All client-server communication shall be encrypted via TLS (HTTPS for REST, WSS for WebSocket). |
| NFR-SEC-02 | The server shall reject any move op code not originating from the currently authenticated, session-valid player whose turn it is. |
| NFR-SEC-03 | Nakama server key, database credentials, and all secrets shall be stored in environment variables — never committed to the repository. |
| NFR-SEC-04 | The Nakama admin console (port 7351) shall be restricted from public access (firewall rule or disabled). |
| NFR-SEC-05 | React app shall not store sensitive data (server keys, other users' tokens) in `localStorage` or the DOM. |

### 5.4 Usability

| ID | Requirement |
|----|-------------|
| NFR-USE-01 | The React UI shall be responsive, supporting screen widths from 360px (mobile) to 1440px (desktop). |
| NFR-USE-02 | All game state transitions (move received, win detected, opponent disconnected) shall be reflected in the UI within one render cycle — no manual refresh required. |
| NFR-USE-03 | Touch targets (game cells, buttons) shall be at minimum 44×44px to comply with WCAG 2.1 touch target guidelines. |

### 5.5 Maintainability

| ID | Requirement |
|----|-------------|
| NFR-MAIN-01 | The React project shall follow a feature-based folder structure: `src/features/auth`, `src/features/matchmaking`, `src/features/game`, `src/features/leaderboard`. |
| NFR-MAIN-02 | All Nakama op codes and storage keys shall be defined in a central constants file (`src/constants/nakama.ts`). |
| NFR-MAIN-03 | Server-side game logic shall be implemented in a single Nakama TypeScript module with clear function separation. |
| NFR-MAIN-04 | All configurable values (points per outcome, grace period, timer duration) shall be defined in a server-side config object. |

---

## 6. UI/UX Requirements

### 6.1 Screen Flow

```
App Launch
    │
    ▼
[Screen 1] Nickname Entry  ──(Continue)──►  Nakama Auth + Set Display Name
    │
    ▼
[Screen 2] Main Menu / Matchmaking
    │  (Match found via matchmakerMatched event)
    ▼
[Screen 3] Game Board  (live authoritative match)
    │  (op code 3 received — match over)
    ▼
[Screen 4] Result & Leaderboard
    │  (Play Again button)
    └──────────────────────────────────► [Screen 2]
```

### 6.2 Screen 1 — Nickname Entry

- Semi-transparent modal overlaid on a dark background
- Title: "Who are you?"
- Single `<input>` with placeholder "Nickname", `maxLength={20}`
- "Continue" button — disabled until at least 1 non-whitespace character is entered
- Close (X) button to dismiss (if returning player, auto-skip this screen)
- On submit: store nickname → authenticate with Nakama → set display name → navigate to Screen 2

### 6.3 Screen 2 — Matchmaking

- Full-screen dark background
- Centered heading: "Finding a random player…"
- Subtext with estimated wait time: "It usually takes 20 seconds."
- Animated spinner or pulsing indicator
- "Cancel" button — calls `removeMatchmaker`, navigates back to main menu
- On `matchmakerMatched` event: auto-join match, navigate to Screen 3

### 6.4 Screen 3 — Game Board

**Header section:**
- Left column: local player nickname + "(you)" label + assigned symbol (X or O)
- Right column: opponent nickname + "(opp)" label + their symbol
- Center: current turn indicator (e.g., "O Turn") — updates on every state broadcast

**Board section:**
- 3×3 CSS Grid of interactive cells
- Each cell: square aspect ratio, with visible grid lines
- Empty cell: blank, clickable only during local player's turn
- X cell: renders X glyph, non-interactive, distinct color
- O cell: renders O (circle) glyph, non-interactive, distinct color
- On click (valid turn): dispatch move → cell enters a pending/loading state until server confirms

**Color Scheme (per sample implementation):**
- Background: teal/cyan (`#00BFA5`)
- Grid lines: dark semi-transparent overlay
- X symbol: dark/black, bold
- O symbol: white circle outline
- Active turn indicator: white text

**Footer (optional):**
- "Forfeit" or "Leave match" button — triggers server-side grace period for opponent

### 6.5 Screen 4 — Result & Leaderboard

**Result banner:**
- Large winner symbol (X or O) displayed prominently
- Result text: **"WINNER!"**, **"LOSER!"**, or **"DRAW!"**
- Points gained: "+200 pts" in green (win), "+50 pts" in yellow (draw), "+0 pts" (loss)

**Leaderboard table:**
- Trophy icon + "Leaderboard" section header
- Columns: `#` (rank), Name, `W/L/D`, Time Played, Score
- Two rows: local player (with "(you)" label) and opponent
- Rows sorted by score descending
- Local player row visually highlighted

**Actions:**
- "Play Again" button — clears match state, navigates to Screen 2 (matchmaking)

---

## 7. API and Server Requirements

### 7.1 Nakama RPC Endpoints

| RPC ID | Caller | Description |
|--------|--------|-------------|
| `rpc_get_leaderboard` | Client | Fetch top N global leaderboard entries |
| `rpc_get_player_stats` | Client | Fetch current player's W/L/D/score from storage |

### 7.2 Match Op Codes (WebSocket Messages)

| Op Code | Direction | Payload | Description |
|---------|-----------|---------|-------------|
| `1` | Client → Server | `{ "position": 0–8 }` | Player submits a move |
| `2` | Server → Client | Full `GameState` object | Server broadcasts updated board after valid move |
| `3` | Server → Client | `{ "result": "win"\|"draw"\|"lose", "winner_id": "...", "stats": {...} }` | Match completed |
| `4` | Server → Client | `{ "error": "invalid_move"\|"not_your_turn"\|"game_over" }` | Move rejected |
| `5` | Server → Client | `{ "event": "opponent_disconnected", "grace_seconds": 15 }` | Opponent left; countdown to forfeit |
| `6` | Server → Client | `{ "timer_remaining": 30 }` | Turn timer tick *(bonus — timed mode only)* |

### 7.3 Game State Object Schema

```json
{
  "board": [null, "X", null, "O", null, null, null, "X", "O"],
  "active_turn": "user_id_of_current_player",
  "players": {
    "X": { "user_id": "abc123", "display_name": "ACE" },
    "O": { "user_id": "def456", "display_name": "BOO" }
  },
  "status": "in_progress",
  "move_count": 4,
  "timer_remaining": 30
}
```

---

## 8. Data Models

### 8.1 Player Stats (Nakama Storage)

```
Collection : "player_stats"
Key        : <user_id>
Permission : owner read/write
```

```json
{
  "wins": 10,
  "losses": 2,
  "draws": 1,
  "score": 2100,
  "total_time_played_seconds": 480,
  "win_streak": 3,
  "last_match_at": "2026-04-12T10:00:00Z"
}
```

### 8.2 Match State (In-Memory, Nakama Authoritative Match)

Maintained in the match handler's state object during the match; written to storage only upon completion.

```typescript
interface MatchState {
  board: (string | null)[];      // length 9, values: "X" | "O" | null
  players: Record<string, "X" | "O">;  // userID → symbol
  activeTurn: string;            // userID of player to move next
  moveCount: number;
  status: "waiting" | "in_progress" | "finished";
  winner: string | null;         // userID, or null for draw/in-progress
  startedAt: number;             // Unix timestamp ms
  timerHandle?: NodeJS.Timeout;  // bonus: turn timer reference
}
```

### 8.3 Leaderboard Record (Nakama Leaderboard API)

```
Leaderboard ID : "global_score"
Operator       : BEST  (highest cumulative score wins)
Sort           : DESCENDING
Reset Schedule : Never (all-time) — or configurable weekly reset
```

---

## 9. Nakama-Specific Requirements

### 9.1 Authentication

| ID | Requirement |
|----|-------------|
| NAK-AUTH-01 | Use `client.authenticateDevice(deviceId, true, username)` where `deviceId` is a UUID stored in `localStorage`. |
| NAK-AUTH-02 | Store the returned Nakama `session` object; persist `session.token` and `session.refresh_token` in `localStorage`. |
| NAK-AUTH-03 | On app load, check if a valid session exists via `Session.restore(token, refreshToken)`; skip nickname prompt for returning players. |
| NAK-AUTH-04 | Call `client.updateAccount(session, { displayName: nickname })` after successful auth to set the player's visible name. |

### 9.2 Matchmaking

| ID | Requirement |
|----|-------------|
| NAK-MM-01 | Call `socket.addMatchmaker("*", 2, 2, {})` to enter the matchmaker queue with no property filters. |
| NAK-MM-02 | Listen to `socket.onmatchmakermatched` event; on fire, call `socket.joinMatch(token)` using `matched.token`. |
| NAK-MM-03 | Store the returned `match.match_id` in React state for all subsequent match operations. |
| NAK-MM-04 | To cancel, call `socket.removeMatchmaker(ticket)` using the ticket from the `addMatchmaker` response. |

### 9.3 Authoritative Match Module (Server-Side TypeScript)

| ID | Requirement |
|----|-------------|
| NAK-MATCH-01 | Implement all six lifecycle functions: `matchInit`, `matchJoinAttempt`, `matchJoin`, `matchLeave`, `matchLoop`, `matchTerminate`. |
| NAK-MATCH-02 | In `matchInit`: initialize board as `Array(9).fill(null)`, randomly assign symbols, set `status: "waiting"`. |
| NAK-MATCH-03 | In `matchJoin`: when both players have joined, set `status: "in_progress"` and broadcast initial game state (op code `2`). |
| NAK-MATCH-04 | In `matchLoop`: process the `messages` queue each tick. For each op code `1` message, run move validation, update state, broadcast op code `2`, then check for win/draw. |
| NAK-MATCH-05 | In `matchLeave`: record the disconnecting player's ID and start a grace timer. If they do not rejoin before the timer fires (implemented via `matchLoop` tick counter), declare the opponent winner. |
| NAK-MATCH-06 | Set `tickRate` to **5** (sufficient for turn-based game; reduces server load). |
| NAK-MATCH-07 | On match completion: call `nk.leaderboardRecordWrite("global_score", userId, score)` and `nk.storageWrite(...)` for both players. |

### 9.4 Storage

| ID | Requirement |
|----|-------------|
| NAK-STORE-01 | All player stat writes shall use `nk.storageWrite` with `permissionRead: 2` (public) and `permissionWrite: 1` (owner). |
| NAK-STORE-02 | Stats shall be updated using optimistic increments (read → merge → write) within the match handler at match end. |
| NAK-STORE-03 | The `total_time_played_seconds` field shall be computed as `(matchEndTime - startedAt) / 1000` and added to the existing total. |

---

## 10. Deployment Requirements

### 10.1 Nakama Server Deployment

| ID | Requirement |
|----|-------------|
| DEP-01 | Nakama shall be deployed to a cloud provider using Docker Compose (minimum: one Nakama container + one PostgreSQL container). |
| DEP-02 | A reverse proxy (Nginx or Caddy) shall handle TLS termination and proxy requests to Nakama on port `7350` (HTTP/RPC) and `7350` (WebSocket). |
| DEP-03 | Nakama shall be accessible at a public domain with a valid TLS certificate (Let's Encrypt recommended). |
| DEP-04 | All secrets (Nakama server key, DB password) shall be passed via environment variables in a `.env` file not committed to git. |
| DEP-05 | The Nakama admin dashboard (port `7351`) shall be firewall-restricted to specific IP addresses. |
| DEP-06 | The server TypeScript module shall be compiled and mounted into the Nakama container via Docker volume. |

**Sample Docker Compose structure:**
```yaml
services:
  postgres:
    image: postgres:14
  nakama:
    image: heroiclabs/nakama:3.x.x
    depends_on: [postgres]
    volumes:
      - ./nakama-modules:/nakama/data/modules
  nginx:
    image: nginx:alpine
    ports: ["443:443", "80:80"]
```

### 10.2 React Frontend Deployment

| ID | Requirement |
|----|-------------|
| DEP-FE-01 | The React app shall be built with `vite build` and deployed to Vercel, Netlify, or equivalent static hosting. |
| DEP-FE-02 | The deployed frontend URL shall be publicly accessible with no authentication required to view. |
| DEP-FE-03 | The Nakama server host and port shall be configurable via environment variables: `VITE_NAKAMA_HOST`, `VITE_NAKAMA_PORT`, `VITE_NAKAMA_USE_SSL`. |
| DEP-FE-04 | The production build shall not expose any server keys or credentials in the browser bundle. |

### 10.3 Documentation (README)

| ID | Requirement |
|----|-------------|
| DEP-DOC-01 | README shall list all prerequisites (Node.js version, Docker, etc.) and step-by-step local setup commands. |
| DEP-DOC-02 | README shall document all environment variables with descriptions and example values. |
| DEP-DOC-03 | README shall include an architecture diagram and written rationale for key design decisions. |
| DEP-DOC-04 | README shall document the live Nakama server endpoint URL and the deployed frontend URL. |
| DEP-DOC-05 | README shall include instructions for testing multiplayer (e.g., open two browser tabs, use two different devices). |
| DEP-DOC-06 | README shall document the op code table and storage schema for evaluator reference. |

---

## 11. Optional / Bonus Features

### 11.1 Concurrent Game Support

| ID | Requirement |
|----|-------------|
| BONUS-CONC-01 | The Nakama server shall handle unlimited concurrent authoritative match sessions natively (Nakama supports this by design). |
| BONUS-CONC-02 | Each match's in-memory state is isolated within its own handler instance; no shared mutable state between matches. |
| BONUS-CONC-03 | The matchmaker queue shall handle multiple simultaneously queued players; pairings shall be independent of each other. |

### 11.2 Leaderboard System

| ID | Requirement |
|----|-------------|
| BONUS-LB-01 | A global leaderboard shall rank all players by cumulative score (descending), powered by Nakama's Leaderboard API. |
| BONUS-LB-02 | The leaderboard shall display: rank, display name, W/L/D, total time played (formatted as `Xm`), and score. |
| BONUS-LB-03 | The post-match result screen shall show a mini-leaderboard with both players' global stats (fetched via `rpc_get_player_stats`). |
| BONUS-LB-04 | A dedicated Leaderboard page/modal in the React app shall show the top 20 global players. |
| BONUS-LB-05 | Leaderboard records shall be updated on the server side within the `matchTerminate` or match completion handler — never from the client. |

### 11.3 Timer-Based Game Mode

| ID | Requirement |
|----|-------------|
| BONUS-TIMER-01 | A "Timed Mode" option shall be available at matchmaking, adding a 30-second per-turn countdown. |
| BONUS-TIMER-02 | The server shall manage the timer entirely; each tick of `matchLoop` shall decrement the remaining time and broadcast op code `6`. |
| BONUS-TIMER-03 | If `timer_remaining` reaches `0` with no move submitted, the server shall skip the inactive player's turn (or award a forfeit win to the opponent — configurable). |
| BONUS-TIMER-04 | The React game board shall display a visible countdown bar/number that updates on each op code `6` message. |
| BONUS-TIMER-05 | Matchmaking shall include a mode property filter so Classic players match with Classic players, and Timed with Timed. |

---

## 12. Deliverables Checklist

| # | Deliverable | Notes |
|---|-------------|-------|
| 1 | **Source Code Repository** (GitHub/GitLab) | Must include frontend (React) and backend (Nakama TS module) |
| 2 | **Deployed Frontend URL** | Public React app accessible in browser |
| 3 | **Deployed Nakama Endpoint** | Public HTTPS/WSS server URL |
| 4 | **README — Local Setup** | Prerequisites, install steps, run commands |
| 5 | **README — Architecture & Decisions** | Diagram, rationale for key choices |
| 6 | **README — Deployment Documentation** | Cloud setup, Docker config, env vars |
| 7 | **README — API/Server Reference** | Op codes, RPC names, storage schema |
| 8 | **README — Multiplayer Testing Guide** | How to play with two clients simultaneously |

---

## 13. Constraints and Assumptions

### 13.1 Constraints

- All game logic **must** execute on the Nakama server; client-side game logic renders as a disqualifier.
- The deployed Nakama server must remain accessible for the full evaluation period.
- The frontend must be built with **React** (web).
- Nakama Community Edition (open-source) must be used; Heroic Cloud is not required.
- Free-tier cloud resources are acceptable but must sustain at least 2 concurrent matches.

### 13.2 Assumptions

- Each match has exactly **two human players** (no AI/bot opponent required).
- The board is a standard **3×3 grid** (no variant sizes).
- Guest/device-based authentication is acceptable; email/password login is not required.
- Players are assumed to have a stable internet connection (< 500ms RTT) for optimal experience.
- A single Nakama instance (no clustering) is sufficient for the assignment scope.

---

## 14. Glossary

| Term | Definition |
|------|------------|
| **Authoritative Server** | The server holds the definitive game state; clients cannot unilaterally alter it |
| **Op Code** | A numeric identifier for a type of real-time match data message |
| **Match Handler** | A Nakama server module managing the full lifecycle of one game session |
| **Matchmaker** | Nakama subsystem that queues players and pairs them based on query criteria |
| **Tick** | One execution cycle of the server-side `matchLoop` function |
| **Grace Period** | Time window given to a disconnected player to reconnect before forfeiting |
| **Storage Engine** | Nakama's key-value store backed by PostgreSQL for persistent data |
| **Device ID Auth** | Authentication using a UUID from the player's browser/device stored in `localStorage` |
| **Session Token** | JWT issued by Nakama post-auth; used to authorize all API and socket calls |
| **RPC** | Remote Procedure Call — a named server function invocable by the client over HTTP |
| **`tickRate`** | Number of `matchLoop` executions per second; set to 5 for this turn-based game |

---

*End of Software Requirements Specification*
