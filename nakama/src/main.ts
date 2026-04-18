// =============================================================================
// Multiplayer Tic-Tac-Toe — Nakama Server Module (TypeScript)
// =============================================================================
// All game logic runs authoritatively on this server.  Clients only send moves
// (op code 1) and receive state broadcasts (op codes 2-6).
// =============================================================================

// ── Constants ─────────────────────────────────────────────────────────────────

const OpCode = {
  MOVE: 1,
  UPDATE_STATE: 2,
  MATCH_OVER: 3,
  MOVE_ERROR: 4,
  OPPONENT_DISCONNECTED: 5,
  TIMER_TICK: 6,
} as const;

const TICK_RATE = 5;              // ticks per second
const GRACE_TICKS = 75;           // 15 s * 5 ticks/s
const POINTS_WIN = 200;
const POINTS_DRAW = 50;
const POINTS_LOSS = 0;
const COLLECTION = 'player_stats';
const STATS_KEY = 'stats';
const LEADERBOARD_ID = 'global_score';
const TIMED_MODE_TURN_SECONDS = 30;
const TIMED_MODE_TURN_TICKS = TIMED_MODE_TURN_SECONDS * TICK_RATE;

const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

// ── Types ─────────────────────────────────────────────────────────────────────

type CellSymbol = 'X' | 'O';
type GameStatus = 'waiting' | 'in_progress' | 'finished';
type GameMode = 'classic' | 'timed';

interface PlayerInfo {
  userId: string;
  displayName: string;
}

interface PlayerStats {
  wins: number;
  losses: number;
  draws: number;
  score: number;
  total_time_played_seconds: number;
}

interface MatchState {
  board: (CellSymbol | null)[];
  // Maps userId → symbol
  symbolMap: { [userId: string]: CellSymbol };
  // Ordered player info [X, O]
  players: { X: PlayerInfo; O: PlayerInfo } | null;
  presences: { [userId: string]: nkruntime.Presence };
  activeTurn: string;       // userId
  moveCount: number;
  status: GameStatus;
  winner: string;           // userId of winner, or '' for draw/in-progress
  startedAt: number;        // Date.now() ms
  // Disconnection grace handling
  disconnectedUserId: string;
  disconnectedTick: number; // matchLoop tick counter when disconnect was detected
  tickCount: number;
  // Timed mode
  mode: GameMode;
  turnTicksRemaining: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

export function emptyBoard(): (CellSymbol | null)[] {
  return [null, null, null, null, null, null, null, null, null];
}

export function checkWinner(board: (CellSymbol | null)[]): CellSymbol | null {
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    if (board[a] && board[a] === board[b] && board[b] === board[c]) {
      return board[a] as CellSymbol;
    }
  }
  return null;
}

export function isDraw(board: (CellSymbol | null)[]): boolean {
  // Use explicit loop — Array.prototype.every may behave unexpectedly in goja
  // when the array is passed through Go/JS boundaries between match ticks.
  for (let i = 0; i < board.length; i++) {
    if (board[i] === null) return false;
  }
  return true;
}

export function buildStatePayload(state: MatchState): object {
  return {
    board: state.board,
    active_turn: state.activeTurn,
    players: state.players ? {
      X: { user_id: state.players.X.userId, display_name: state.players.X.displayName },
      O: { user_id: state.players.O.userId, display_name: state.players.O.displayName },
    } : null,
    status: state.status,
    move_count: state.moveCount,
    timer_remaining: state.mode === 'timed'
      ? Math.ceil(state.turnTicksRemaining / TICK_RATE)
      : undefined,
  };
}

