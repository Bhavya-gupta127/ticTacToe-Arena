import { create } from 'zustand';
import { Session, Socket } from '@heroiclabs/nakama-js';
import {
  Screen,
  Board,
  Symbol,
  GameStatus,
  MatchResult,
  PlayerStats,
  GameStatePayload,
  MatchOverPayload,
} from '../types/game';

interface GameStore {
  // ── Navigation ──────────────────────────────────────────────────────────
  screen: Screen;

  // ── Auth ─────────────────────────────────────────────────────────────────
  session: Session | null;
  nickname: string;

  // ── Socket ───────────────────────────────────────────────────────────────
  socket: Socket | null;

  // ── Matchmaking ──────────────────────────────────────────────────────────
  matchmakerTicket: string | null;

  // ── Active match ─────────────────────────────────────────────────────────
  matchId: string | null;
  board: Board;
  players: GameStatePayload['players'] | null;
  mySymbol: Symbol | null;
  activeTurn: string;       // userId of the player whose turn it is
  gameStatus: GameStatus;
  moveCount: number;
  timerRemaining: number | null;

  // ── Result ───────────────────────────────────────────────────────────────
  matchResult: MatchResult | null;
  pointsGained: number;
  myStats: PlayerStats | null;
  opponentStats: PlayerStats | null;
  matchDurationSeconds: number;
  resultPlayers: MatchOverPayload['players'] | null;

  // ── Error / info banner ──────────────────────────────────────────────────
  errorMessage: string | null;
  graceCountdown: number | null; // seconds remaining after opponent disconnects

  // ── Actions ──────────────────────────────────────────────────────────────
  rematchKey: string | null;

  setScreen: (screen: Screen) => void;
  setAuth: (session: Session, nickname: string) => void;
  setSocket: (socket: Socket) => void;
  setMatchmakerTicket: (ticket: string | null) => void;
  setMatchId: (id: string) => void;
  setRematchKey: (key: string | null) => void;

  applyServerState: (payload: GameStatePayload) => void;
  applyMatchOver: (payload: MatchOverPayload, myUserId: string) => void;

  setErrorMessage: (msg: string | null) => void;
  setGraceCountdown: (seconds: number | null) => void;
  resetMatch: () => void;
  resetAll: () => void;
}

const INITIAL_BOARD: Board = Array(9).fill(null);

export const useGameStore = create<GameStore>((set, get) => ({
  // ── Initial state ────────────────────────────────────────────────────────
  screen: 'auth',
  session: null,
  nickname: '',
  socket: null,
  matchmakerTicket: null,
  rematchKey: null,
  matchId: null,
  board: INITIAL_BOARD,
  players: null,
  mySymbol: null,
  activeTurn: '',
  gameStatus: 'waiting',
  moveCount: 0,
  timerRemaining: null,
  matchResult: null,
  pointsGained: 0,
  myStats: null,
  opponentStats: null,
  matchDurationSeconds: 0,
  resultPlayers: null,
  errorMessage: null,
  graceCountdown: null,

  // ── Action implementations ───────────────────────────────────────────────
  setScreen: (screen) => set({ screen }),

  setAuth: (session, nickname) => set({ session, nickname }),

  setSocket: (socket) => set({ socket }),

  setMatchmakerTicket: (ticket) => set({ matchmakerTicket: ticket }),

  setMatchId: (id) => set({ matchId: id }),

  setRematchKey: (key) => set({ rematchKey: key }),

  applyServerState: (payload) => {
    const { session } = get();
    const myUserId = session?.user_id ?? '';

    // Determine which symbol belongs to this client
    let mySymbol: Symbol | null = null;
    if (payload.players.X.user_id === myUserId) mySymbol = 'X';
    else if (payload.players.O.user_id === myUserId) mySymbol = 'O';

    set({
      board: payload.board,
      players: payload.players,
      mySymbol,
      activeTurn: payload.active_turn,
      gameStatus: payload.status,
      moveCount: payload.move_count,
      timerRemaining: payload.timer_remaining ?? null,
    });
  },

  applyMatchOver: (payload, myUserId) => {
    // Determine stats for "me" and "opponent"
    const mySymbol =
      payload.players.X.user_id === myUserId
        ? 'X'
        : payload.players.O.user_id === myUserId
        ? 'O'
        : null;

    const opponentSymbol: Symbol | null =
      mySymbol === 'X' ? 'O' : mySymbol === 'O' ? 'X' : null;

    const myStats = mySymbol ? payload.players[mySymbol].stats : null;
    const opponentStats = opponentSymbol
      ? payload.players[opponentSymbol].stats
      : null;

    set({
      matchResult: payload.result,
      pointsGained: payload.points_gained,
      myStats,
      opponentStats,
      matchDurationSeconds: payload.match_duration_seconds,
      resultPlayers: payload.players,
      screen: 'result',
    });
  },

  setErrorMessage: (msg) => set({ errorMessage: msg }),

  setGraceCountdown: (seconds) => set({ graceCountdown: seconds }),

  resetMatch: () =>
    set({
      matchId: null,
      rematchKey: null,
      board: INITIAL_BOARD,
      players: null,
      mySymbol: null,
      activeTurn: '',
      gameStatus: 'waiting',
      moveCount: 0,
      timerRemaining: null,
      matchResult: null,
      pointsGained: 0,
      myStats: null,
      opponentStats: null,
      matchDurationSeconds: 0,
      resultPlayers: null,
      errorMessage: null,
      graceCountdown: null,
      matchmakerTicket: null,
    }),

  resetAll: () =>
    set({
      screen: 'auth',
      session: null,
      nickname: '',
      socket: null,
      matchmakerTicket: null,
      rematchKey: null,
      matchId: null,
      board: INITIAL_BOARD,
      players: null,
      mySymbol: null,
      activeTurn: '',
      gameStatus: 'waiting',
      moveCount: 0,
      timerRemaining: null,
      matchResult: null,
      pointsGained: 0,
      myStats: null,
      opponentStats: null,
      matchDurationSeconds: 0,
      resultPlayers: null,
      errorMessage: null,
      graceCountdown: null,
    }),
}));
