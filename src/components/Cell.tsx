import React from 'react';
import type { CellData } from '../types/sudoku.types';

interface CellProps {
  cell: CellData;
  row: number;
  col: number;
  isSelected: boolean;
  isHighlighted: boolean;
  isRelated?: boolean;
  isHintAffected?: boolean;
  isHintTarget?: boolean;
  hintValue?: number;
  hintAction?: 'add-value' | 'add-note' | 'remove-note';
  invalidNotes?: number[];
  tabStop?: boolean;
  onClick: () => void;
}

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export const Cell: React.FC<CellProps> = ({
  cell,
  row,
  col,
  isSelected,
  isHighlighted,
  isRelated = false,
  isHintAffected = false,
  isHintTarget = false,
  hintValue,
  hintAction,
  invalidNotes = [],
  tabStop = false,
  onClick
}) => {
  const isNoteInvalid = (note: number): boolean => invalidNotes.includes(note);

  const getClassName = (): string => {
    const classes = ['cell'];

    if (isRelated) classes.push('related');
    if (isSelected) classes.push('selected');
    if (isHighlighted) classes.push('highlighted');
    if (isHintAffected) classes.push('hint-affected');
    if (isHintTarget) classes.push('hint-target');
    if (cell.isInitial) classes.push('initial');
    if (cell.isIncorrect) classes.push('incorrect');

    return classes.join(' ');
  };

  const getLabel = (): string => {
    const position = `Row ${row + 1}, column ${col + 1}`;
    if (cell.value !== null) {
      return `${position}, ${cell.value}${cell.isInitial ? ', given' : ''}${cell.isIncorrect ? ', incorrect' : ''}`;
    }
    if (cell.notes.size > 0) {
      return `${position}, empty, notes ${[...cell.notes].sort().join(' ')}`;
    }
    return `${position}, empty`;
  };

  const renderNotes = (showInvalid: boolean) => (
    <span className="notes" aria-hidden="true">
      {DIGITS.map(num => (
        <span
          key={num}
          className={`note${showInvalid && cell.notes.has(num) && isNoteInvalid(num) ? ' note-hint-remove' : ''}`}
        >
          {cell.notes.has(num) ? num : ''}
        </span>
      ))}
    </span>
  );

  const renderContent = () => {
    // Show hint value preview for target cell
    if (isHintTarget && hintValue !== undefined) {
      if (hintAction === 'add-value') {
        return <span className="cell-value hint-preview-add">{hintValue}</span>;
      } else if (hintAction === 'remove-note') {
        // Show notes with those to be removed highlighted
        return renderNotes(true);
      }
    }

    // Normal cell rendering
    if (cell.value !== null) {
      return <span className="cell-value">{cell.value}</span>;
    } else if (cell.notes.size > 0) {
      return renderNotes(false);
    }
    return null;
  };

  return (
    <button
      type="button"
      className={getClassName()}
      onClick={onClick}
      aria-label={getLabel()}
      data-cell={`${row}-${col}`}
      tabIndex={tabStop ? 0 : -1}
    >
      {renderContent()}
    </button>
  );
};
