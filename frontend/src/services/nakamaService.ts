import { Client, Session, Socket, MatchmakerMatched, MatchData } from '@heroiclabs/nakama-js';

const HOST = import.meta.env.VITE_NAKAMA_HOST || '127.0.0.1';
const PORT = import.meta.env.VITE_NAKAMA_PORT || '7350';
const SERVER_KEY = import.meta.env.VITE_NAKAMA_SERVER_KEY || 'defaultkey';
const USE_SSL = import.meta.env.VITE_NAKAMA_USE_SSL === 'true';

const DEVICE_ID_KEY = 'ttt_device_id';
const SESSION_TOKEN_KEY = 'ttt_session_token';
const SESSION_REFRESH_KEY = 'ttt_session_refresh';
const NICKNAME_KEY = 'ttt_nickname';

// ---------------------------------------------------------------------------
// Client singleton
// ---------------------------------------------------------------------------

let _client: Client | null = null;

export function getClient(): Client {
  if (!_client) {
    _client = new Client(SERVER_KEY, HOST, PORT, USE_SSL);
  }
  return _client;
}

// ---------------------------------------------------------------------------
// Device ID persistence
// ---------------------------------------------------------------------------

export function getOrCreateDeviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

// ---------------------------------------------------------------------------
// Nickname persistence
// ---------------------------------------------------------------------------

export function getSavedNickname(): string | null {
  return localStorage.getItem(NICKNAME_KEY);
}

export function saveNickname(nickname: string): void {
  localStorage.setItem(NICKNAME_KEY, nickname);
}

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

export async function authenticate(nickname: string): Promise<Session> {
  const client = getClient();
  const deviceId = getOrCreateDeviceId();

  // Try to restore an existing session first
  const savedToken = localStorage.getItem(SESSION_TOKEN_KEY);
  const savedRefresh = localStorage.getItem(SESSION_REFRESH_KEY);

  if (savedToken && savedRefresh) {
    try {
      let session = Session.restore(savedToken, savedRefresh);
      if (!session.isexpired(Date.now() / 1000)) {
        // Update display name in case nickname changed
        await client.updateAccount(session, { display_name: nickname });
        saveNickname(nickname);
        return session;
      }
      // Refresh the session
      session = await client.sessionRefresh(session);
      persistSession(session);
      await client.updateAccount(session, { display_name: nickname });
      saveNickname(nickname);
      return session;
    } catch {
      // Fall through to re-authenticate
    }
  }

  const session = await client.authenticateDevice(deviceId, true, nickname);
  persistSession(session);
  await client.updateAccount(session, { display_name: nickname });
  saveNickname(nickname);
  return session;
}

export async function restoreSession(): Promise<Session | null> {
  const savedToken = localStorage.getItem(SESSION_TOKEN_KEY);
  const savedRefresh = localStorage.getItem(SESSION_REFRESH_KEY);
  if (!savedToken || !savedRefresh) return null;

  try {
    let session = Session.restore(savedToken, savedRefresh);
    if (session.isexpired(Date.now() / 1000)) {
      session = await getClient().sessionRefresh(session);
      persistSession(session);
    }
    return session;
  } catch {
    clearSession();
    return null;
  }
}

function persistSession(session: Session): void {
  localStorage.setItem(SESSION_TOKEN_KEY, session.token);
  localStorage.setItem(SESSION_REFRESH_KEY, session.refresh_token);
}

function clearSession(): void {
  localStorage.removeItem(SESSION_TOKEN_KEY);
  localStorage.removeItem(SESSION_REFRESH_KEY);
}

// ---------------------------------------------------------------------------
// Socket
// ---------------------------------------------------------------------------

export function createSocket(): Socket {
  return getClient().createSocket(USE_SSL, false);
}

// ---------------------------------------------------------------------------
// Encoding helpers
// ---------------------------------------------------------------------------

export function encodePayload(data: object): string {
  return JSON.stringify(data);
}

export function decodeMatchData(matchData: MatchData): unknown {
  const raw = matchData.data;
  if (!raw) return null;
  try {
    if (typeof raw === 'string') return JSON.parse(raw);
    return JSON.parse(new TextDecoder().decode(raw as Uint8Array));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// RPC helpers
// ---------------------------------------------------------------------------

export async function rpcGetLeaderboard(
  session: Session,
  limit = 20
): Promise<unknown> {
  return getClient().rpc(session, 'rpc_get_leaderboard', { limit });
}

export async function rpcGetPlayerStats(
  session: Session,
  userId: string
): Promise<unknown> {
  return getClient().rpc(session, 'rpc_get_player_stats', { user_id: userId });
}

export type { MatchmakerMatched, MatchData, Session, Socket };
