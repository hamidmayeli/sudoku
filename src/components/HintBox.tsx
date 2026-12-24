import React, { useEffect, useRef } from 'react';
import type { HintResult } from '../types/sudoku.types';
import { Icon } from './Icon';

interface HintBoxProps {
  hint: HintResult;
  /** false = two-step hint that still has to be revealed */
  revealed: boolean;
  /** Position in hint.steps; steps.length is the conclusion */
  stepIndex: number;
  onStepChange: (index: number) => void;
  onReveal: () => void;
  onAccept: () => void;
  onReject: () => void;
}

// Apply sits exactly where Next was, so a quick second tap must not trigger it
const APPLY_DELAY_MS = 400;

export const HintBox: React.FC<HintBoxProps> = ({
  hint,
  revealed,
  stepIndex,
  onStepChange,
  onReveal,
  onAccept,
  onReject
}) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  const affected = hint.affectedCells?.length ?? 0;
  const steps = revealed ? hint.steps : undefined;
  const step = steps?.[stepIndex];

  // Every step starts at the top of its text
  const pageShownAt = useRef(0);
  useEffect(() => {
    pageShownAt.current = performance.now();
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [hint, stepIndex, revealed]);

  const applyUnlessTooSoon = (): void => {
    if (performance.now() - pageShownAt.current >= APPLY_DELAY_MS) onAccept();
  };

  let title = hint.strategy;
  let text = hint.explanation;
  if (!revealed) {
    text = 'Look for this technique on the board. Reveal shows where it applies.';
  } else if (step) {
    title = step.title;
    text = step.text;
  } else if (steps) {
    title = `R${hint.row + 1}C${hint.col + 1} is ${hint.value}`;
  }

  return (
    <section className="hint-box" aria-label="Hint">
      <div className="sheet-handle" aria-hidden="true" />
      <div className="hint-kicker">
        <Icon name="bulb" size={18} />
        <span>Hint</span>
      </div>
      <div className="hint-body" ref={bodyRef} aria-live="polite">
        {steps && (
          <p className="hint-progress">{step ? `Step ${stepIndex + 1} of ${steps.length}` : 'Result'}</p>
        )}
        <h2 className="hint-title">{title}</h2>
        <p className="hint-explanation">{text}</p>
        {revealed && !steps && affected > 0 && (
          <p className="hint-count">{affected} cell{affected === 1 ? '' : 's'} highlighted on the board</p>
        )}
      </div>
      <div
        className="hint-actions"
        onKeyDown={e => {
          // Holding Enter must not run through the steps and apply the answer
          if (e.repeat && e.key === 'Enter') e.preventDefault();
        }}
      >
        <button type="button" className="text-btn" onClick={onReject}>
          Dismiss
        </button>
        {steps && (
          <button
            type="button"
            className="text-btn"
            onClick={() => stepIndex > 0 && onStepChange(stepIndex - 1)}
            aria-disabled={stepIndex === 0} // not `disabled`, which would drop keyboard focus
          >
            Back
          </button>
        )}
        {!revealed ? (
          <button type="button" className="text-btn primary" onClick={onReveal}>
            Reveal
          </button>
        ) : step ? (
          <button type="button" className="text-btn primary" onClick={() => onStepChange(stepIndex + 1)}>
            Next
          </button>
        ) : (
          <button type="button" className="text-btn primary" onClick={applyUnlessTooSoon}>
            Apply
          </button>
        )}
      </div>
    </section>
  );
};