export function readPlayerStats(nk: nkruntime.Nakama, userId: string): PlayerStats {
  try {
    const objs = nk.storageRead([{ collection: COLLECTION, key: STATS_KEY, userId }]);
    if (objs && objs.length > 0) {
      const raw = objs[0].value as unknown;
      // Nakama goja may return the value as an already-parsed object OR as a JSON string.
      // Handle both cases, and coerce all fields to numbers to guard against NaN.
      let parsed: unknown = (typeof raw === 'string') ? JSON.parse(raw) : raw;
      if (parsed && typeof parsed === 'object') {
        const s = parsed as Record<string, unknown>;
        return {
          wins:                     Number(s['wins'])                     || 0,
          losses:                   Number(s['losses'])                   || 0,
          draws:                    Number(s['draws'])                    || 0,
          score:                    Number(s['score'])                    || 0,
          total_time_played_seconds: Number(s['total_time_played_seconds']) || 0,
        };
      }
    }
  } catch (_) { /* first time player */ }
  return { wins: 0, losses: 0, draws: 0, score: 0, total_time_played_seconds: 0 };
}

export function writePlayerStats(
  nk: nkruntime.Nakama,
  logger: nkruntime.Logger,
  userId: string,
  stats: PlayerStats
): void {
  try {
    nk.storageWrite([{
      collection: COLLECTION,
      key: STATS_KEY,
      userId,
      value: stats as unknown as string,   // goja marshals objects → JSON automatically
      permissionRead: 2,
      permissionWrite: 1,
    }]);
    const safeScore = (typeof stats.score === 'number' && !isNaN(stats.score)) ? stats.score : 0;
    nk.leaderboardRecordWrite(LEADERBOARD_ID, userId, '', safeScore, 0 as unknown as { [key: string]: any }, {});
  } catch (e) {
    logger.error('Failed to write stats for %s: %s', userId, String(e));
  }
}

export function finalizeMatch(
  nk: nkruntime.Nakama,
  logger: nkruntime.Logger,
  dispatcher: nkruntime.MatchDispatcher,
  state: MatchState,
  winnerUserId: string // '' = draw
): void {
  if (!state.players) return;

  const durationSeconds = Math.floor((Date.now() - state.startedAt) / 1000);

  const xUserId = state.players.X.userId;
  const oUserId = state.players.O.userId;

  const xOutcome = winnerUserId === xUserId ? 'win' : winnerUserId === '' ? 'draw' : 'loss';
  const oOutcome = winnerUserId === oUserId ? 'win' : winnerUserId === '' ? 'draw' : 'loss';

  const xPoints = xOutcome === 'win' ? POINTS_WIN : xOutcome === 'draw' ? POINTS_DRAW : POINTS_LOSS;
  const oPoints = oOutcome === 'win' ? POINTS_WIN : oOutcome === 'draw' ? POINTS_DRAW : POINTS_LOSS;

  // Update persistent stats
  const xStats = readPlayerStats(nk, xUserId);
  xStats.wins   += xOutcome === 'win'  ? 1 : 0;
  xStats.losses += xOutcome === 'loss' ? 1 : 0;
  xStats.draws  += xOutcome === 'draw' ? 1 : 0;
  xStats.score  += xPoints;
  xStats.total_time_played_seconds += durationSeconds;
  writePlayerStats(nk, logger, xUserId, xStats);

  const oStats = readPlayerStats(nk, oUserId);
  oStats.wins   += oOutcome === 'win'  ? 1 : 0;
  oStats.losses += oOutcome === 'loss' ? 1 : 0;
  oStats.draws  += oOutcome === 'draw' ? 1 : 0;
  oStats.score  += oPoints;
  oStats.total_time_played_seconds += durationSeconds;
  writePlayerStats(nk, logger, oUserId, oStats);

  // Broadcast result to X
  if (state.presences[xUserId]) {
    const xPayload = JSON.stringify({
      result: xOutcome === 'win' ? 'win' : xOutcome === 'draw' ? 'draw' : 'lose',
      winner_id: winnerUserId,
      points_gained: xPoints,
      players: {
        X: { user_id: xUserId, display_name: state.players.X.displayName, stats: xStats },
        O: { user_id: oUserId, display_name: state.players.O.displayName, stats: oStats },
      },
      match_duration_seconds: durationSeconds,
    });
    dispatcher.broadcastMessage(OpCode.MATCH_OVER, xPayload, [state.presences[xUserId]], null, true);
  }

  // Broadcast result to O
  if (state.presences[oUserId]) {
    const oPayload = JSON.stringify({
      result: oOutcome === 'win' ? 'win' : oOutcome === 'draw' ? 'draw' : 'lose',
      winner_id: winnerUserId,
      points_gained: oPoints,
      players: {
        X: { user_id: xUserId, display_name: state.players.X.displayName, stats: xStats },
        O: { user_id: oUserId, display_name: state.players.O.displayName, stats: oStats },
      },
      match_duration_seconds: durationSeconds,
    });
    dispatcher.broadcastMessage(OpCode.MATCH_OVER, oPayload, [state.presences[oUserId]], null, true);
  }

  state.status = 'finished';
  state.winner = winnerUserId;
}

