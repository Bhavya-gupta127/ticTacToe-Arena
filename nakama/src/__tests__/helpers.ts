// ── Shared test helpers & mock factories ──────────────────────────────────────

/** Encode a JS object as an ArrayBuffer the same way nakama-js SDK does. */
export function encodeMessage(data: object): ArrayBuffer {
  const json = JSON.stringify(data);
  const buf = Buffer.from(json, 'utf8');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

/** Build a mock MatchMessage as the goja runtime delivers it. */
export function makeMessage(
  opCode: number,
  data: object,
  senderUserId: string,
  senderUsername = 'player',
): nkruntime.MatchMessage {
  return {
    sender: makePresence(senderUserId, senderUsername),
    persistence: false,
    status: '',
    opCode,
    data: encodeMessage(data) as unknown as string, // typed as string; actually ArrayBuffer at runtime
    reliable: true,
    receiveTimeMs: Date.now(),
  };
}

/** Build a minimal Presence object. */
export function makePresence(userId: string, username = 'player'): nkruntime.Presence {
  return { userId, sessionId: `sess-${userId}`, username, node: 'node1' };
}

/** Build an in-progress MatchState with two players ready. */
export function makeActiveState(
  xUserId = 'user-x',
  oUserId = 'user-o',
  overrides: Partial<any> = {},
): any {
  const presences: Record<string, nkruntime.Presence> = {
    [xUserId]: makePresence(xUserId, 'PlayerX'),
    [oUserId]: makePresence(oUserId, 'PlayerO'),
  };
  return {
    board: [null, null, null, null, null, null, null, null, null],
    symbolMap: { [xUserId]: 'X', [oUserId]: 'O' },
    players: {
      X: { userId: xUserId, displayName: 'PlayerX' },
      O: { userId: oUserId, displayName: 'PlayerO' },
    },
    presences,
    activeTurn: xUserId,
    moveCount: 0,
    status: 'in_progress',
    winner: '',
    startedAt: Date.now() - 5000,
    disconnectedUserId: '',
    disconnectedTick: 0,
    tickCount: 0,
    mode: 'classic',
    turnTicksRemaining: 150,
    ...overrides,
  };
}

// ── Mock factories ────────────────────────────────────────────────────────────

export function mockNk(overrides: Partial<any> = {}): jest.Mocked<any> {
  return {
    storageRead: jest.fn().mockReturnValue([]),
    storageWrite: jest.fn(),
    leaderboardRecordWrite: jest.fn(),
    leaderboardCreate: jest.fn(),
    leaderboardRecordsList: jest.fn().mockReturnValue({ records: [] }),
    notificationsSend: jest.fn(),
    matchCreate: jest.fn().mockReturnValue('match-id-1'),
    ...overrides,
  };
}

export function mockLogger(): jest.Mocked<any> {
  return {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };
}

export function mockDispatcher(): jest.Mocked<any> {
  return {
    broadcastMessage: jest.fn(),
    matchKick: jest.fn(),
    matchLabelUpdate: jest.fn(),
  };
}

export function mockCtx(userId = 'ctx-user-id'): any {
  return { userId, username: 'ctx-user', node: 'node1', sessionId: 'sess-ctx' };
}
