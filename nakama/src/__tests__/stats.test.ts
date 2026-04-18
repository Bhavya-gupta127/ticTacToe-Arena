import { readPlayerStats, writePlayerStats, finalizeMatch } from '../main';
import { mockNk, mockLogger, mockDispatcher, makePresence, makeActiveState } from './helpers';

const COLLECTION = 'player_stats';
const STATS_KEY   = 'stats';

// ── readPlayerStats ───────────────────────────────────────────────────────────

describe('readPlayerStats', () => {
  it('returns zero defaults for a first-time player (empty storage)', () => {
    const nk = mockNk({ storageRead: jest.fn().mockReturnValue([]) });
    const stats = readPlayerStats(nk, 'new-user');

    expect(stats).toEqual({ wins: 0, losses: 0, draws: 0, score: 0, total_time_played_seconds: 0 });
  });

  it('returns zero defaults when storageRead throws', () => {
    const nk = mockNk({ storageRead: jest.fn().mockImplementation(() => { throw new Error('db error'); }) });
    const stats = readPlayerStats(nk, 'user-1');

    expect(stats).toEqual({ wins: 0, losses: 0, draws: 0, score: 0, total_time_played_seconds: 0 });
  });

  it('parses stats correctly when stored value is a JSON string', () => {
    const stored = { wins: 3, losses: 1, draws: 2, score: 700, total_time_played_seconds: 180 };
    const nk = mockNk({
      storageRead: jest.fn().mockReturnValue([
        { collection: COLLECTION, key: STATS_KEY, value: JSON.stringify(stored) },
      ]),
    });
    const stats = readPlayerStats(nk, 'user-1');

    expect(stats).toEqual(stored);
  });

  it('parses stats correctly when Nakama returns an already-parsed object', () => {
    const stored = { wins: 5, losses: 0, draws: 1, score: 1050, total_time_played_seconds: 300 };
    const nk = mockNk({
      storageRead: jest.fn().mockReturnValue([
        { collection: COLLECTION, key: STATS_KEY, value: stored }, // object, not string
      ]),
    });
    const stats = readPlayerStats(nk, 'user-1');

    expect(stats).toEqual(stored);
  });

  it('coerces string numeric fields to numbers', () => {
    const stored = { wins: '2', losses: '1', draws: '0', score: '400', total_time_played_seconds: '90' };
    const nk = mockNk({
      storageRead: jest.fn().mockReturnValue([
        { collection: COLLECTION, key: STATS_KEY, value: stored },
      ]),
    });
    const stats = readPlayerStats(nk, 'user-1');

    expect(typeof stats.score).toBe('number');
    expect(stats.score).toBe(400);
  });

  it('falls back to zero for corrupted / unparseable storage values', () => {
    const nk = mockNk({
      storageRead: jest.fn().mockReturnValue([
        { collection: COLLECTION, key: STATS_KEY, value: '!!invalid json!!' },
      ]),
    });
    const stats = readPlayerStats(nk, 'user-1');

    expect(stats).toEqual({ wins: 0, losses: 0, draws: 0, score: 0, total_time_played_seconds: 0 });
  });
});

// ── writePlayerStats ──────────────────────────────────────────────────────────

