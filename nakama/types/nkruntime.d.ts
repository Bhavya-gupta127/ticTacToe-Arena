// Nakama TypeScript Runtime Type Declarations
// Source: https://github.com/heroiclabs/nakama-common/blob/master/runtime/runtime.d.ts
// Trimmed to the subset used by this project.

declare namespace nkruntime {

  // ── Primitives ─────────────────────────────────────────────────────────────

  type MatchState = { [key: string]: any };

  interface Context {
    env: { [key: string]: string };
    executionMode: string;
    node: string;
    version: string;
    headers?: { [key: string]: string[] };
    queryParams?: { [key: string]: string[] };
    userId: string;
    username: string;
    vars?: { [key: string]: string };
    userSessionExp: number;
    sessionId: string;
    clientIp: string;
    clientPort: string;
    matchId: string;
    matchNode: string;
    matchLabel: string;
    matchTickRate: number;
    lang: string;
  }

  interface Logger {
    debug(format: string, ...params: any[]): void;
    info(format: string, ...params: any[]): void;
    warn(format: string, ...params: any[]): void;
    error(format: string, ...params: any[]): void;
  }

  // ── Presence / match ───────────────────────────────────────────────────────

  interface Presence {
    userId: string;
    sessionId: string;
    username: string;
    node: string;
    status?: string;
  }

  interface MatchmakerResult {
    presences: MatchmakerPresence[];
    properties: { [key: string]: any };
    ticket: string;
  }

  interface MatchmakerPresence {
    userId: string;
    sessionId: string;
    username: string;
    node: string;
    properties: { [key: string]: any };
  }

  // ── Storage ────────────────────────────────────────────────────────────────

  interface StorageReadRequest {
    collection: string;
    key: string;
    userId: string;
  }

  interface StorageObject {
    collection: string;
    key: string;
    userId: string;
    value: string;
    version: string;
    permissionRead: number;
    permissionWrite: number;
    createTime?: number;
    updateTime?: number;
  }

  interface StorageWriteRequest {
    collection: string;
    key: string;
    userId: string;
    value: string;
    version?: string;
    permissionRead: number;
    permissionWrite: number;
  }

  interface StorageWriteAck {
    collection: string;
    key: string;
    userId: string;
    version: string;
  }

  // ── Leaderboard ────────────────────────────────────────────────────────────

  interface LeaderboardRecord {
    leaderboardId: string;
    ownerId: string;
    username?: string;
    score: number;
    subscore: number;
    numScore: number;
    metadata?: { [key: string]: any };
    createTime?: number;
    updateTime?: number;
    expiryTime?: number;
    rank: number;
  }

  interface LeaderboardRecordList {
    records: LeaderboardRecord[];
    ownerRecords: LeaderboardRecord[];
    prevCursor?: string;
    nextCursor?: string;
  }

  // ── Match dispatcher ───────────────────────────────────────────────────────

  interface MatchDispatcher {
    broadcastMessage(
      opCode: number,
      data: string | null,
      presences: Presence[] | null,
      sender: Presence | null,
      reliable?: boolean
    ): void;
    matchKick(presences: Presence[]): void;
    matchLabelUpdate(label: string): void;
  }

  // ── Match message ──────────────────────────────────────────────────────────

  interface MatchMessage {
    sender: Presence;
    persistence: boolean;
    status: string;
    opCode: number;
    data: string;
    reliable: boolean;
    receiveTimeMs: number;
  }

  // ── Match lifecycle return types ───────────────────────────────────────────

  interface MatchInitResult {
    state: MatchState;
    tickRate: number;
    label: string;
  }

  interface MatchJoinAttemptResult {
    state: MatchState;
    accept: boolean;
    rejectMessage?: string;
  }

  interface MatchJoinResult {
    state: MatchState;
  }

  interface MatchLeaveResult {
    state: MatchState;
  }

  interface MatchLoopResult {
    state: MatchState;
  }

  interface MatchSignalResult {
    state: MatchState;
    data?: string;
  }

  interface MatchTerminateResult {
    state: MatchState;
  }

  // ── Match lifecycle function types ─────────────────────────────────────────

