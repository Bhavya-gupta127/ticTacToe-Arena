import { useState, useRef, useEffect } from 'react';
import { useGameStore } from '../../store/gameStore';
import { authenticate, getSavedNickname } from '../../services/nakamaService';
import styles from './NicknameEntry.module.css';

export default function NicknameEntry() {
  const [nickname, setNickname] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { setAuth, setScreen } = useGameStore();

  useEffect(() => {
    // Pre-fill with saved nickname if available
    const saved = getSavedNickname();
    if (saved) setNickname(saved);
    inputRef.current?.focus();
  }, []);

  const handleContinue = async () => {
    const trimmed = nickname.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const session = await authenticate(trimmed);
      setAuth(session, trimmed);
      setScreen('matchmaking');
    } catch (e) {
      setError('Could not connect to server. Please try again.');
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleContinue();
  };

  return (
    <div className={styles.backdrop}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Enter your nickname">
        <div className={styles.header}>
          <span className={styles.title}>Who are you?</span>
        </div>

        <div className={styles.body}>
          <input
            ref={inputRef}
            className={styles.input}
            type="text"
            placeholder="Nickname"
            value={nickname}
            maxLength={20}
            onChange={(e) => setNickname(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={loading}
            aria-label="Nickname"
          />

          {error && <p className={styles.error}>{error}</p>}

          <button
            className={styles.continueBtn}
            onClick={handleContinue}
            disabled={!nickname.trim() || loading}
          >
            {loading ? 'Connecting…' : 'Continue'}
          </button>
        </div>
      </div>
    </div>
  );
}
