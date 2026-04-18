import { useEffect, useRef, useState, useCallback } from 'react';
import { useGameStore } from '../../store/gameStore';
import {
  createSocket,
  decodeMatchData,
} from '../../services/nakamaService';
import { OpCode } from '../../constants/nakama';
import {
  GameStatePayload,
  MatchOverPayload,
  OpponentDisconnectedPayload,
} from '../../types/game';
import styles from './Matchmaking.module.css';

export default function Matchmaking() {
  const {
    session,
    socket,
    setSocket,
    setMatchmakerTicket,
    matchmakerTicket,
    setMatchId,
    applyServerState,
    applyMatchOver,
    setScreen,
    setGraceCountdown,
    setErrorMessage,
  } = useGameStore();

  const [elapsed, setElapsed] = useState(0);
  const [statusMsg, setStatusMsg] = useState('Finding a random player…');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const socketRef = useRef(socket);
  // Prevents React StrictMode's double-effect from adding two matchmaker tickets
  const matchmakerAddedRef = useRef(false);
  // Holds the in-flight connect() promise so a second StrictMode invocation can
  // await the same connection instead of calling addMatchmaker on an unconnected socket
  const connectingRef = useRef<Promise<unknown> | null>(null);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  // ── Connect socket & wire events ─────────────────────────────────────────
  const setupSocket = useCallback(async () => {
    if (!session) return;

    // Get or create the socket. setSocket is called BEFORE await connect so that
    // Zustand's store reflects the socket synchronously — React StrictMode's second
    // effect invocation will then find it via getState() and skip creation entirely.
    let sock = useGameStore.getState().socket || socketRef.current;
    if (!sock) {
      sock = createSocket();
      socketRef.current = sock;  // update ref immediately
      setSocket(sock);           // update store immediately (before connect)

      sock.ondisconnect = () => {
        setStatusMsg('Disconnected. Reconnecting…');
        // Reconnect and re-enter the matchmaker
        setTimeout(async () => {
          try {
            connectingRef.current = sock!.connect(session, false);
            await connectingRef.current;
            connectingRef.current = null;
            matchmakerAddedRef.current = false;
            await setupSocket();
          } catch {
            setStatusMsg('Connection failed. Please refresh the page.');
          }
        }, 2000);
      };

      // Store the promise so a StrictMode second invocation can await it too
      connectingRef.current = sock.connect(session, false);
      await connectingRef.current;
    } else if (connectingRef.current) {
      // Socket exists but connect() may still be in-flight — wait for it before
      // calling addMatchmaker, otherwise the SDK throws "not connected yet"
      await connectingRef.current;
    }

    // Always (re-)attach onmatchdata so returning from GameBoard doesn't leave
    // a stale handler that never calls setScreen('game').
    sock.onmatchdata = (data) => {
      const payload = decodeMatchData(data);
      if (!payload) return;

      switch (data.op_code) {
        case OpCode.UPDATE_STATE:
          applyServerState(payload as GameStatePayload);
          setScreen('game');
          break;
        case OpCode.MATCH_OVER:
          applyMatchOver(payload as MatchOverPayload, session.user_id ?? '');
          break;
        case OpCode.OPPONENT_DISCONNECTED: {
          const p = payload as OpponentDisconnectedPayload;
          setGraceCountdown(p.grace_seconds);
          break;
        }
        case OpCode.MOVE_ERROR:
          setErrorMessage('Invalid move — please try again.');
          break;
      }
    };

    // Guard: React StrictMode runs effects twice in dev — only add matchmaker once
    if (matchmakerAddedRef.current) return;
    matchmakerAddedRef.current = true;

    // Always search with '*' so rematch and find-next players can find each other.
    // Advertise the rematch key as a property so the other player's rematch query
    // can still prioritise us, but we never restrict who we can match with.
    const rematchKey = useGameStore.getState().rematchKey;
    const stringProps: Record<string, string> = rematchKey ? { rematch: rematchKey } : {};
    const ticket = await sock.addMatchmaker('*', 2, 2, stringProps, {});
    setMatchmakerTicket(ticket.ticket);
    setStatusMsg(rematchKey ? 'Waiting for rematch…' : 'Finding a random player…');

    // When matched, join the authoritative match the server created
    sock.onmatchmakermatched = async (matched) => {
      if (!matched.match_id && !matched.token) return;
      // Guard: ignore duplicate matched events (StrictMode / multiple tickets)
      if (useGameStore.getState().matchId) return;
      try {
        const match = matched.match_id
          ? await sock!.joinMatch(matched.match_id)
          : await sock!.joinMatch(undefined, matched.token);
        // Re-check after async joinMatch in case another event already set matchId
        if (useGameStore.getState().matchId) {
          await sock!.leaveMatch(match.match_id);
          return;
        }
        setMatchId(match.match_id);
        setMatchmakerTicket(null);
        // Screen will flip to 'game' when first UPDATE_STATE arrives
      } catch (e) {
        console.error('Failed to join match', e);
        setStatusMsg('Failed to join match. Retrying…');
      }
    };
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setupSocket();

    timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Cancel matchmaking ───────────────────────────────────────────────────
  const handleCancel = async () => {
    if (timerRef.current) clearInterval(timerRef.current);
    try {
      if (socketRef.current && matchmakerTicket) {
        await socketRef.current.removeMatchmaker(matchmakerTicket);
      }
    } catch {/* ignore */}
    setMatchmakerTicket(null);
    useGameStore.getState().setRematchKey(null);
    setScreen('auth');
  };

  const formatElapsed = (s: number) => `${s}s`;

  return (
    <div className={styles.screen}>
      <div className={styles.content}>
        <div className={styles.spinner} aria-hidden="true" />
        <p className={styles.primary}>{statusMsg}</p>
        <p className={styles.secondary}>
          It usually takes ~20 seconds.{' '}
          <span className={styles.timer}>{formatElapsed(elapsed)}</span>
        </p>
        <button className={styles.cancelBtn} onClick={handleCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
