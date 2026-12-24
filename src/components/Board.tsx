import React, { useLayoutEffect, useRef, useState } from 'react';
import type { Board as BoardType, HintPattern, HintResult, HintStep } from '../types/sudoku.types';
import { Cell } from './Cell';

interface BoardProps {
  board: BoardType;
  selectedCell: { row: number; col: number } | null;
  highlightedValue: number | null;
  highlightNotes: boolean;
  onCellClick: (row: number, col: number) => void;
  hintAffectedCells?: { row: number; col: number }[];
  currentHint?: HintResult | null;
  /** The deduction being shown of a multi-step hint; null for its conclusion */
  hintStep?: HintStep | null;
  /** Notes ruled out so far by a multi-step hint */
  ruledOut?: HintStep['eliminations'];
}

const BOXES = [0, 1, 2, 3, 4, 5, 6, 7, 8];

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PatternGeometry {
  pattern: HintPattern; // the pattern these measurements belong to
  width: number;
  height: number;
  cells: Record<string, Rect>;
}

/** Outlines and lines for a hint's pattern (XY-Wing pivot and wings, etc.). */
const PatternOverlay: React.FC<{ pattern: HintPattern; geometry: PatternGeometry }> = ({ pattern, geometry }) => {
  const key = (c: { row: number; col: number }) => `${c.row}-${c.col}`;
  const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

  return (
    <svg
      className="pattern-overlay"
      viewBox={`0 0 ${geometry.width} ${geometry.height}`}
      aria-hidden="true"
    >
      {pattern.links?.map((link, n) => {
        const a = geometry.cells[key(link.from)];
        const b = geometry.cells[key(link.to)];
        if (!a || !b) return null;
        const p = centre(a);
        const q = centre(b);
        const len = Math.hypot(q.x - p.x, q.y - p.y);
        if (len === 0) return null;
        // Start and end at the outlines, not on top of the digits
        const inset = Math.min(a.w, a.h) / 2 + 2;
        if (len <= inset * 2) return null;
        const ux = (q.x - p.x) / len;
        const uy = (q.y - p.y) / len;
        return (
          <line
            key={n}
            className={`pattern-link ${link.kind ?? 'weak'}`}
            x1={p.x + ux * inset}
            y1={p.y + uy * inset}
            x2={q.x - ux * inset}
            y2={q.y - uy * inset}
          />
        );
      })}
      {pattern.cells.map(cell => {
        const r = geometry.cells[key(cell)];
        if (!r) return null;
        return (
          <rect
            key={key(cell)}
            className={`pattern-ring ${cell.role ?? 'member'}`}
            x={r.x + 2}
            y={r.y + 2}
            width={Math.max(0, r.w - 4)}
            height={Math.max(0, r.h - 4)}
            rx={6}
          />
        );
      })}
    </svg>
  );
};

export const Board: React.FC<BoardProps> = ({
  board,
  selectedCell,
  highlightedValue,
  highlightNotes,
  onCellClick,
  hintAffectedCells = [],
  currentHint = null,
  hintStep = null,
  ruledOut = []
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<PatternGeometry | null>(null);
  const pattern = hintStep ? hintStep.pattern : currentHint?.pattern;

  // Measure the real cell positions so the outlines line up with any look
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !pattern) return;
    const measure = (): void => {
      const origin = wrap.getBoundingClientRect();
      const cells: Record<string, Rect> = {};
      for (const c of pattern.cells) {
        const node = wrap.querySelector<HTMLElement>(`[data-cell="${c.row}-${c.col}"]`);
        if (!node) continue;
        const r = node.getBoundingClientRect();
        cells[`${c.row}-${c.col}`] = { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
      }
      setGeometry({ pattern, width: origin.width, height: origin.height, cells });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [pattern]);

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
    // The digit is only given away by the conclusion
    if (!currentHint || hintStep) return false;

    // Check if this is one of the cells with invalid notes
    if (currentHint.allCellsWithInvalidNotes) {
      return currentHint.allCellsWithInvalidNotes.some(cell => cell.row === row && cell.col === col);
    }

    return currentHint.row === row && currentHint.col === col;
  };

  const getInvalidNotesForCell = (row: number, col: number): number[] | undefined => {
    if (!currentHint?.allCellsWithInvalidNotes) {
      return ruledOut.filter(e => e.row === row && e.col === col).flatMap(e => e.digits);
    }

    const cellInfo = currentHint.allCellsWithInvalidNotes.find(cell => cell.row === row && cell.col === col);
    return cellInfo?.invalidNotes;
  };

  // One tab stop for the whole board: the selected cell, or the first cell
  const isTabStop = (row: number, col: number): boolean =>
    selectedCell ? selectedCell.row === row && selectedCell.col === col : row === 0 && col === 0;

  return (
    <div className="board-wrap" ref={wrapRef}>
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
    {pattern && geometry?.pattern === pattern && <PatternOverlay pattern={pattern} geometry={geometry} />}
    </div>
  );
};
