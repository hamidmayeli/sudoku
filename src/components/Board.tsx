import React from 'react';
import type { Board as BoardType, HintResult } from '../types/sudoku.types';
import { Cell } from './Cell';

interface BoardProps {
  board: BoardType;
  selectedCell: { row: number; col: number } | null;
  highlightedValue: number | null;
  highlightNotes: boolean;
  onCellClick: (row: number, col: number) => void;
  hintAffectedCells?: { row: number; col: number }[];
  currentHint?: HintResult | null;
}

const BOXES = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export const Board: React.FC<BoardProps> = ({
  board,
  selectedCell,
  highlightedValue,
  highlightNotes,
  onCellClick,
  hintAffectedCells = [],
  currentHint = null
}) => {
  const isCellHighlighted = (cell: BoardType[0][0]): boolean => {
    if (highlightedValue === null) return false;
    // Check if cell value matches
    if (cell.value === highlightedValue) return true;
    // Check if cell has the value in notes
    if (highlightNotes && cell.notes.has(highlightedValue)) return true;
    return false;
  };

  // Same row, column or 3x3 box as the selected cell
  const isCellRelated = (row: number, col: number): boolean => {
    if (!selectedCell) return false;
    return (
      selectedCell.row === row ||
      selectedCell.col === col ||
      (Math.floor(selectedCell.row / 3) === Math.floor(row / 3) &&
        Math.floor(selectedCell.col / 3) === Math.floor(col / 3))
    );
  };

  const isCellHintAffected = (row: number, col: number): boolean => {
    return hintAffectedCells.some(cell => cell.row === row && cell.col === col);
  };

  const isHintTargetCell = (row: number, col: number): boolean => {
    if (!currentHint) return false;

    // Check if this is one of the cells with invalid notes
    if (currentHint.allCellsWithInvalidNotes) {
      return currentHint.allCellsWithInvalidNotes.some(cell => cell.row === row && cell.col === col);
    }

    return currentHint.row === row && currentHint.col === col;
  };

  const getInvalidNotesForCell = (row: number, col: number): number[] | undefined => {
    if (!currentHint || !currentHint.allCellsWithInvalidNotes) return undefined;

    const cellInfo = currentHint.allCellsWithInvalidNotes.find(cell => cell.row === row && cell.col === col);
    return cellInfo?.invalidNotes;
  };

  // One tab stop for the whole board: the selected cell, or the first cell
  const isTabStop = (row: number, col: number): boolean =>
    selectedCell ? selectedCell.row === row && selectedCell.col === col : row === 0 && col === 0;

  return (
    <div className="board" role="group" aria-label="Sudoku board">
      {BOXES.map(box => (
        <div key={box} className="box">
          {BOXES.map(k => {
            const row = Math.floor(box / 3) * 3 + Math.floor(k / 3);
            const col = (box % 3) * 3 + (k % 3);
            const cell = board[row][col];
            const isTarget = isHintTargetCell(row, col);
            return (
              <Cell
                key={`${row}-${col}`}
                cell={cell}
                row={row}
                col={col}
                isSelected={selectedCell?.row === row && selectedCell?.col === col}
                isHighlighted={isCellHighlighted(cell)}
                isRelated={isCellRelated(row, col)}
                isHintAffected={isCellHintAffected(row, col)}
                isHintTarget={isTarget}
                hintValue={isTarget ? currentHint?.value : undefined}
                hintAction={isTarget ? currentHint?.action : undefined}
                invalidNotes={getInvalidNotesForCell(row, col)}
                tabStop={isTabStop(row, col)}
                onClick={() => onCellClick(row, col)}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
};
