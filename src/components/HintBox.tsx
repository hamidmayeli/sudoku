import React from 'react';
import type { HintResult } from '../types/sudoku.types';
import { Icon } from './Icon';

interface HintBoxProps {
  hint: HintResult;
  onAccept: () => void;
  onReject: () => void;
}

export const HintBox: React.FC<HintBoxProps> = ({ hint, onAccept, onReject }) => {
  const affected = hint.affectedCells?.length ?? 0;

  return (
    <section className="hint-box" aria-label="Hint">
      <div className="sheet-handle" aria-hidden="true" />
      <div className="hint-kicker">
        <Icon name="bulb" size={18} />
        <span>Hint</span>
      </div>
      <h2 className="hint-title">{hint.strategy}</h2>
      <p className="hint-explanation">{hint.explanation}</p>
      {affected > 0 && (
        <p className="hint-affected">{affected} cell{affected === 1 ? '' : 's'} highlighted on the board</p>
      )}
      <div className="hint-actions">
        <button type="button" className="text-btn" onClick={onReject}>
          Dismiss
        </button>
        <button type="button" className="text-btn primary" onClick={onAccept}>
          Apply
        </button>
      </div>
    </section>
  );
};
