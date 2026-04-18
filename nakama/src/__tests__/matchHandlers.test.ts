import {
  matchInit,
  matchJoinAttempt,
  matchJoin,
  matchLeave,
  matchLoop,
} from '../main';
import {
  mockNk, mockLogger, mockDispatcher, mockCtx,
  makePresence, makeActiveState, makeMessage,
} from './helpers';

const OpCode = { MOVE: 1, UPDATE_STATE: 2, MATCH_OVER: 3, MOVE_ERROR: 4, OPPONENT_DISCONNECTED: 5 } as const;
const X_ID = 'user-x';
const O_ID = 'user-o';

// ── matchInit ─────────────────────────────────────────────────────────────────

describe('matchInit', () => {
  it('returns an empty waiting state in classic mode', () => {
    const { state, tickRate, label } = matchInit(mockCtx(), mockLogger(), mockNk(), { mode: 'classic' });
    const s = state as any;

    expect(s.board).toHaveLength(9);
    expect(s.board.every((c: any) => c === null)).toBe(true);
    expect(s.status).toBe('waiting');
    expect(s.players).toBeNull();
    expect(s.moveCount).toBe(0);
    expect(s.mode).toBe('classic');
    expect(tickRate).toBe(5);
    expect(JSON.parse(label).mode).toBe('classic');
  });

  it('returns timed mode when params.mode is "timed"', () => {
    const { state } = matchInit(mockCtx(), mockLogger(), mockNk(), { mode: 'timed' });
    expect((state as any).mode).toBe('timed');
  });

  it('defaults to classic mode when params is empty', () => {
    const { state } = matchInit(mockCtx(), mockLogger(), mockNk(), {});
    expect((state as any).mode).toBe('classic');
  });
});

// ── matchJoinAttempt ──────────────────────────────────────────────────────────

describe('matchJoinAttempt', () => {
  function waitingState(overrides: Partial<any> = {}) {
    return { board: [], symbolMap: {}, players: null, presences: {}, activeTurn: '', moveCount: 0,
      status: 'waiting', winner: '', startedAt: 0, disconnectedUserId: '', disconnectedTick: 0,
      tickCount: 0, mode: 'classic', turnTicksRemaining: 150, ...overrides };
  }

  it('accepts the first player', () => {
    const state = waitingState();
    const { accept } = matchJoinAttempt(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 0, state, makePresence('p1'), {});
    expect(accept).toBe(true);
  });

  it('accepts the second player', () => {
    const state = waitingState({ presences: { p1: makePresence('p1') } });
    const { accept } = matchJoinAttempt(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 0, state, makePresence('p2'), {});
    expect(accept).toBe(true);
  });

  it('rejects a third player when two are already present', () => {
    const state = waitingState({
      presences: { p1: makePresence('p1'), p2: makePresence('p2') },
    });
    const { accept } = matchJoinAttempt(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 0, state, makePresence('p3'), {});
    expect(accept).toBe(false);
  });

  it('rejects any join when the match is finished', () => {
    const state = waitingState({ status: 'finished' });
    const { accept } = matchJoinAttempt(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 0, state, makePresence('p1'), {});
    expect(accept).toBe(false);
  });
});

// ── matchJoin ─────────────────────────────────────────────────────────────────