// ── Match lifecycle ────────────────────────────────────────────────────────────

const matchInit: nkruntime.MatchInitFunction = function (
  ctx: nkruntime.Context,
  logger: nkruntime.Logger,
  nk: nkruntime.Nakama,
  params: { [key: string]: string }
): nkruntime.MatchInitResult {
  const mode: GameMode = (params && params.mode === 'timed') ? 'timed' : 'classic';

  const state: MatchState = {
    board: emptyBoard(),
    symbolMap: {},
    players: null,
    presences: {},
    activeTurn: '',
    moveCount: 0,
    status: 'waiting',
    winner: '',
    startedAt: 0,
    disconnectedUserId: '',
    disconnectedTick: 0,
    tickCount: 0,
    mode,
    turnTicksRemaining: TIMED_MODE_TURN_TICKS,
  };

  logger.info('TicTacToe match created (mode=%s)', mode);
  return { state, tickRate: TICK_RATE, label: JSON.stringify({ mode }) };
};

const matchJoinAttempt: nkruntime.MatchJoinAttemptFunction = function (
  ctx,
  logger,
  nk,
  dispatcher,
  tick,
  state,
  presence,
  metadata
): nkruntime.MatchJoinAttemptResult {
  const s = state as MatchState;

  // Allow at most 2 players; reject if game is finished
  const playerCount = Object.keys(s.presences).length;
  const allow = playerCount < 2 && s.status !== 'finished';

  return { state: s, accept: allow };
};

const matchJoin: nkruntime.MatchJoinFunction = function (
  ctx,
  logger,
  nk,
  dispatcher,
  tick,
  state,
  presences
): nkruntime.MatchJoinResult {
  const s = state as MatchState;

  // Register all joining presences
  for (const p of presences) {
    s.presences[p.userId] = p;
    logger.info('Player joined: %s (%s)', p.userId, p.username);
  }

  // Start game when we have exactly 2 players
  if (Object.keys(s.presences).length === 2 && s.status === 'waiting') {
    const userIds = Object.keys(s.presences);
    // Randomly assign symbols
    const xIdx = Math.random() < 0.5 ? 0 : 1;
    const xUserId = userIds[xIdx];
    const oUserId = userIds[1 - xIdx];

    s.symbolMap[xUserId] = 'X';
    s.symbolMap[oUserId] = 'O';

    s.players = {
      X: { userId: xUserId, displayName: s.presences[xUserId].username },
      O: { userId: oUserId, displayName: s.presences[oUserId].username },
    };

    // X goes first (random)
    s.activeTurn = Math.random() < 0.5 ? xUserId : oUserId;
    s.status = 'in_progress';
    s.startedAt = Date.now();
    s.turnTicksRemaining = TIMED_MODE_TURN_TICKS;

    const payload = JSON.stringify(buildStatePayload(s));
    dispatcher.broadcastMessage(OpCode.UPDATE_STATE, payload, null, null, true);

    logger.info('TicTacToe game started! X=%s O=%s first=%s', xUserId, oUserId, s.activeTurn);
  }

  return { state: s };
};

