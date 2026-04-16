import { Symbol } from '../../types/game';
import styles from './GameBoard.module.css';

interface CellProps {
  value: Symbol | null;
  index: number;
  isClickable: boolean;
  onClick: (index: number) => void;
}

export default function Cell({ value, index, isClickable, onClick }: CellProps) {
  return (
    <button
      className={`${styles.cell} ${value ? styles.filled : ''} ${isClickable ? styles.clickable : ''}`}
      onClick={() => isClickable && onClick(index)}
      disabled={!isClickable}
      aria-label={value ? `Cell ${index + 1}: ${value}` : `Cell ${index + 1}: empty`}
      role="gridcell"
    >
      {value === 'X' && <span className={styles.xMark}>✕</span>}
      {value === 'O' && <span className={styles.oMark}>○</span>}
    </button>
  );
}
