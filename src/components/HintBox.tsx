import React from 'react';
import type { HintResult } from '../types/sudoku.types';
import { Icon } from './Icon';

interface HintBoxProps {
  hint: HintResult;
  /** false = two-step hint that still has to be revealed */
  revealed: boolean;
  onReveal: () => void;
  onAccept: () => void;
  onReject: () => void;
}

export const HintBox: React.FC<HintBoxProps> = ({ hint, revealed, onReveal, onAccept, onReject }) => {
  const affected = hint.affectedCells?.length ?? 0;

  return (
    <section className="hint-box" aria-label="Hint">
      <div className="sheet-handle" aria-hidden="true" />
      <div className="hint-kicker">
        <Icon name="bulb" size={18} />
        <span>Hint</span>
      </div>
      <h2 className="hint-title">{hint.strategy}</h2>
      {revealed ? (
        <p className="hint-explanation">{hint.explanation}</p>
      ) : (
        <p className="hint-explanation">
          Look for this technique on the board. Reveal shows where it applies.
        </p>
      )}
      {revealed && affected > 0 && (
        <p className="hint-count">{affected} cell{affected === 1 ? '' : 's'} highlighted on the board</p>
      )}
      <div className="hint-actions">
        <button type="button" className="text-btn" onClick={onReject}>
          Dismiss
        </button>
        {revealed ? (
          <button type="button" className="text-btn primary" onClick={onAccept}>
            Apply
          </button>
        ) : (
          <button type="button" className="text-btn primary" onClick={onReveal}>
            Reveal
          </button>
        )}
      </div>
    </section>
  );
};
