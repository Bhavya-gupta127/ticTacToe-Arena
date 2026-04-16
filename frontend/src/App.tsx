import { useEffect } from 'react';
import { useGameStore } from './store/gameStore';
import { restoreSession, getSavedNickname } from './services/nakamaService';
import NicknameEntry from './features/auth/NicknameEntry';
import Matchmaking from './features/matchmaking/Matchmaking';
import GameBoard from './features/game/GameBoard';
import ResultScreen from './features/result/ResultScreen';
import './App.css';

export default function App() {
  const { screen, setAuth, setScreen } = useGameStore();

  // ── On mount: try to restore a previous session ──────────────────────────
  useEffect(() => {
    (async () => {
      const session = await restoreSession();
      const savedNickname = getSavedNickname();
      if (session && savedNickname) {
        setAuth(session, savedNickname);
        setScreen('matchmaking');
      }
      // else stays on 'auth' screen
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="app-root">
      {screen === 'auth' && <NicknameEntry />}
      {screen === 'matchmaking' && <Matchmaking />}
      {screen === 'game' && <GameBoard />}
      {screen === 'result' && <ResultScreen />}
    </div>
  );
}