describe('matchJoin', () => {
  it('adds the first joining player to presences without starting the game', () => {
    const state: any = makeActiveState(X_ID, O_ID, { status: 'waiting', players: null, presences: {}, symbolMap: {} });
    const dispatcher = mockDispatcher();

    matchJoin(mockCtx(), mockLogger(), mockNk(), dispatcher, 0, state, [makePresence(X_ID)]);

    expect(state.presences[X_ID]).toBeDefined();
    expect(state.status).toBe('waiting');
    expect(dispatcher.broadcastMessage).not.toHaveBeenCalled();
  });

  it('starts the game when two players join, assigns symbols, broadcasts UPDATE_STATE', () => {
    const state: any = {
      board: [null,null,null,null,null,null,null,null,null],
      symbolMap: {}, players: null, presences: {}, activeTurn: '', moveCount: 0,
      status: 'waiting', winner: '', startedAt: 0, disconnectedUserId: '',
      disconnectedTick: 0, tickCount: 0, mode: 'classic', turnTicksRemaining: 150,
    };
    const dispatcher = mockDispatcher();

    matchJoin(mockCtx(), mockLogger(), mockNk(), dispatcher, 0, state,
      [makePresence(X_ID), makePresence(O_ID)]);

    expect(state.status).toBe('in_progress');
    expect(Object.keys(state.presences)).toHaveLength(2);
    expect(['X','O']).toContain(state.symbolMap[X_ID]);
    expect(['X','O']).toContain(state.symbolMap[O_ID]);
    expect(state.symbolMap[X_ID]).not.toBe(state.symbolMap[O_ID]);
    expect(dispatcher.broadcastMessage).toHaveBeenCalledWith(
      OpCode.UPDATE_STATE, expect.any(String), null, null, true,
    );
  });

  it('randomly assigns first turn to either player', () => {
    const activeTurns = new Set<string>();

    for (let i = 0; i < 20; i++) {
      const state: any = {
        board: [null,null,null,null,null,null,null,null,null],
        symbolMap: {}, players: null, presences: {}, activeTurn: '', moveCount: 0,
        status: 'waiting', winner: '', startedAt: 0, disconnectedUserId: '',
        disconnectedTick: 0, tickCount: 0, mode: 'classic', turnTicksRemaining: 150,
      };
      matchJoin(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 0, state,
        [makePresence(X_ID), makePresence(O_ID)]);
      activeTurns.add(state.activeTurn);
    }

    // Over 20 games, both players should have gone first at least once
    expect(activeTurns.size).toBe(2);
  });
});

// ── matchLeave ────────────────────────────────────────────────────────────────

describe('matchLeave', () => {
  it('removes the leaving player from presences', () => {
    const state = makeActiveState(X_ID, O_ID) as any;
    matchLeave(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 0, state, [makePresence(X_ID)]);
    expect(state.presences[X_ID]).toBeUndefined();
  });

  it('does nothing special when game is not in_progress', () => {
    const state = makeActiveState(X_ID, O_ID, { status: 'waiting' }) as any;
    const dispatcher = mockDispatcher();
    matchLeave(mockCtx(), mockLogger(), mockNk(), dispatcher, 0, state, [makePresence(X_ID)]);
    expect(dispatcher.broadcastMessage).not.toHaveBeenCalled();
    expect(state.disconnectedUserId).toBe('');
  });

  it('starts a grace period on first disconnect during active game', () => {
    const state = makeActiveState(X_ID, O_ID) as any;
    const dispatcher = mockDispatcher();
    matchLeave(mockCtx(), mockLogger(), mockNk(), dispatcher, 10, state, [makePresence(X_ID)]);

    expect(state.disconnectedUserId).toBe(X_ID);
    expect(state.disconnectedTick).toBe(state.tickCount); // tickCount not incremented in matchLeave
    expect(dispatcher.broadcastMessage).toHaveBeenCalledWith(
      OpCode.OPPONENT_DISCONNECTED, expect.any(String), null, null, true,
    );
    const payload = JSON.parse(dispatcher.broadcastMessage.mock.calls[0][1]);
    expect(payload.grace_seconds).toBe(15); // GRACE_TICKS(75) / TICK_RATE(5)
  });

  it('abandons the match when second player also leaves during grace', () => {
    const state = makeActiveState(X_ID, O_ID, { disconnectedUserId: X_ID, disconnectedTick: 5 }) as any;
    const dispatcher = mockDispatcher();
    matchLeave(mockCtx(), mockLogger(), mockNk(), dispatcher, 5, state, [makePresence(O_ID)]);

    expect(state.status).toBe('finished');
    expect(state.disconnectedUserId).toBe('');
    // No OPPONENT_DISCONNECTED or MATCH_OVER broadcast for double-disconnect
    expect(dispatcher.broadcastMessage).not.toHaveBeenCalled();
  });
});

// ── matchLoop ─────────────────────────────────────────────────────────────────

