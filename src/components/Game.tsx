import React, { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from 'react';
import { Board } from './Board';
import { Header } from './Header';
import { Toolbar } from './Toolbar';
import { Keypad } from './Keypad';
import { StartPage } from './StartPage';
import { SettingsSheet } from './SettingsSheet';
import { HintBox } from './HintBox';
import { useVictoryBlast } from '../hooks/useVictoryBlast';
import type { GameState, Difficulty, HintResult } from '../types/sudoku.types';
import { useTheme } from '../hooks/useTheme';
import { useStoredFlag } from '../hooks/useStoredFlag';
import { useGameEventBus } from '../hooks/useGameEventBus';
import {
  generateGame,
  convertToBoard,
  isBoardComplete,
  recalculateIncorrectCells
} from '../utils/sudoku';
import { getAdvancedHint } from '../utils/hintSolver';
import { parseImportedGame } from '../utils/importGame';
import {
  loadGameCore,
  saveGameCore,
  saveGameCoreFields,
  saveHistoryEntry,
  pushHistoryEntry,
  loadHistoryEntry,
  clearHistory,
  saveSnapshot,
  loadSnapshot,
  removeLastSnapshot,
  clearSnapshots,
  clearAllGameData,
  storedToBoard,
  boardToStored,
  type GameCoreFields,
} from '../services/gameStorage';

// ---------------------------------------------------------------------------
// Helpers to convert between in-memory GameState and StoredGameCore
// ---------------------------------------------------------------------------

function gameStateToCore(gs: GameState): GameCoreFields {
  return {
    board: boardToStored(gs.board),
    solution: gs.solution,
    selectedCell: gs.selectedCell,
    difficulty: gs.difficulty,
    showIncorrect: gs.showIncorrect,
    notesMode: gs.notesMode,
    isComplete: gs.isComplete,
    historyIndex: gs.historyIndex,
    historyLength: gs.historyLength,
    snapshotCount: gs.snapshotCount,
    inputMode: gs.inputMode,
    selectedNumber: gs.selectedNumber,
    highlightNotes: gs.highlightNotes,
  };
}

function coreToGameState(core: GameCoreFields): GameState {
  return {
    board: storedToBoard(core.board),
    solution: core.solution,
    selectedCell: core.selectedCell,
    difficulty: core.difficulty,
    showIncorrect: core.showIncorrect,
    notesMode: core.notesMode,
    isComplete: core.isComplete,
    historyIndex: core.historyIndex,
    historyLength: core.historyLength,
    snapshotCount: core.snapshotCount,
    inputMode: core.inputMode,
    selectedNumber: core.selectedNumber,
    highlightNotes: core.highlightNotes,
  };
}

function makeDefaultState(): GameState {
  const { puzzle, solution } = generateGame('medium');
  const initialBoard = convertToBoard(puzzle);
  return {
    board: initialBoard,
    solution,
    selectedCell: null,
    difficulty: 'medium',
    showIncorrect: false,
    notesMode: false,
    isComplete: false,
    historyIndex: 0,
    historyLength: 1,
    snapshotCount: 0,
    inputMode: 'number-first',
    selectedNumber: null,
    highlightNotes: true,
  };
}

export const Game: React.FC = () => {
  const { theme, toggleTheme, look, setLook } = useTheme();
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState<'home' | 'game'>('home');
  const [hasSavedGame, setHasSavedGame] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [currentHint, setCurrentHint] = useState<HintResult | null>(null);
  // Two-step hints: show the technique first, reveal the cells on request
  const [twoStepHints, toggleTwoStepHints] = useStoredFlag('sudoku-two-step-hints', false);
  const [hintRevealed, setHintRevealed] = useState(true);
  const [gameState, setGameState] = useState<GameState>(makeDefaultState);

  // Track previous state for persistence diffing
  const prevStateRef = useRef<GameState | null>(null);
  // Set by redo so the persistence effect doesn't record it as a new move
  const redoRef = useRef(false);
  // Position in a multi-step hint; steps.length is the conclusion
  const [hintStepIndex, setHintStepIndex] = useState(0);
  // Selection before a hint moved it, so dismissing the hint can put it back
  const selectionBeforeHintRef = useRef<GameState['selectedCell']>(null);

  // The last digit is fired at the board before the "Solved!" message shows
  const gameRef = useRef<HTMLDivElement>(null);
  const celebrated = useVictoryBlast(gameRef, gameState.board, gameState.isComplete && screen === 'game');

  // On phones the hint sheet fits below the board only with the page at the top.
  // Go there when a hint opens, and back once it has closed. handleHint saves the
  // position: by the time this runs, the board may have shrunk and moved the page.
  const hintOpen = currentHint !== null;
  const scrollBeforeHintRef = useRef(0);
  useLayoutEffect(() => {
    if (!window.matchMedia('(max-width: 899px)').matches) return;
    window.scrollTo(0, hintOpen ? 0 : scrollBeforeHintRef.current);
  }, [hintOpen]);

  // --- Initial load from IndexedDB ---
  useEffect(() => {
    (async () => {
      const core = await loadGameCore();
      if (core) {
        const loaded = coreToGameState(core);
        // Older versions could leave a hint's cell selected in Number First mode
        if (loaded.inputMode === 'number-first') loaded.selectedCell = null;
        setGameState(loaded);
        setHasSavedGame(true);
      }
      setLoading(false);
    })();
  }, []);

  // --- Persist changes to IndexedDB ---
  useEffect(() => {
    // Nothing is saved until a game exists (loaded, or started by the player)
    if (loading || !hasSavedGame) return;

    const prev = prevStateRef.current;
    prevStateRef.current = gameState;

    // Nothing to persist until first real state
    if (!prev) {
      // Initial save after load
      if (!gameState.isComplete) {
        saveGameCore(gameStateToCore(gameState));
      }
      return;
    }

    if (gameState.isComplete) {
      clearAllGameData();
      return;
    }

    // Build a partial update with only the fields that changed
    const delta: Partial<GameCoreFields> = {};
    if (prev.board !== gameState.board) delta.board = boardToStored(gameState.board);
    if (prev.selectedCell !== gameState.selectedCell) delta.selectedCell = gameState.selectedCell;
    if (prev.showIncorrect !== gameState.showIncorrect) delta.showIncorrect = gameState.showIncorrect;
    if (prev.notesMode !== gameState.notesMode) delta.notesMode = gameState.notesMode;
    if (prev.inputMode !== gameState.inputMode) delta.inputMode = gameState.inputMode;
    if (prev.selectedNumber !== gameState.selectedNumber) delta.selectedNumber = gameState.selectedNumber;
    if (prev.highlightNotes !== gameState.highlightNotes) delta.highlightNotes = gameState.highlightNotes;
    if (prev.historyIndex !== gameState.historyIndex) delta.historyIndex = gameState.historyIndex;
    if (prev.historyLength !== gameState.historyLength) delta.historyLength = gameState.historyLength;
    if (prev.snapshotCount !== gameState.snapshotCount) delta.snapshotCount = gameState.snapshotCount;

    if (Object.keys(delta).length > 0) {
      saveGameCoreFields(delta);
    }

    // A new move (also hints and snapshot restores) steps the history index
    // forward by one. Undo steps it back; redo also steps forward, so it is
    // flagged by the handler. Saving replaces any old "redo" entries.
    const boardChanged = prev.board !== gameState.board;
    const wasRedo = redoRef.current;
    if (boardChanged) redoRef.current = false;
    if (boardChanged && !wasRedo && gameState.historyIndex === prev.historyIndex + 1) {
      pushHistoryEntry(gameState.historyIndex, gameState.board);
    }
  }, [gameState, loading, hasSavedGame]);

  // --- Event bus ---
  const dispatch = useGameEventBus(setGameState);

  const handleCellClick = useCallback(
    (row: number, col: number): void => dispatch({ type: 'CELL_CLICKED', row, col }),
    [dispatch]
  );

  const handleNumberInput = useCallback(
    (num: number): void => dispatch({ type: 'NUMBER_CLICKED', num }),
    [dispatch]
  );

  const handleClearCell = useCallback(
    (): void => dispatch({ type: 'CLEAR_CLICKED' }),
    [dispatch]
  );

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      // Only act on the game screen, and leave browser shortcuts (Ctrl+1 …) alone
      if (screen !== 'game' || e.ctrlKey || e.metaKey || e.altKey) return;
      // Don't enter digits while the settings sheet is open
      if (document.querySelector('dialog[open]')) return;
      if (e.key >= '1' && e.key <= '9') {
        handleNumberInput(parseInt(e.key));
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        handleClearCell();
      } else if (gameState.selectedCell && !gameState.isComplete) {
        const { row, col } = gameState.selectedCell;
        let newRow = row;
        let newCol = col;

        switch (e.key) {
          case 'ArrowUp':
            newRow = Math.max(0, row - 1);
            e.preventDefault();
            break;
          case 'ArrowDown':
            newRow = Math.min(8, row + 1);
            e.preventDefault();
            break;
          case 'ArrowLeft':
            newCol = Math.max(0, col - 1);
            e.preventDefault();
            break;
          case 'ArrowRight':
            newCol = Math.min(8, col + 1);
            e.preventDefault();
            break;
        }

        if (newRow !== row || newCol !== col) {
          setGameState(prev => ({
            ...prev,
            selectedCell: { row: newRow, col: newCol }
          }));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [screen, handleNumberInput, handleClearCell, gameState.selectedCell, gameState.isComplete]);

  // Start new game
  const handleNewGame = async (difficulty: Difficulty): Promise<void> => {
    await clearAllGameData();
    const { puzzle, solution } = generateGame(difficulty);
    const initialBoard = convertToBoard(puzzle);
    const newState: GameState = {
      board: initialBoard,
      solution,
      selectedCell: null,
      difficulty,
      showIncorrect: gameState.showIncorrect,
      notesMode: false,
      isComplete: false,
      historyIndex: 0,
      historyLength: 1,
      snapshotCount: 0,
      inputMode: gameState.inputMode,
      selectedNumber: null,
      highlightNotes: gameState.highlightNotes,
    };
    setGameState(newState);
    setCurrentHint(null);
    setHasSavedGame(true);
    setScreen('game');

    // Persist initial state
    await saveGameCore(gameStateToCore(newState));
    await saveHistoryEntry(0, initialBoard);
  };

  const handleRestartGame = async (): Promise<void> => {
    await clearHistory();
    await clearSnapshots();

    setGameState(prev => {
      const restartedBoard = prev.board.map(row =>
        row.map(cell => ({
          ...cell,
          value: cell.isInitial ? cell.value : null,
          notes: new Set<number>(),
          isIncorrect: false
        }))
      );

      const newState: GameState = {
        ...prev,
        board: restartedBoard,
        selectedCell: null,
        notesMode: false,
        isComplete: false,
        historyIndex: 0,
        historyLength: 1,
        snapshotCount: 0,
        selectedNumber: null,
      };

      // Save initial history entry
      saveHistoryEntry(0, restartedBoard);

      return newState;
    });
    setCurrentHint(null);
  };

  // Replace the current game with one pasted from an export. Returns an error message, or null on success.
  const handleImportGame = async (text: string): Promise<string | null> => {
    const result = parseImportedGame(text.trim());
    if (!result.ok) return result.error;

    const board = storedToBoard(result.core.board);
    recalculateIncorrectCells(board, result.core.solution, result.core.showIncorrect);
    const newState = coreToGameState({ ...result.core, board: boardToStored(board) });

    await clearAllGameData();
    setGameState(newState);
    setCurrentHint(null);
    setHasSavedGame(true);
    setScreen('game');
    await saveGameCore(gameStateToCore(newState));
    await saveHistoryEntry(0, board);
    return null;
  };

  // Toggle show incorrect
  const handleToggleIncorrect = (): void => {
    setGameState(prev => {
      const newShowIncorrect = !prev.showIncorrect;
      const newBoard = prev.board.map(r => r.map(c => ({ ...c, notes: new Set(c.notes) })));
      recalculateIncorrectCells(newBoard, prev.solution, newShowIncorrect);
      
      return {
        ...prev,
        board: newBoard,
        showIncorrect: newShowIncorrect
      };
    });
  };

  // Toggle notes mode
  const handleToggleNotes = (): void => {
    setGameState(prev => ({
      ...prev,
      notesMode: !prev.notesMode
    }));
  };

  // Toggle input mode
  const handleToggleInputMode = (): void => {
    setGameState(prev => ({
      ...prev,
      inputMode: prev.inputMode === 'cell-first' ? 'number-first' : 'cell-first',
      selectedNumber: null,
      selectedCell: prev.inputMode === 'cell-first' ? null : prev.selectedCell
    }));
  };

  // Toggle highlight notes
  const handleToggleHighlightNotes = (): void => {
    setGameState(prev => ({
      ...prev,
      highlightNotes: !prev.highlightNotes
    }));
  };

  // Get hint
  // In Number First mode cells aren't selected by the player, so a hint's selection
  // must never outlive the hint. In Cell First mode the player's own selection comes back.
  const selectionToKeep: GameState['selectedCell'] =
    gameState.inputMode === 'number-first' ? null : gameState.selectedCell;

  // A multi-step hint never selects its cell: that would give the answer's place away
  const selectHintCell = (hint: HintResult): void => {
    if (hint.steps) return;
    setGameState(prev => ({ ...prev, selectedCell: { row: hint.row, col: hint.col } }));
  };

  // Undo the selection the open hint made; leave it if the player picked another cell
  const releaseHintSelection = (): void => {
    // Nothing was selected before the reveal, or by a multi-step hint
    if (!currentHint || !hintRevealed || currentHint.steps) return;
    const { row, col } = currentHint;
    const restore = selectionBeforeHintRef.current;
    setGameState(prev =>
      prev.selectedCell?.row === row && prev.selectedCell?.col === col
        ? { ...prev, selectedCell: restore }
        : prev
    );
  };

  const handleHint = (): void => {
    if (gameState.isComplete) return;
    const hint = getAdvancedHint(gameState.board, gameState.solution);
    if (!hint) return;
    if (!currentHint) scrollBeforeHintRef.current = window.scrollY;
    // Asking again while the open hint's cell is still selected: hand back the
    // selection from before it. Otherwise the current selection is the player's own.
    const { selectedCell } = gameState;
    const hintHasSelection =
      currentHint && hintRevealed && !currentHint.steps &&
      selectedCell?.row === currentHint.row && selectedCell?.col === currentHint.col;
    if (hintHasSelection) releaseHintSelection();
    else selectionBeforeHintRef.current = selectionToKeep;
    // With two-step hints, first only the technique's name: nothing is highlighted or selected yet
    if (!twoStepHints) selectHintCell(hint);
    setHintRevealed(!twoStepHints);
    setHintStepIndex(0);
    setCurrentHint(hint);
  };

  // Step 2 of a two-step hint: show the cells and the explanation
  const revealHint = (): void => {
    if (!currentHint) return;
    selectionBeforeHintRef.current = selectionToKeep;
    selectHintCell(currentHint);
    setHintRevealed(true);
  };

  // Apply hint
  const applyHint = (): void => {
    if (!currentHint) return;
    const { row, col, value, action, invalidNotes, allCellsWithInvalidNotes, steps } = currentHint;
    const restoreSelection = selectionBeforeHintRef.current;

    setGameState(prev => {
      const newBoard = prev.board.map(r => r.map(c => ({ ...c, notes: new Set(c.notes) })));
      
      if (action === 'remove-note') {
        if (allCellsWithInvalidNotes && allCellsWithInvalidNotes.length > 0) {
          allCellsWithInvalidNotes.forEach(cellInfo => {
            cellInfo.invalidNotes.forEach(note => {
              newBoard[cellInfo.row][cellInfo.col].notes.delete(note);
            });
          });
        } else {
          const notesToRemove = invalidNotes || [value];
          notesToRemove.forEach(note => {
            newBoard[row][col].notes.delete(note);
          });
        }
      } else {
        newBoard[row][col].value = prev.solution[row][col];
        newBoard[row][col].isIncorrect = false;
        newBoard[row][col].notes.clear();
      }

      recalculateIncorrectCells(newBoard, prev.solution, prev.showIncorrect);
      const complete = isBoardComplete(newBoard, prev.solution);
      const newHistoryIndex = prev.historyIndex + 1;

      return {
        ...prev,
        board: newBoard,
        isComplete: complete,
        historyIndex: newHistoryIndex,
        historyLength: newHistoryIndex + 1,
        // Hand the selection back: the hint's cell shouldn't stay selected
        selectedCell:
          !steps && prev.selectedCell?.row === row && prev.selectedCell?.col === col
            ? restoreSelection
            : prev.selectedCell,
      };
    });

    setCurrentHint(null);
  };

  const closeHint = (): void => {
    releaseHintSelection();
    setCurrentHint(null);
  };

  // Undo — load board from IndexedDB
  const handleUndo = async (): Promise<void> => {
    if (gameState.historyIndex <= 0) return;
    const newIndex = gameState.historyIndex - 1;
    const board = await loadHistoryEntry(newIndex);
    if (!board) return;

    setGameState(prev => {
      recalculateIncorrectCells(board, prev.solution, prev.showIncorrect);
      const complete = isBoardComplete(board, prev.solution);
      return {
        ...prev,
        board,
        historyIndex: newIndex,
        isComplete: complete,
      };
    });
  };

  // Redo — load board from IndexedDB
  const handleRedo = async (): Promise<void> => {
    if (gameState.historyIndex >= gameState.historyLength - 1) return;
    const newIndex = gameState.historyIndex + 1;
    const board = await loadHistoryEntry(newIndex);
    if (!board) return;

    redoRef.current = true;
    setGameState(prev => {
      recalculateIncorrectCells(board, prev.solution, prev.showIncorrect);
      const complete = isBoardComplete(board, prev.solution);
      return {
        ...prev,
        board,
        historyIndex: newIndex,
        isComplete: complete,
      };
    });
  };

  // Take snapshot
  const handleTakeSnapshot = (): void => {
    setGameState(prev => {
      const currentBoard = prev.board.map(r => r.map(c => ({ ...c, notes: new Set(c.notes) })));
      const newCount = prev.snapshotCount + 1;
      saveSnapshot(prev.snapshotCount, currentBoard);
      return {
        ...prev,
        snapshotCount: newCount,
      };
    });
  };

  // Undo to last snapshot
  const handleUndoToSnapshot = async (): Promise<void> => {
    if (gameState.snapshotCount <= 0) return;
    const snapIndex = gameState.snapshotCount - 1;
    const board = await loadSnapshot(snapIndex);
    if (!board) return;

    await removeLastSnapshot(gameState.snapshotCount);

    setGameState(prev => {
      recalculateIncorrectCells(board, prev.solution, prev.showIncorrect);
      const complete = isBoardComplete(board, prev.solution);
      const newHistoryIndex = prev.historyIndex + 1;

      return {
        ...prev,
        board,
        snapshotCount: snapIndex,
        historyIndex: newHistoryIndex,
        historyLength: newHistoryIndex + 1,
        isComplete: complete,
      };
    });
  };

  // How many times each digit (1-9) is on the board
  const digitCounts = useMemo(() => {
    const counts = new Array<number>(10).fill(0);
    for (const row of gameState.board) {
      for (const cell of row) {
        if (cell.value !== null) counts[cell.value]++;
      }
    }
    return counts;
  }, [gameState.board]);

  // Digits that are already placed 9 times can't be entered again
  const getDisabledDigits = (): Set<number> => {
    const disabled = new Set<number>();
    if (gameState.notesMode) return disabled;
    for (let digit = 1; digit <= 9; digit++) {
      if (digitCounts[digit] >= 9) disabled.add(digit);
    }
    return disabled;
  };

  const goHome = (): void => {
    setCurrentHint(null);
    setScreen('home');
  };

  if (loading) {
    return <div className="loading" role="status">Loading…</div>;
  }

  const inGame = screen === 'game';

  const settings = (
    <SettingsSheet
      open={settingsOpen}
      onClose={() => setSettingsOpen(false)}
      look={look}
      onSelectLook={setLook}
      theme={theme}
      onToggleTheme={toggleTheme}
      onImport={handleImportGame}
      twoStepHints={twoStepHints}
      onToggleTwoStepHints={toggleTwoStepHints}
      game={inGame ? {
        showIncorrect: gameState.showIncorrect,
        inputMode: gameState.inputMode,
        highlightNotes: gameState.highlightNotes,
        onToggleIncorrect: handleToggleIncorrect,
        onToggleInputMode: handleToggleInputMode,
        onToggleHighlightNotes: handleToggleHighlightNotes,
        onRestartGame: handleRestartGame,
      } : null}
    />
  );

  if (!inGame) {
    const savedGame = hasSavedGame && !gameState.isComplete
      ? { board: gameState.board, difficulty: gameState.difficulty }
      : null;
    return (
      <>
        <StartPage
          theme={theme}
          look={look}
          savedGame={savedGame}
          onStartGame={handleNewGame}
          onContinue={() => setScreen('game')}
          onOpenSettings={() => setSettingsOpen(true)}
          onToggleTheme={toggleTheme}
        />
        {settings}
      </>
    );
  }

  // What the board shows of the hint: nothing until a two-step hint is revealed
  const shownHint = currentHint && hintRevealed ? currentHint : null;
  const hintSteps = shownHint?.steps;
  const hintStep = hintSteps?.[hintStepIndex] ?? null;
  const numberFirst = gameState.inputMode === 'number-first';
  const keypadDisabled = gameState.isComplete || (gameState.inputMode === 'cell-first' && !gameState.selectedCell);

  return (
    <div className="game" ref={gameRef}>
      <Header
        theme={theme}
        onNewGame={goHome}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={toggleTheme}
      />

      <div className="game-board">
        {gameState.isComplete && celebrated && (
          <div className="complete-message" role="status">
            <strong>Solved!</strong> You completed the puzzle.
            <button type="button" className="text-btn primary" onClick={goHome}>New game</button>
          </div>
        )}
        <Board
          board={gameState.board}
          selectedCell={gameState.isComplete ? null : gameState.selectedCell}
          highlightedValue={
            // The digit highlight looks like a hint's, so it would blur which cells a step is about
            // and a finished board shows plain digits
            hintSteps || gameState.isComplete ? null :
            numberFirst
              ? gameState.selectedNumber && gameState.selectedNumber !== 0 ? gameState.selectedNumber : null
              : gameState.selectedCell
                ? gameState.board[gameState.selectedCell.row][gameState.selectedCell.col].value
                : null
          }
          highlightNotes={gameState.highlightNotes}
          onCellClick={handleCellClick}
          hintAffectedCells={hintStep?.eliminations ?? shownHint?.affectedCells ?? []}
          currentHint={shownHint}
          hintStep={hintStep}
          ruledOut={hintSteps?.slice(0, hintStepIndex + 1).flatMap(s => s.eliminations)}
        />
      </div>

      <div className="game-side">
        <Toolbar
          notesMode={gameState.notesMode}
          isComplete={gameState.isComplete}
          canUndo={gameState.historyIndex > 0}
          canRedo={gameState.historyIndex < gameState.historyLength - 1}
          hasSnapshots={gameState.snapshotCount > 0}
          snapshotCount={gameState.snapshotCount}
          clearDisabled={keypadDisabled}
          isClearSelected={numberFirst ? gameState.selectedNumber === 0 : undefined}
          onToggleNotes={handleToggleNotes}
          onClear={handleClearCell}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onTakeSnapshot={handleTakeSnapshot}
          onUndoToSnapshot={handleUndoToSnapshot}
          onHint={handleHint}
        />
        {currentHint && (
          <HintBox
            hint={currentHint}
            revealed={hintRevealed}
            stepIndex={hintStepIndex}
            onStepChange={setHintStepIndex}
            onReveal={revealHint}
            onAccept={applyHint}
            onReject={closeHint}
          />
        )}
        <Keypad
          onNumberClick={handleNumberInput}
          disabled={keypadDisabled}
          selectedNumber={numberFirst ? gameState.selectedNumber : undefined}
          digitCounts={digitCounts}
          disabledDigits={getDisabledDigits()}
        />
      </div>
      {settings}
    </div>
  );
};
