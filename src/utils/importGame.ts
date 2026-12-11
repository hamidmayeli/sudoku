import type { Difficulty, InputMode } from '../types/sudoku.types';
import type { GameCoreFields, StoredBoard } from '../services/gameStorage';

export type ImportResult =
  | { ok: true; core: GameCoreFields }
  | { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isDigit = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 9;

/** Every row, column and 3×3 box holds 1-9 exactly once. */
const isValidSolution = (grid: number[][]): boolean => {
  const complete = (cells: number[]): boolean =>
    new Set(cells).size === 9 && cells.every(isDigit);
  for (let i = 0; i < 9; i++) {
    if (!complete(grid[i])) return false;
    if (!complete(grid.map(row => row[i]))) return false;
    const br = Math.floor(i / 3) * 3;
    const bc = (i % 3) * 3;
    const box: number[] = [];
    for (let r = br; r < br + 3; r++) for (let c = bc; c < bc + 3; c++) box.push(grid[r][c]);
    if (!complete(box)) return false;
  }
  return true;
};

/**
 * Reads a game exported with "Export state" (or anything with the same shape).
 * History and snapshots are not part of an export, so the imported game starts
 * with a fresh undo history.
 */
export const parseImportedGame = (text: string): ImportResult => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That is not valid JSON. Paste the full text that was exported.' };
  }
  if (!isRecord(data)) return { ok: false, error: 'The data is not a saved game.' };

  // Solution
  const solution = data.solution;
  if (
    !Array.isArray(solution) || solution.length !== 9 ||
    !solution.every(row => Array.isArray(row) && row.length === 9)
  ) {
    return { ok: false, error: 'The solution grid is missing or is not 9×9.' };
  }
  if (!isValidSolution(solution as number[][])) {
    return { ok: false, error: 'The solution is not a valid Sudoku.' };
  }

  // Board
  const rawBoard = data.board;
  if (
    !Array.isArray(rawBoard) || rawBoard.length !== 9 ||
    !rawBoard.every(row => Array.isArray(row) && row.length === 9)
  ) {
    return { ok: false, error: 'The board is missing or is not 9×9.' };
  }
  const board: StoredBoard = [];
  for (let r = 0; r < 9; r++) {
    const row: StoredBoard[number] = [];
    for (let c = 0; c < 9; c++) {
      const cell = (rawBoard as unknown[][])[r][c];
      if (!isRecord(cell)) return { ok: false, error: `Row ${r + 1}, column ${c + 1} is not a cell.` };
      const value = cell.value ?? null;
      if (value !== null && !isDigit(value)) {
        return { ok: false, error: `Row ${r + 1}, column ${c + 1} has an invalid value.` };
      }
      const isInitial = cell.isInitial === true;
      if (isInitial && value !== (solution as number[][])[r][c]) {
        return { ok: false, error: `The given at row ${r + 1}, column ${c + 1} does not match the solution.` };
      }
      const notes = cell.notes ?? [];
      if (!Array.isArray(notes) || !notes.every(isDigit)) {
        return { ok: false, error: `Row ${r + 1}, column ${c + 1} has invalid notes.` };
      }
      row.push({ value, isInitial, notes: [...new Set(notes as number[])], isIncorrect: false });
    }
    board.push(row);
  }

  const difficulty: Difficulty =
    data.difficulty === 'easy' || data.difficulty === 'hard' ? data.difficulty : 'medium';
  const inputMode: InputMode = data.inputMode === 'cell-first' ? 'cell-first' : 'number-first';

  const sel = data.selectedCell;
  const selectedCell =
    isRecord(sel) &&
    Number.isInteger(sel.row) && Number.isInteger(sel.col) &&
    (sel.row as number) >= 0 && (sel.row as number) < 9 &&
    (sel.col as number) >= 0 && (sel.col as number) < 9
      ? { row: sel.row as number, col: sel.col as number }
      : null;

  const complete = board.every((row, r) =>
    row.every((cell, c) => cell.value === (solution as number[][])[r][c])
  );
  if (complete) return { ok: false, error: 'That game is already solved.' };

  return {
    ok: true,
    core: {
      board,
      solution: solution as number[][],
      selectedCell,
      difficulty,
      showIncorrect: data.showIncorrect === true,
      notesMode: data.notesMode === true,
      isComplete: false,
      // Exports carry no history or snapshots: start a new undo history
      historyIndex: 0,
      historyLength: 1,
      snapshotCount: 0,
      inputMode,
      selectedNumber: isDigit(data.selectedNumber) || data.selectedNumber === 0 ? (data.selectedNumber as number) : null,
      highlightNotes: data.highlightNotes !== false,
    },
  };
};
