export type CellValue = number | null;
export type Difficulty = 'easy' | 'medium' | 'hard';
export type InputMode = 'cell-first' | 'number-first';

export interface CellData {
  value: CellValue;
  isInitial: boolean;
  notes: Set<number>;
  isIncorrect?: boolean;
}

export type Board = CellData[][];

export interface HintPatternCell {
  row: number;
  col: number;
  /** pivot = solid outline, wing = dashed outline, member = plain outline */
  role?: 'pivot' | 'wing' | 'member';
}

/** Cells to outline on the board, and optional lines joining them. */
export interface HintPattern {
  cells: HintPatternCell[];
  links?: {
    from: { row: number; col: number };
    to: { row: number; col: number };
    kind?: 'strong' | 'weak'; // strong = solid line, weak = dotted
  }[];
}

/** One deduction of a multi-step hint. */
export interface HintStep {
  title: string;
  text: string;
  pattern: HintPattern;
  /** Notes this deduction rules out */
  eliminations: { row: number; col: number; digits: number[] }[];
}

export interface HintResult {
  row: number;
  col: number;
  value: number;
  invalidNotes?: number[]; // For remove-note action, all notes to remove from primary cell
  allCellsWithInvalidNotes?: { row: number; col: number; invalidNotes: number[] }[]; // All cells with invalid notes
  strategy: string;
  explanation: string;
  action?: 'add-value' | 'add-note' | 'remove-note';
  affectedCells?: { row: number; col: number }[];
  highlightedRegions?: {
    type: 'row' | 'col' | 'block';
    index: number;
  }[];
  pattern?: HintPattern; // outlines drawn on the board
  steps?: HintStep[]; // shown one at a time before `explanation`, which is then the conclusion
}

export interface GameState {
  board: Board;
  solution: number[][];
  selectedCell: { row: number; col: number } | null;
  difficulty: Difficulty;
  showIncorrect: boolean;
  notesMode: boolean;
  isComplete: boolean;
  historyIndex: number;
  historyLength: number;
  snapshotCount: number;
  inputMode: InputMode;
  selectedNumber: number | null;
  highlightNotes: boolean;
}

export type GameAction =
  | { type: 'CELL_CLICKED'; row: number; col: number }
  | { type: 'NUMBER_CLICKED'; num: number }
  | { type: 'CLEAR_CLICKED' };
