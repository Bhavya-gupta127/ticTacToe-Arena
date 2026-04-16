// Op codes for real-time match messaging (must mirror server-side values)
export const OpCode = {
  MOVE: 1,               // Client → Server: { position: 0-8 }
  UPDATE_STATE: 2,       // Server → Client: GameStatePayload
  MATCH_OVER: 3,         // Server → Client: MatchOverPayload
  MOVE_ERROR: 4,         // Server → Client: { error: string }
  OPPONENT_DISCONNECTED: 5, // Server → Client: { grace_seconds: number }
  TIMER_TICK: 6,         // Server → Client: { timer_remaining: number }
} as const;

// Nakama Storage collections
export const Storage = {
  COLLECTION: 'player_stats',
  KEY: 'stats',
} as const;

// Leaderboard IDs
export const Leaderboard = {
  GLOBAL: 'global_score',
} as const;

// Match handler name (must match server registration)
export const MATCH_HANDLER = 'tictactoe';

// Points per outcome
export const Points = {
  WIN: 200,
  DRAW: 50,
  LOSS: 0,
} as const;

// Grace period for reconnection (seconds, must mirror server)
export const GRACE_PERIOD_SECONDS = 15;