const matchLeave: nkruntime.MatchLeaveFunction = function (
  ctx,
  logger,
  nk,
  dispatcher,
  tick,
  state,
  presences
): nkruntime.MatchLeaveResult {
  const s = state as MatchState;

  for (const p of presences) {
    delete s.presences[p.userId];
    logger.info('Player left: %s', p.userId);
  }

  // If game is in progress and a player left, start/finalize grace period
  if (s.status === 'in_progress' && presences.length > 0) {
    const leftUserId = presences[0].userId;

    if (s.disconnectedUserId) {
      // Second player also left while grace was running — no winner, abandon match
      s.disconnectedUserId = '';
      s.status = 'finished';
      s.winner = '';
    } else {
      // First disconnect — start grace period
      s.disconnectedUserId = leftUserId;
      s.disconnectedTick = s.tickCount;

      const payload = JSON.stringify({ grace_seconds: Math.floor(GRACE_TICKS / TICK_RATE) });
      dispatcher.broadcastMessage(OpCode.OPPONENT_DISCONNECTED, payload, null, null, true);
    }
  }

  return { state: s };
};

const matchLoop: nkruntime.MatchLoopFunction = function (
  ctx,
  logger,
  nk,
  dispatcher,
  tick,
  state,
  messages
): nkruntime.MatchLoopResult | null {
  const s = state as MatchState;
  s.tickCount++;

  // ── Handle grace period forfeiture ────────────────────────────────────────
  if (s.disconnectedUserId && s.status === 'in_progress') {
    const ticksElapsed = s.tickCount - s.disconnectedTick;
    if (ticksElapsed >= GRACE_TICKS) {
      // Forfeit: the remaining player wins
      const remainingUserId = Object.keys(s.presences).find(id => id !== s.disconnectedUserId) ?? '';
      logger.info('Grace period expired. Winner (by forfeit): %s', remainingUserId);
      finalizeMatch(nk, logger, dispatcher, s, remainingUserId);
      s.disconnectedUserId = '';
      return null;
    }
  }

  // ── Timed mode: countdown ──────────────────────────────────────────────────
  if (s.status === 'in_progress' && s.mode === 'timed') {
    s.turnTicksRemaining--;

    // Broadcast timer every second (every TICK_RATE ticks)
    if (s.turnTicksRemaining % TICK_RATE === 0) {
      const timerPayload = JSON.stringify({ timer_remaining: Math.ceil(s.turnTicksRemaining / TICK_RATE) });
      dispatcher.broadcastMessage(OpCode.TIMER_TICK, timerPayload, null, null, false);
    }

    // Timer expired → skip turn (or forfeit, configurable)
    if (s.turnTicksRemaining <= 0) {
      // Switch turn (skip the inactive player's turn)
      const xUserId = s.players!.X.userId;
      const oUserId = s.players!.O.userId;
      s.activeTurn = s.activeTurn === xUserId ? oUserId : xUserId;
      s.turnTicksRemaining = TIMED_MODE_TURN_TICKS;

      const payload = JSON.stringify(buildStatePayload(s));
      dispatcher.broadcastMessage(OpCode.UPDATE_STATE, payload, null, null, true);
    }
  }

  // ── Process incoming move messages ─────────────────────────────────────────
  if (messages) {
    for (const msg of messages) {
      if (msg.opCode !== OpCode.MOVE) continue;
      if (s.status !== 'in_progress') {
        dispatcher.broadcastMessage(
          OpCode.MOVE_ERROR,
          JSON.stringify({ error: 'game_over' }),
          [msg.sender], null, true
        );
        continue;
      }

      // Validate: is it the sender's turn?
      if (msg.sender.userId !== s.activeTurn) {
        dispatcher.broadcastMessage(
          OpCode.MOVE_ERROR,
          JSON.stringify({ error: 'not_your_turn' }),
          [msg.sender], null, true
        );
        continue;
      }

      // Parse move
      // In Nakama 3.22.0's goja runtime msg.data is an ArrayBuffer, not a string.
      // Convert bytes → string → JSON.
      let data: { position: number };
      try {
        const bytes = new Uint8Array(msg.data as unknown as ArrayBuffer);
        const raw = String.fromCharCode.apply(null, Array.from(bytes) as number[]);
        data = JSON.parse(raw);
      } catch (_) {
        dispatcher.broadcastMessage(
          OpCode.MOVE_ERROR,
          JSON.stringify({ error: 'invalid_move' }),
          [msg.sender], null, true
        );
        continue;
      }

      const pos = data.position;
      if (typeof pos !== 'number' || pos < 0 || pos > 8) {
        dispatcher.broadcastMessage(
          OpCode.MOVE_ERROR,
          JSON.stringify({ error: 'invalid_move' }),
          [msg.sender], null, true
        );
        continue;
      }

      if (s.board[pos] !== null) {
        dispatcher.broadcastMessage(
          OpCode.MOVE_ERROR,
          JSON.stringify({ error: 'cell_occupied' }),
          [msg.sender], null, true
        );
        continue;
      }

      // Apply move
      const symbol = s.symbolMap[msg.sender.userId] as CellSymbol;
      s.board[pos] = symbol;
      s.moveCount++;

      // Reset timer for next player
      if (s.mode === 'timed') {
        s.turnTicksRemaining = TIMED_MODE_TURN_TICKS;
      }

      // Check win / draw
      const winnerSymbol = checkWinner(s.board);
      if (winnerSymbol) {
        const winnerUserId = s.players![winnerSymbol].userId;
        // Broadcast final board state first
        s.activeTurn = '';
        s.status = 'in_progress'; // temp — finalizeMatch will set to finished
        const payload = JSON.stringify(buildStatePayload(s));
        dispatcher.broadcastMessage(OpCode.UPDATE_STATE, payload, null, null, true);
        // Then finalize
        finalizeMatch(nk, logger, dispatcher, s, winnerUserId);
      } else if (s.moveCount >= 9 || isDraw(s.board)) {
        // Board full, no winner → draw
        logger.info('Draw detected at move %d', s.moveCount);
        s.activeTurn = '';
        s.status = 'in_progress';
        const payload = JSON.stringify(buildStatePayload(s));
        dispatcher.broadcastMessage(OpCode.UPDATE_STATE, payload, null, null, true);
        finalizeMatch(nk, logger, dispatcher, s, ''); // '' = draw
      } else {
        // Switch turn
        const xUserId = s.players!.X.userId;
        const oUserId = s.players!.O.userId;
        s.activeTurn = s.activeTurn === xUserId ? oUserId : xUserId;

        const payload = JSON.stringify(buildStatePayload(s));
        dispatcher.broadcastMessage(OpCode.UPDATE_STATE, payload, null, null, true);
      }
    }
  }

  // Keep the match alive until finished
  if (s.status === 'finished') {
    return null; // terminate match
  }

  return { state: s };
};