  type MatchInitFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    params: { [key: string]: string }
  ) => MatchInitResult;

  type MatchJoinAttemptFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: MatchState,
    presence: Presence,
    metadata: { [key: string]: any }
  ) => MatchJoinAttemptResult | null;

  type MatchJoinFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: MatchState,
    presences: Presence[]
  ) => MatchJoinResult | null;

  type MatchLeaveFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: MatchState,
    presences: Presence[]
  ) => MatchLeaveResult | null;

  type MatchLoopFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: MatchState,
    messages: MatchMessage[]
  ) => MatchLoopResult | null;

  type MatchSignalFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: MatchState,
    data: string
  ) => MatchSignalResult | null;

  type MatchTerminateFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: MatchState,
    graceSeconds: number
  ) => MatchTerminateResult | null;

  interface MatchHandler {
    matchInit: MatchInitFunction;
    matchJoinAttempt: MatchJoinAttemptFunction;
    matchJoin: MatchJoinFunction;
    matchLeave: MatchLeaveFunction;
    matchLoop: MatchLoopFunction;
    matchSignal: MatchSignalFunction;
    matchTerminate: MatchTerminateFunction;
  }

  // ── Other function types ───────────────────────────────────────────────────

  type MatchmakerMatchedFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    matches: MatchmakerResult[]
  ) => string | void;

  type RpcFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    payload: string
  ) => string;

  type InitModule = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    initializer: Initializer
  ) => Error | void;

  // ── Initializer ───────────────────────────────────────────────────────────

  interface Initializer {
    registerMatch(name: string, handlers: MatchHandler): void;
    registerMatchmakerMatched(fn: MatchmakerMatchedFunction): void;
    registerRpc(id: string, fn: RpcFunction): void;
    registerAfterGetAccount(fn: Function): void;
    registerBeforeAuthenticate(fn: Function): void;
  }

  // ── Nakama runtime API ─────────────────────────────────────────────────────

  interface Nakama {
    // Storage
    storageRead(reads: StorageReadRequest[]): StorageObject[];
    storageWrite(writes: StorageWriteRequest[]): StorageWriteAck[];
    storageDelete(deletes: StorageDeleteRequest[]): void;

    // Leaderboard
    leaderboardCreate(
      id: string,
      authoritative: boolean,
      sortOrder: 'asc' | 'desc',
      operator: 'best' | 'set' | 'incr' | 'decr',
      resetSchedule: string,
      metadata: boolean
    ): void;
    leaderboardRecordWrite(
      id: string,
      ownerId: string,
      username: string,
      score: number,
      subscore: { [key: string]: any },
      metadata: { [key: string]: any }
    ): LeaderboardRecord;
    leaderboardRecordsList(
      id: string,
      ownerIds: string[],
      limit: number,
      cursor: string,
      expiry: number
    ): LeaderboardRecordList;
    leaderboardDelete(id: string): void;

    // Match
    matchCreate(module: string, params?: { [key: string]: string }): string;
    matchGet(id: string): Match;
    matchList(
      limit: number,
      authoritative?: boolean,
      label?: string,
      minSize?: number,
      maxSize?: number,
      query?: string
    ): Match[];

    // Account / user
    accountGetId(userId: string): Account;
    accountsGetId(userIds: string[]): Account[];
    usersGetId(userIds: string[]): User[];
    usersGetUsername(usernames: string[]): User[];
    accountUpdateId(
      userId: string,
      username?: string | null,
      displayName?: string | null,
      timezone?: string | null,
      location?: string | null,
      langTag?: string | null,
      avatarUrl?: string | null,
      metadata?: { [key: string]: any } | null
    ): void;

    // Notifications
    notificationsSend(notifications: NotificationSend[]): void;

    // Utility
    uuidV4(): string;
    cronNext(expression: string, timestamp: number): number;
    sqlExec(query: string, parameters?: any[]): SqlExecResult;
    sqlQuery(query: string, parameters?: any[]): SqlQueryResult;
  }

  // ── Supporting types ───────────────────────────────────────────────────────

  interface StorageDeleteRequest {
    collection: string;
    key: string;
    userId: string;
    version?: string;
  }

  interface Match {
    matchId: string;
    authoritative: boolean;
    label?: string;
    size: number;
    tickRate?: number;
    handlerName?: string;
  }

  interface Account {
    user: User;
    wallet?: string;
    email?: string;
    devices?: Device[];
    customId?: string;
    verifyTime?: number;
    disableTime?: number;
  }

  interface User {
    userId: string;
    username: string;
    displayName?: string;
    avatarUrl?: string;
    langTag?: string;
    location?: string;
    timezone?: string;
    metadata?: { [key: string]: any };
    facebookId?: string;
    googleId?: string;
    gamecenterId?: string;
    steamId?: string;
    online: boolean;
    edgeCount: number;
    createTime?: number;
    updateTime?: number;
  }

  interface Device {
    id: string;
  }

  interface NotificationSend {
    userId: string;
    subject: string;
    content: { [key: string]: any };
    code: number;
    senderId?: string;
    persistent?: boolean;
  }

  interface SqlExecResult {
    rowsAffected: number;
  }

  interface SqlQueryResult {
    rows: any[][];
  }
}