describe('matchLoop', () => {
  // ── Grace period ────────────────────────────────────────────────────────
  describe('grace period', () => {
    it('continues the match while grace ticks remain', () => {
      const state = makeActiveState(X_ID, O_ID, {
        disconnectedUserId: X_ID,
        disconnectedTick: 0,
        tickCount: 10, // 10 ticks elapsed, grace = 75 ticks
      }) as any;
      const result = matchLoop(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 10, state, []);
      expect(result).not.toBeNull();
      expect(state.status).toBe('in_progress');
    });

    it('finalizes with remaining player as winner when grace expires', () => {
      const nk = mockNk({ storageRead: jest.fn().mockReturnValue([]) });
      const dispatcher = mockDispatcher();
      const state = makeActiveState(X_ID, O_ID, {
        disconnectedUserId: X_ID,
        disconnectedTick: 0,
        tickCount: 74, // one tick before grace ends
      }) as any;
      delete state.presences[X_ID]; // X already left via matchLeave; only O is present

      // Tick 75 — grace expires
      state.tickCount++;
      const result = matchLoop(mockCtx(), mockLogger(), nk, dispatcher, 75, state, []);

      expect(state.status).toBe('finished');
      // O is the remaining player (X disconnected)
      const matchOverCall = dispatcher.broadcastMessage.mock.calls.find(
        (c: any[]) => c[0] === OpCode.MATCH_OVER,
      );
      expect(matchOverCall).toBeDefined();
      const payload = JSON.parse(matchOverCall[1]);
      expect(payload.result).toBe('win'); // O wins
    });

    it('returns null (terminates match) after finalization via grace', () => {
      const nk = mockNk({ storageRead: jest.fn().mockReturnValue([]) });
      const state = makeActiveState(X_ID, O_ID, {
        disconnectedUserId: X_ID,
        disconnectedTick: 0,
        tickCount: 74,
      }) as any;
      delete state.presences[X_ID]; // X already left
      state.tickCount++;
      const result = matchLoop(mockCtx(), mockLogger(), nk, mockDispatcher(), 75, state, []);
      expect(result).toBeNull();
    });
  });

  // ── Move validation ──────────────────────────────────────────────────────
  describe('move validation', () => {
    function run(stateOverrides: Partial<any> = {}, messages: nkruntime.MatchMessage[] = []) {
      const nk = mockNk({ storageRead: jest.fn().mockReturnValue([]) });
      const dispatcher = mockDispatcher();
      const state = makeActiveState(X_ID, O_ID, stateOverrides) as any;
      const result = matchLoop(mockCtx(), mockLogger(), nk, dispatcher, 1, state, messages);
      return { state, dispatcher, result, nk };
    }

    it('returns MOVE_ERROR:game_over when game is not in_progress', () => {
      const msg = makeMessage(OpCode.MOVE, { position: 0 }, X_ID);
      const { dispatcher } = run({ status: 'finished' }, [msg]);

      const errorCall = dispatcher.broadcastMessage.mock.calls.find(
        (c: any[]) => c[0] === OpCode.MOVE_ERROR,
      );
      expect(errorCall).toBeDefined();
      expect(JSON.parse(errorCall[1]).error).toBe('game_over');
    });

    it('returns MOVE_ERROR:not_your_turn when wrong player moves', () => {
      const msg = makeMessage(OpCode.MOVE, { position: 0 }, O_ID); // O tries when it's X's turn
      const { dispatcher } = run({ activeTurn: X_ID }, [msg]);

      const errorCall = dispatcher.broadcastMessage.mock.calls.find(
        (c: any[]) => c[0] === OpCode.MOVE_ERROR,
      );
      expect(JSON.parse(errorCall[1]).error).toBe('not_your_turn');
    });

    it('returns MOVE_ERROR:invalid_move for position out of range', () => {
      const msg = makeMessage(OpCode.MOVE, { position: 9 }, X_ID);
      const { dispatcher } = run({}, [msg]);

      const errorCall = dispatcher.broadcastMessage.mock.calls.find(
        (c: any[]) => c[0] === OpCode.MOVE_ERROR,
      );
      expect(JSON.parse(errorCall[1]).error).toBe('invalid_move');
    });

    it('returns MOVE_ERROR:invalid_move for non-numeric position', () => {
      const msg = makeMessage(OpCode.MOVE, { position: 'a' }, X_ID);
      const { dispatcher } = run({}, [msg]);

      const errorCall = dispatcher.broadcastMessage.mock.calls.find(
        (c: any[]) => c[0] === OpCode.MOVE_ERROR,
      );
      expect(JSON.parse(errorCall[1]).error).toBe('invalid_move');
    });

    it('returns MOVE_ERROR:invalid_move for malformed JSON in message data', () => {
      const msg = makeMessage(OpCode.MOVE, { position: 4 }, X_ID);
      // Corrupt the data
      (msg as any).data = Buffer.from('not json').buffer;
      const { dispatcher } = run({}, [msg]);

      const errorCall = dispatcher.broadcastMessage.mock.calls.find(
        (c: any[]) => c[0] === OpCode.MOVE_ERROR,
      );
      expect(JSON.parse(errorCall[1]).error).toBe('invalid_move');
    });

    it('returns MOVE_ERROR:cell_occupied when target cell is taken', () => {
      const msg = makeMessage(OpCode.MOVE, { position: 4 }, X_ID);
      const board = [null,null,null,null,'O',null,null,null,null]; // cell 4 taken
      const { dispatcher } = run({ board }, [msg]);

      const errorCall = dispatcher.broadcastMessage.mock.calls.find(
        (c: any[]) => c[0] === OpCode.MOVE_ERROR,
      );
      expect(JSON.parse(errorCall[1]).error).toBe('cell_occupied');
    });

    it('ignores messages with unrecognised op codes', () => {
      const msg = makeMessage(99, { position: 0 }, X_ID);
      const { dispatcher } = run({}, [msg]);
      expect(dispatcher.broadcastMessage).not.toHaveBeenCalled();
    });
  });

  // ── Valid moves ──────────────────────────────────────────────────────────
  describe('valid moves', () => {
    function run(stateOverrides: Partial<any> = {}, messages: nkruntime.MatchMessage[] = []) {
      const nk = mockNk({ storageRead: jest.fn().mockReturnValue([]) });
      const dispatcher = mockDispatcher();
      const state = makeActiveState(X_ID, O_ID, stateOverrides) as any;
      const result = matchLoop(mockCtx(), mockLogger(), nk, dispatcher, 1, state, messages);
      return { state, dispatcher, result, nk };
    }

    it('places the symbol on the board and switches turn', () => {
      const msg = makeMessage(OpCode.MOVE, { position: 4 }, X_ID);
      const { state, dispatcher } = run({ activeTurn: X_ID }, [msg]);

      expect(state.board[4]).toBe('X');
      expect(state.activeTurn).toBe(O_ID);
      expect(state.moveCount).toBe(1);

      const updateCall = dispatcher.broadcastMessage.mock.calls.find(
        (c: any[]) => c[0] === OpCode.UPDATE_STATE,
      );
      expect(updateCall).toBeDefined();
    });

    it('increments tickCount on every loop call', () => {
      const state = makeActiveState(X_ID, O_ID, { tickCount: 5 }) as any;
      matchLoop(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 6, state, []);
      expect(state.tickCount).toBe(6);
    });

    it('continues returning state (not null) while game is in_progress', () => {
      const msg = makeMessage(OpCode.MOVE, { position: 0 }, X_ID);
      const { result } = run({ activeTurn: X_ID }, [msg]);
      expect(result).not.toBeNull();
    });
  });

  // ── Win detection ────────────────────────────────────────────────────────
  describe('win detection', () => {
    it('finalizes and returns null when a winning move is made', () => {
      const nk = mockNk({ storageRead: jest.fn().mockReturnValue([]) });
      const dispatcher = mockDispatcher();
      //  X | X | _   → X plays position 2 to win row 0
      const state = makeActiveState(X_ID, O_ID, {
        board: ['X','X',null,'O','O',null,null,null,null],
        activeTurn: X_ID,
        moveCount: 4,
      }) as any;

      const msg = makeMessage(OpCode.MOVE, { position: 2 }, X_ID);
      const result = matchLoop(mockCtx(), mockLogger(), nk, dispatcher, 1, state, [msg]);

      expect(state.status).toBe('finished');
      expect(result).toBeNull();

      const matchOverCall = dispatcher.broadcastMessage.mock.calls.find(
        (c: any[]) => c[0] === OpCode.MATCH_OVER,
      );
      expect(matchOverCall).toBeDefined();
      const xPayload = JSON.parse(matchOverCall[1]);
      expect(xPayload.result).toBe('win');
    });

    it('broadcasts UPDATE_STATE with final board before MATCH_OVER', () => {
      const nk = mockNk({ storageRead: jest.fn().mockReturnValue([]) });
      const dispatcher = mockDispatcher();
      const state = makeActiveState(X_ID, O_ID, {
        board: ['X','X',null,'O','O',null,null,null,null],
        activeTurn: X_ID,
        moveCount: 4,
      }) as any;

      matchLoop(mockCtx(), mockLogger(), nk, dispatcher, 1, state,
        [makeMessage(OpCode.MOVE, { position: 2 }, X_ID)]);

      const opCodes = dispatcher.broadcastMessage.mock.calls.map((c: any[]) => c[0]);
      const updateIdx = opCodes.indexOf(OpCode.UPDATE_STATE);
      const overIdx   = opCodes.indexOf(OpCode.MATCH_OVER);
      expect(updateIdx).toBeGreaterThanOrEqual(0);
      expect(overIdx).toBeGreaterThan(updateIdx); // UPDATE_STATE sent before MATCH_OVER
    });
  });

  // ── Draw detection ───────────────────────────────────────────────────────
  describe('draw detection', () => {
    it('finalizes as draw when move count reaches 9 with no winner', () => {
      const nk = mockNk({ storageRead: jest.fn().mockReturnValue([]) });
      const dispatcher = mockDispatcher();
      // Board has 8 moves, one empty at position 8 — filling it creates no winner
      //  O | X | O
      //  X | X | O
      //  X | O | _   → X fills pos 8: O|X|O / X|X|O / X|O|X — no three-in-a-row
      const state = makeActiveState(X_ID, O_ID, {
        board: ['O','X','O', 'X','X','O', 'X','O', null],
        activeTurn: X_ID,
        moveCount: 8,
      }) as any;

      const msg = makeMessage(OpCode.MOVE, { position: 8 }, X_ID);
      const result = matchLoop(mockCtx(), mockLogger(), nk, dispatcher, 1, state, [msg]);

      expect(state.status).toBe('finished');
      expect(result).toBeNull();

      const matchOverCall = dispatcher.broadcastMessage.mock.calls.find(
        (c: any[]) => c[0] === OpCode.MATCH_OVER,
      );
      expect(matchOverCall).toBeDefined();
      // Both players get 'draw'
      const payload = JSON.parse(matchOverCall[1]);
      expect(payload.result).toBe('draw');
    });

    it('logs "Draw detected" when a draw is reached', () => {
      const nk = mockNk({ storageRead: jest.fn().mockReturnValue([]) });
      const logger = mockLogger();
      const state = makeActiveState(X_ID, O_ID, {
        board: ['O','X','O', 'X','X','O', 'X','O', null],
        activeTurn: X_ID,
        moveCount: 8,
      }) as any;

      matchLoop(mockCtx(), logger, nk, mockDispatcher(), 1, state,
        [makeMessage(OpCode.MOVE, { position: 8 }, X_ID)]);

      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining('Draw detected'), expect.anything(),
      );
    });
  });

  // ── Finished match ───────────────────────────────────────────────────────
  describe('finished match', () => {
    it('returns null immediately when match is already finished', () => {
      const state = makeActiveState(X_ID, O_ID, { status: 'finished' }) as any;
      const result = matchLoop(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 1, state, []);
      expect(result).toBeNull();
    });
  });

  // ── Timed mode ───────────────────────────────────────────────────────────
  describe('timed mode', () => {
    it('decrements turnTicksRemaining each tick', () => {
      const state = makeActiveState(X_ID, O_ID, {
        mode: 'timed',
        turnTicksRemaining: 100,
      }) as any;
      matchLoop(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 1, state, []);
      expect(state.turnTicksRemaining).toBe(99);
    });

    it('switches turn and resets timer when turn timer expires', () => {
      const dispatcher = mockDispatcher();
      const state = makeActiveState(X_ID, O_ID, {
        mode: 'timed',
        turnTicksRemaining: 1,
        activeTurn: X_ID,
      }) as any;

      matchLoop(mockCtx(), mockLogger(), mockNk(), dispatcher, 1, state, []);

      expect(state.activeTurn).toBe(O_ID);
      expect(state.turnTicksRemaining).toBe(150); // TIMED_MODE_TURN_TICKS = 30s * 5 ticks/s
    });

    it('resets the turn timer after a valid move in timed mode', () => {
      const state = makeActiveState(X_ID, O_ID, {
        mode: 'timed',
        turnTicksRemaining: 50,
        activeTurn: X_ID,
      }) as any;

      const msg = makeMessage(OpCode.MOVE, { position: 0 }, X_ID);
      matchLoop(mockCtx(), mockLogger(), mockNk(), mockDispatcher(), 1, state, [msg]);

      expect(state.turnTicksRemaining).toBe(150);
    });
  });
});
