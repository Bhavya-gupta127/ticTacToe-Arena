import { useGameStore } from '../../store/gameStore';
import styles from './ResultScreen.module.css';

function formatTime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m`;
}

export default function ResultScreen() {
  const {
    session,
    matchResult,
    pointsGained,
    resultPlayers,
    resetMatch,
    setScreen,
  } = useGameStore();

  const myUserId = session?.user_id ?? '';

  // Determine which symbol is mine for display
  const mySymbol =
    resultPlayers?.X.user_id === myUserId
      ? 'X'
      : resultPlayers?.O.user_id === myUserId
      ? 'O'
      : null;
  const opponentSymbol = mySymbol === 'X' ? 'O' : 'X';

  const me = mySymbol ? resultPlayers?.[mySymbol] : null;
  const opp = opponentSymbol ? resultPlayers?.[opponentSymbol] : null;

  const resultLabel =
    matchResult === 'win'
      ? 'WINNER!'
      : matchResult === 'draw'
      ? 'DRAW!'
      : 'LOSER!';

  const winnerSymbol =
    matchResult === 'win' ? mySymbol : matchResult === 'lose' ? opponentSymbol : null;

  const handlePlayAgain = () => {
    resetMatch();
    setScreen('matchmaking');
  };

  // Build leaderboard rows — winner first
  const rows = [];
  if (me) {
    rows.push({
      name: me.display_name,
      label: '(you)',
      stats: me.stats,
      isMe: true,
      isWinner: matchResult === 'win',
      pointsGained: matchResult === 'win' ? pointsGained : matchResult === 'draw' ? pointsGained : 0,
    });
  }
  if (opp) {
    rows.push({
      name: opp.display_name,
      label: '(opp)',
      stats: opp.stats,
      isMe: false,
      isWinner: matchResult === 'lose',
      pointsGained: matchResult === 'lose' ? 200 : matchResult === 'draw' ? 50 : 0,
    });
  }
  // Sort winner first
  rows.sort((a, b) => Number(b.isWinner) - Number(a.isWinner));

  return (
    <div className={styles.screen}>
      {/* ── Result banner ─────────────────────────────────────────────── */}
      <div className={styles.bannerSection}>
        {winnerSymbol && (
          <div
            className={`${styles.bigSymbol} ${winnerSymbol === 'X' ? styles.xColor : styles.oColor}`}
          >
            {winnerSymbol === 'X' ? '✕' : '○'}
          </div>
        )}
        {!winnerSymbol && <div className={styles.bigSymbol}>—</div>}

        <h1
          className={`${styles.resultLabel} ${
            matchResult === 'win'
              ? styles.win
              : matchResult === 'draw'
              ? styles.draw
              : styles.lose
          }`}
        >
          {resultLabel}
          {matchResult !== 'lose' && pointsGained > 0 && (
            <span className={styles.points}>+{pointsGained} pts</span>
          )}
        </h1>
      </div>

      {/* ── Leaderboard table ─────────────────────────────────────────── */}
      <div className={styles.leaderboard}>
        <div className={styles.lbHeader}>
          <span className={styles.trophy}>🏆</span>
          <span className={styles.lbTitle}>Leaderboard</span>
        </div>

        <div className={styles.table}>
          <div className={`${styles.row} ${styles.tableHeader}`}>
            <span className={styles.colRank}>#</span>
            <span className={styles.colName}>Player</span>
            <span className={styles.colWLD}>W/L/D</span>
            <span className={styles.colTime}>Time</span>
            <span className={styles.colScore}>Score</span>
          </div>

          {rows.map((row, idx) => (
            <div
              key={row.name}
              className={`${styles.row} ${row.isMe ? styles.myRow : ''}`}
            >
              <span className={styles.colRank}>{idx + 1}</span>
              <span className={styles.colName}>
                {row.name}{' '}
                <span className={styles.rowLabel}>{row.label}</span>
              </span>
              <span className={styles.colWLD}>
                {row.stats.wins}/{row.stats.losses}/{row.stats.draws}
              </span>
              <span className={styles.colTime}>
                {formatTime(row.stats.total_time_played_seconds)}
              </span>
              <span className={styles.colScore}>{row.stats.score}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Actions ─────────────────────────────────────────────────────── */}
      <button className={styles.playAgainBtn} onClick={handlePlayAgain}>
        Play Again
      </button>
    </div>
  );
}