const matchSignal: nkruntime.MatchSignalFunction = function (
  ctx, logger, nk, dispatcher, tick, state
): nkruntime.MatchSignalResult {
  return { state };
};

const matchTerminate: nkruntime.MatchTerminateFunction = function (
  ctx, logger, nk, dispatcher, tick, state, graceSeconds
): nkruntime.MatchTerminateResult {
  logger.info('TicTacToe match terminated');
  return { state };
};

// ── Matchmaker callback ────────────────────────────────────────────────────────

const matchmakerMatched: nkruntime.MatchmakerMatchedFunction = function (
  ctx: nkruntime.Context,
  logger: nkruntime.Logger,
  nk: nkruntime.Nakama,
  matches: nkruntime.MatchmakerResult[]
): string | void {
  // Detect timed mode from player properties
  const mode = (matches[0].properties && matches[0].properties['mode'] === 'timed')
    ? 'timed'
    : 'classic';

  try {
    const matchId = nk.matchCreate('tictactoe', { mode });
    logger.info('Matchmaker created match %s (mode=%s)', matchId, mode);
    return matchId;
  } catch (e) {
    logger.error('Failed to create match: %s', String(e));
  }
};

// ── RPC: Get leaderboard ───────────────────────────────────────────────────────

const rpcGetLeaderboard: nkruntime.RpcFunction = function (
  ctx: nkruntime.Context,
  logger: nkruntime.Logger,
  nk: nkruntime.Nakama,
  payload: string
): string {
  let limit = 20;
  try {
    const data = JSON.parse(payload || '{}');
    if (data.limit && typeof data.limit === 'number') limit = Math.min(data.limit, 100);
  } catch (_) { }

  try {
    const records = nk.leaderboardRecordsList(LEADERBOARD_ID, [], limit, '', 0);
    return JSON.stringify({ records: records.records });
  } catch (e) {
    logger.error('rpc_get_leaderboard error: %s', String(e));
    return JSON.stringify({ records: [] });
  }
};

