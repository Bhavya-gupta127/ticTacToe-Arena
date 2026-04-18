import { emptyBoard, checkWinner, isDraw, buildStatePayload } from '../main';
import { makeActiveState } from './helpers';

// ── emptyBoard ────────────────────────────────────────────────────────────────

describe('emptyBoard', () => {
  it('returns an array of 9 nulls', () => {
    const board = emptyBoard();
    expect(board).toHaveLength(9);
    expect(board.every(cell => cell === null)).toBe(true);
  });

  it('returns a new array each call', () => {
    expect(emptyBoard()).not.toBe(emptyBoard());
  });
});

// ── checkWinner ───────────────────────────────────────────────────────────────

describe('checkWinner', () => {
  const _ = null;

  it('returns null for an empty board', () => {
    expect(checkWinner(emptyBoard())).toBeNull();
  });

  it('returns null for a partial board with no winner', () => {
    const board = ['X', _, 'O', _, 'X', _, _, _, _] as any;
    expect(checkWinner(board)).toBeNull();
  });

  // ── rows ──────────────────────────────────────────────────────────────────
  it('detects X winning on row 0 (0,1,2)', () => {
    expect(checkWinner(['X','X','X', _,_,_, _,_,_] as any)).toBe('X');
  });

  it('detects O winning on row 1 (3,4,5)', () => {
    expect(checkWinner([_,_,_, 'O','O','O', _,_,_] as any)).toBe('O');
  });

  it('detects X winning on row 2 (6,7,8)', () => {
    expect(checkWinner([_,_,_, _,_,_, 'X','X','X'] as any)).toBe('X');
  });

  // ── columns ───────────────────────────────────────────────────────────────
  it('detects O winning on column 0 (0,3,6)', () => {
    expect(checkWinner(['O',_,_, 'O',_,_, 'O',_,_] as any)).toBe('O');
  });

  it('detects X winning on column 1 (1,4,7)', () => {
    expect(checkWinner([_,'X',_, _,'X',_, _,'X',_] as any)).toBe('X');
  });

  it('detects O winning on column 2 (2,5,8)', () => {
    expect(checkWinner([_,_,'O', _,_,'O', _,_,'O'] as any)).toBe('O');
  });

  // ── diagonals ─────────────────────────────────────────────────────────────
  it('detects X winning on diagonal (0,4,8)', () => {
    expect(checkWinner(['X',_,_, _,'X',_, _,_,'X'] as any)).toBe('X');
  });

  it('detects O winning on anti-diagonal (2,4,6)', () => {
    expect(checkWinner([_,_,'O', _,'O',_, 'O',_,_] as any)).toBe('O');
  });

  // ── draw board ────────────────────────────────────────────────────────────
  it('returns null for a full board with no winner (draw)', () => {
    //  X | O | X
    //  X | X | O
    //  O | X | O   — no three-in-a-row for either side
    const draw = ['X','O','X', 'X','X','O', 'O','X','O'] as any;
    expect(checkWinner(draw)).toBeNull();
  });

  it('does not confuse null cells — three nulls are not a winner', () => {
    const board = [null, null, null, 'X', 'O', 'X', 'O', 'X', 'O'] as any;
    expect(checkWinner(board)).toBeNull();
  });
});

// ── isDraw ────────────────────────────────────────────────────────────────────

describe('isDraw', () => {
  it('returns false for an empty board', () => {
    expect(isDraw(emptyBoard())).toBe(false);
  });

  it('returns false for a partially filled board', () => {
    const board = ['X', null, 'O', null, 'X', null, null, null, null] as any;
    expect(isDraw(board)).toBe(false);
  });

  it('returns false when only one cell is empty', () => {
    const board = ['X','O','X', 'X','X','O', 'O','X', null] as any;
    expect(isDraw(board)).toBe(false);
  });

  it('returns true when all 9 cells are filled', () => {
    const full = ['X','O','X', 'X','X','O', 'O','X','O'] as any;
    expect(isDraw(full)).toBe(true);
  });
});

// ── buildStatePayload ─────────────────────────────────────────────────────────

describe('buildStatePayload', () => {
  it('returns correct fields for a classic-mode state', () => {
    const state = makeActiveState('user-x', 'user-o');
    const payload = buildStatePayload(state) as any;

    expect(payload.board).toEqual(state.board);
    expect(payload.active_turn).toBe('user-x');
    expect(payload.status).toBe('in_progress');
    expect(payload.move_count).toBe(0);
    expect(payload.timer_remaining).toBeUndefined();
  });

  it('maps player userId/displayName to snake_case keys', () => {
    const state = makeActiveState('user-x', 'user-o');
    const payload = buildStatePayload(state) as any;

    expect(payload.players.X.user_id).toBe('user-x');
    expect(payload.players.X.display_name).toBe('PlayerX');
    expect(payload.players.O.user_id).toBe('user-o');
    expect(payload.players.O.display_name).toBe('PlayerO');
  });

  it('includes timer_remaining for timed mode', () => {
    const state = makeActiveState('user-x', 'user-o', {
      mode: 'timed',
      turnTicksRemaining: 75, // 15s at TICK_RATE=5
    });
    const payload = buildStatePayload(state) as any;

    expect(payload.timer_remaining).toBe(15); // Math.ceil(75 / 5)
  });

  it('returns null players when state.players is null', () => {
    const state = makeActiveState();
    state.players = null;
    const payload = buildStatePayload(state) as any;
    expect(payload.players).toBeNull();
  });
});
