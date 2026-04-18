import { useEffect, useRef } from 'react';
import { useGameStore } from '../../store/gameStore';
import { OpCode, TIMED_TURN_SECONDS } from '../../constants/nakama';
import { encodePayload, decodeMatchData } from '../../services/nakamaService';
import { GameStatePayload, MatchOverPayload, OpponentDisconnectedPayload } from '../../types/game';
import Cell from './Cell';
import styles from './GameBoard.module.css';

export default function GameBoard() {
  const {
    session,
    socket,
    matchId,
    board,
    players,
    mySymbol,
    activeTurn,
    gameStatus,
    timerRemaining,
    errorMessage,
    graceCountdown,
    applyServerState,
    applyMatchOver,
    setErrorMessage,
    setGraceCountdown,
    setScreen,
    resetMatch,
  } = useGameStore();

  const graceRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Wire socket events while on the game screen ──────────────────────────
  useEffect(() => {
    if (!socket || !session) return;

    socket.onmatchdata = (data) => {
      const payload = decodeMatchData(data);
      if (!payload) return;

      switch (data.op_code) {
        case OpCode.UPDATE_STATE:
          applyServerState(payload as GameStatePayload);
          setErrorMessage(null);
          break;
        case OpCode.MATCH_OVER:
          if (graceRef.current) clearInterval(graceRef.current);
          applyMatchOver(payload as MatchOverPayload, session.user_id ?? '');
          break;
        case OpCode.OPPONENT_DISCONNECTED: {
          const p = payload as OpponentDisconnectedPayload;
          let remaining = p.grace_seconds;
          setGraceCountdown(remaining);
          if (graceRef.current) clearInterval(graceRef.current);
          graceRef.current = setInterval(() => {
            remaining -= 1;
            if (remaining <= 0) {
              clearInterval(graceRef.current!);
              graceRef.current = null;
              setGraceCountdown(null);
            } else {
              setGraceCountdown(remaining);
            }
          }, 1000);
          break;
        }
        case OpCode.MOVE_ERROR: {
          const errMap: Record<string, string> = {
            not_your_turn: "It's not your turn.",
            invalid_move: 'That cell is not valid.',
            cell_occupied: 'That cell is already taken.',
            game_over: 'The game is already over.',
          };
          const p = payload as { error: string };
          setErrorMessage(errMap[p.error] ?? 'Invalid move.');
          break;
        }
      }
    };

    return () => {
      if (graceRef.current) clearInterval(graceRef.current);
    };
  }, [socket, session]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Derived state ─────────────────────────────────────────────────────────
  const isMyTurn =
    gameStatus === 'in_progress' && activeTurn === session?.user_id;

  const myPlayer = players && mySymbol ? players[mySymbol] : null;
  const opponentSymbol = mySymbol === 'X' ? 'O' : 'X';
  const opponentPlayer = players ? players[opponentSymbol] : null;

  const turnSymbol = players
    ? Object.entries(players).find(([, p]) => p.user_id === activeTurn)?.[0]
    : null;

  // ── Send move ─────────────────────────────────────────────────────────────
  const handleCellClick = (index: number) => {
    if (!socket || !matchId || !isMyTurn || board[index] !== null) return;
    socket.sendMatchState(matchId, OpCode.MOVE, encodePayload({ position: index }));
  };

  // ── Forfeit ───────────────────────────────────────────────────────────────
  const handleForfeit = async () => {
    // Leaving the match triggers server-side forfeit logic
    if (socket && matchId) {
      await socket.leaveMatch(matchId);
    }
    resetMatch();
    setScreen('matchmaking');
  };

  return (
    <div className={styles.screen}>
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className={styles.header}>
        <div className={`${styles.playerCard} ${players && players[mySymbol!]?.user_id === activeTurn ? styles.activeCard : ''}`}>
          <span className={`${styles.symbol} ${styles.symbolO}`}>
            {mySymbol === 'O' ? '○' : '✕'}
          </span>
          <div className={styles.playerInfo}>
            <span className={styles.playerName}>{myPlayer?.display_name ?? '…'}</span>
            <span className={styles.playerLabel}>(you)</span>
          </div>
        </div>

        <div className={styles.turnIndicator}>
          {gameStatus === 'waiting' && <span>Waiting…</span>}
          {gameStatus === 'in_progress' && (
            <>
              <span className={styles.turnSymbol}>
                {turnSymbol === 'O' ? '○' : '✕'}
              </span>
              <span className={styles.turnLabel}>Turn</span>
            </>
          )}
        </div>

        <div className={`${styles.playerCard} ${styles.rightCard} ${players && players[opponentSymbol]?.user_id === activeTurn ? styles.activeCard : ''}`}>
          <div className={styles.playerInfo}>
            <span className={styles.playerName}>{opponentPlayer?.display_name ?? '…'}</span>
            <span className={styles.playerLabel}>(opp)</span>
          </div>
          <span className={`${styles.symbol} ${styles.symbolX}`}>
            {mySymbol === 'X' ? '○' : '✕'}
          </span>
        </div>
      </div>

      {/* ── Turn banner ────────────────────────────────────────────────── */}
      {gameStatus === 'in_progress' && (
        <div className={`${styles.turnBanner} ${isMyTurn ? styles.myTurnBanner : styles.theirTurnBanner}`}>
          {isMyTurn ? 'Your turn' : "Opponent's turn"}
        </div>
      )}

      {/* ── Timer ──────────────────────────────────────────────────────── */}
      {timerRemaining !== null && (
        <div className={styles.timerBar}>
          <div
            className={styles.timerFill}
            style={{ width: `${(timerRemaining / TIMED_TURN_SECONDS) * 100}%` }}
          />
          <span className={styles.timerText}>{timerRemaining}s</span>
        </div>
      )}

      {/* ── Grace period banner ─────────────────────────────────────────── */}
      {graceCountdown !== null && (
        <div className={styles.graceBanner}>
          Opponent disconnected — winning in {graceCountdown}s…
        </div>
      )}

      {/* ── Error banner ─────────────────────────────────────────────────── */}
      {errorMessage && (
        <div className={styles.errorBanner}>{errorMessage}</div>
      )}

      {/* ── Board ──────────────────────────────────────────────────────── */}
      <div
        className={styles.board}
        aria-label="Tic-Tac-Toe board"
        role="grid"
      >
        {board.map((cell, i) => (
          <Cell
            key={i}
            value={cell}
            index={i}
            isClickable={isMyTurn && cell === null}
            onClick={handleCellClick}
          />
        ))}
      </div>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <div className={styles.footer}>
        <button className={styles.forfeitBtn} onClick={handleForfeit}>
          Leave match
        </button>
      </div>
    </div>
  );
}
