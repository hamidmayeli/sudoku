import React from 'react';

interface KeypadProps {
  onNumberClick: (num: number) => void;
  disabled: boolean;
  selectedNumber?: number | null;
  digitCounts: number[]; // index 1-9: how many times each digit is on the board
  disabledDigits?: Set<number>;
}

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export const Keypad: React.FC<KeypadProps> = ({
  onNumberClick,
  disabled,
  selectedNumber,
  digitCounts,
  disabledDigits
}) => (
  <div className="keypad-wrap">
    <div className="keypad-caption">Digits remaining</div>
    <div className="keypad" role="group" aria-label="Number pad">
      {DIGITS.map(num => {
        const left = Math.max(0, 9 - digitCounts[num]);
        return (
          <button
            key={num}
            type="button"
            className="keypad-button"
            data-key={num}
            onClick={() => onNumberClick(num)}
            disabled={disabled || (disabledDigits?.has(num) ?? false)}
            aria-pressed={selectedNumber === undefined ? undefined : selectedNumber === num}
            aria-label={`${num}, ${left} left`}
          >
            <span className="keypad-digit" aria-hidden="true">{num}</span>
            <span className="keypad-left" aria-hidden="true">{left} left</span>
          </button>
        );
      })}
    </div>
  </div>
);
