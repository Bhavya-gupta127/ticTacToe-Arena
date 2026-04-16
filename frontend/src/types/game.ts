export type Symbol = 'X' | 'O';
export type Board = (Symbol | null)[];
export type GameStatus = 'waiting' | 'in_progress' | 'finished';
export type MatchResult = 'win' | 'lose' | 'draw';
export type Screen = 'auth' | 'matchmaking' | 'game' | 'result';

export interface PlayerInfo {
  userId: string;
  displayName: string;
  symbol: Symbol;
}

export interface PlayerStats {
  wins: number;
  losses: number;
  draws: number;
  score: number;
  total_time_played_seconds: number;
}

export interface PlayerWithStats extends PlayerInfo {
  stats: PlayerStats;
  pointsGained: number;
}

// Payload for op code 2 (UPDATE_STATE)
export interface GameStatePayload {
  board: Board;
  active_turn: string; // userId
  players: {
    X: { user_id: string; display_name: string };
    O: { user_id: string; display_name: string };
  };
  status: GameStatus;
  move_count: number;
  timer_remaining?: number;
}

// Payload for op code 3 (MATCH_OVER)
export interface MatchOverPayload {
  result: MatchResult;
  winner_id: string; // empty string for draw
  points_gained: number;
  players: {
    X: { user_id: string; display_name: string; stats: PlayerStats };
    O: { user_id: string; display_name: string; stats: PlayerStats };
  };
  match_duration_seconds: number;
}

// Payload for op code 4 (MOVE_ERROR)
export interface MoveErrorPayload {
  error: 'invalid_move' | 'not_your_turn' | 'game_over' | 'cell_occupied';
}

// Payload for op code 5 (OPPONENT_DISCONNECTED)
export interface OpponentDisconnectedPayload {
  grace_seconds: number;
}
