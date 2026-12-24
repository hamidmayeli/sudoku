import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { Board } from '../types/sudoku.types';
import { playVictoryBlast } from '../utils/victoryBlast';

/**
 * Plays the end-of-game animation when a move completes the board.
 * Returns true once it is over (or was skipped), i.e. when the "Solved!" message may show.
 */
export const useVictoryBlast = (
  gameRef: RefObject<HTMLElement | null>,
  board: Board,
  finished: boolean
): boolean => {
  const [over, setOver] = useState(false);
  const boardRef = useRef(board);
  const lastMoveRef = useRef<{ row: number; col: number } | null>(null);

  // Remember which cell changed last; this runs before the effect below
  useLayoutEffect(() => {
    const before = boardRef.current;
    boardRef.current = board;
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        if (before[row]?.[col]?.value !== board[row]?.[col]?.value) {
          lastMoveRef.current = { row, col };
          return;
        }
      }
    }
  }, [board]);

  // A layout effect, so the last digit is never painted in its cell before it is fired
  useLayoutEffect(() => {
    if (!finished) return;
    const done = (): void => setOver(true);
    const game = gameRef.current;
    const last = lastMoveRef.current;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let stop = (): void => {};
    if (game && last && !calm) stop = playVictoryBlast({ game, last, onDone: done });
    else done();
    return () => {
      stop();
      setOver(false);
    };
  }, [finished, gameRef]);

  return over;
};