// ── RPC: Get player stats ──────────────────────────────────────────────────────

const rpcGetPlayerStats: nkruntime.RpcFunction = function (
  ctx: nkruntime.Context,
  logger: nkruntime.Logger,
  nk: nkruntime.Nakama,
  payload: string
): string {
  let userId = ctx.userId;
  try {
    const data = JSON.parse(payload || '{}');
    if (data.user_id) userId = data.user_id;
  } catch (_) { }

  const stats = readPlayerStats(nk, userId);
  return JSON.stringify({ stats });
};

// ── RPC: Signal rematch intent to opponent ─────────────────────────────────────

const NOTIFICATION_CODE_REMATCH = 1001;

const rpcRequestRematch: nkruntime.RpcFunction = function (
  ctx: nkruntime.Context,
  logger: nkruntime.Logger,
  nk: nkruntime.Nakama,
  payload: string
): string {
  let opponentId = '';
  try {
    const data = JSON.parse(payload || '{}');
    opponentId = data.opponent_id;
  } catch (_) {
    return JSON.stringify({ ok: false });
  }

  if (!opponentId) return JSON.stringify({ ok: false });

  try {
    nk.notificationsSend([{
      userId: opponentId,
      subject: 'rematch_requested',
      content: { from_id: ctx.userId },
      code: NOTIFICATION_CODE_REMATCH,
      senderId: ctx.userId,
      persistent: false,
    }]);
    return JSON.stringify({ ok: true });
  } catch (e) {
    logger.error('rpc_request_rematch error: %s', String(e));
    return JSON.stringify({ ok: false });
  }
};

// ── InitModule ────────────────────────────────────────────────────────────────

function InitModule(
  ctx: nkruntime.Context,
  logger: nkruntime.Logger,
  nk: nkruntime.Nakama,
  initializer: nkruntime.Initializer
): Error | void {
  // Register the authoritative match handler
  initializer.registerMatch('tictactoe', {
    matchInit,
    matchJoinAttempt,
    matchJoin,
    matchLeave,
    matchLoop,
    matchSignal,
    matchTerminate,
  });

  // Create global leaderboard (idempotent)
  try {
    nk.leaderboardCreate(LEADERBOARD_ID, false, 'desc', 'best', '', false);
  } catch (_) { /* already exists */ }

  // Matchmaker callback
  initializer.registerMatchmakerMatched(matchmakerMatched);

  // RPCs
  initializer.registerRpc('rpc_get_leaderboard', rpcGetLeaderboard);
  initializer.registerRpc('rpc_get_player_stats', rpcGetPlayerStats);
  initializer.registerRpc('rpc_request_rematch', rpcRequestRematch);

  logger.info('TicTacToe module loaded successfully');
}

// Named exports for the Jest test suite only.
// Using `export { }` instead of `export const` on the declarations above keeps
// all internal references as bare identifiers — Nakama's goja runtime requires
// match handlers to be resolvable by global name, not as property expressions.
export { matchInit, matchJoinAttempt, matchJoin, matchLeave, matchLoop };