describe('writePlayerStats', () => {
  const stats = { wins: 2, losses: 1, draws: 0, score: 400, total_time_played_seconds: 120 };

  it('calls storageWrite and leaderboardRecordWrite on success', () => {
    const nk = mockNk();
    const logger = mockLogger();
    writePlayerStats(nk, logger, 'user-1', stats);

    expect(nk.storageWrite).toHaveBeenCalledTimes(1);
    expect(nk.storageWrite).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ userId: 'user-1', collection: COLLECTION, key: STATS_KEY }),
      ]),
    );
    expect(nk.leaderboardRecordWrite).toHaveBeenCalledTimes(1);
    expect(nk.leaderboardRecordWrite).toHaveBeenCalledWith(
      'global_score', 'user-1', '', 400, 0, {},
    );
  });

  it('logs an error and does not throw when storageWrite fails', () => {
    const nk = mockNk({ storageWrite: jest.fn().mockImplementation(() => { throw new Error('disk full'); }) });
    const logger = mockLogger();

    expect(() => writePlayerStats(nk, logger, 'user-1', stats)).not.toThrow();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('logs an error and does not throw when leaderboardRecordWrite fails', () => {
    const nk = mockNk({ leaderboardRecordWrite: jest.fn().mockImplementation(() => { throw new Error('lb error'); }) });
    const logger = mockLogger();

    expect(() => writePlayerStats(nk, logger, 'user-1', stats)).not.toThrow();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('passes 0 to leaderboard when score is NaN', () => {
    const nk = mockNk();
    const logger = mockLogger();
    writePlayerStats(nk, logger, 'user-1', { ...stats, score: NaN });

    expect(nk.leaderboardRecordWrite).toHaveBeenCalledWith(
      'global_score', 'user-1', '', 0, 0, {},
    );
  });
});

// ── finalizeMatch ─────────────────────────────────────────────────────────────

describe('finalizeMatch', () => {
  const xUserId = 'user-x';
  const oUserId = 'user-o';

  function setup() {
    const state = makeActiveState(xUserId, oUserId);
    const nk = mockNk({ storageRead: jest.fn().mockReturnValue([]) });
    const logger = mockLogger();
    const dispatcher = mockDispatcher();
    return { state, nk, logger, dispatcher };
  }

  it('sets state.status to finished', () => {
    const { state, nk, logger, dispatcher } = setup();
    finalizeMatch(nk, logger, dispatcher, state, xUserId);
    expect(state.status).toBe('finished');
  });

  it('records the winner on the state', () => {
    const { state, nk, logger, dispatcher } = setup();
    finalizeMatch(nk, logger, dispatcher, state, xUserId);
    expect(state.winner).toBe(xUserId);
  });

  it('broadcasts MATCH_OVER to X when X wins', () => {
    const { state, nk, logger, dispatcher } = setup();
    finalizeMatch(nk, logger, dispatcher, state, xUserId);

    const calls = dispatcher.broadcastMessage.mock.calls;
    const xCall = calls.find((c: any[]) => c[2]?.[0]?.userId === xUserId);
    expect(xCall).toBeDefined();

    const xPayload = JSON.parse(xCall[1]);
    expect(xPayload.result).toBe('win');
    expect(xPayload.points_gained).toBe(200);
    expect(xPayload.winner_id).toBe(xUserId);
  });

  it('broadcasts MATCH_OVER to O with lose when X wins', () => {
    const { state, nk, logger, dispatcher } = setup();
    finalizeMatch(nk, logger, dispatcher, state, xUserId);

    const calls = dispatcher.broadcastMessage.mock.calls;
    const oCall = calls.find((c: any[]) => c[2]?.[0]?.userId === oUserId);
    expect(oCall).toBeDefined();

    const oPayload = JSON.parse(oCall[1]);
    expect(oPayload.result).toBe('lose');
    expect(oPayload.points_gained).toBe(0);
  });

  it('broadcasts MATCH_OVER with result=draw and 50 pts to both players when draw', () => {
    const { state, nk, logger, dispatcher } = setup();
    finalizeMatch(nk, logger, dispatcher, state, ''); // '' = draw

    const calls = dispatcher.broadcastMessage.mock.calls;
    expect(calls).toHaveLength(2); // both players notified

    for (const call of calls) {
      const payload = JSON.parse(call[1]);
      expect(payload.result).toBe('draw');
      expect(payload.points_gained).toBe(50);
    }
  });

  it('updates and persists stats for both players', () => {
    const { state, nk, logger, dispatcher } = setup();
    finalizeMatch(nk, logger, dispatcher, state, xUserId);

    // storageWrite called once per player
    expect(nk.storageWrite).toHaveBeenCalledTimes(2);
    // leaderboard updated once per player
    expect(nk.leaderboardRecordWrite).toHaveBeenCalledTimes(2);
  });

  it('increments winner wins and loser losses in persisted stats', () => {
    const { state, nk, logger, dispatcher } = setup();
    finalizeMatch(nk, logger, dispatcher, state, xUserId);

    const xWrite = nk.storageWrite.mock.calls.find(
      (c: any[]) => c[0][0].userId === xUserId,
    );
    const oWrite = nk.storageWrite.mock.calls.find(
      (c: any[]) => c[0][0].userId === oUserId,
    );

    // value passed to storageWrite — raw object (goja marshals it)
    const xStats = xWrite[0][0].value;
    const oStats = oWrite[0][0].value;
    expect(xStats.wins).toBe(1);
    expect(xStats.losses).toBe(0);
    expect(oStats.wins).toBe(0);
    expect(oStats.losses).toBe(1);
  });

  it('returns early and does nothing when state.players is null', () => {
    const { state, nk, logger, dispatcher } = setup();
    state.players = null;
    finalizeMatch(nk, logger, dispatcher, state, xUserId);

    expect(dispatcher.broadcastMessage).not.toHaveBeenCalled();
    expect(nk.storageWrite).not.toHaveBeenCalled();
  });

  it('only broadcasts to players that still have a presence', () => {
    const { state, nk, logger, dispatcher } = setup();
    // Simulate O disconnected — remove from presences
    delete state.presences[oUserId];
    finalizeMatch(nk, logger, dispatcher, state, xUserId);

    expect(dispatcher.broadcastMessage).toHaveBeenCalledTimes(1);
    const call = dispatcher.broadcastMessage.mock.calls[0];
    expect(call[2][0].userId).toBe(xUserId);
  });
});
