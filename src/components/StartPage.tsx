import React from 'react';
import type { Board, Difficulty } from '../types/sudoku.types';
import type { Look, Theme } from '../hooks/useTheme';
import { Icon } from './Icon';
import { LookMark } from './LookMark';

export interface SavedGameSummary {
  board: Board;
  difficulty: Difficulty;
}

interface StartPageProps {
  theme: Theme;
  look: Look;
  savedGame: SavedGameSummary | null;
  onStartGame: (difficulty: Difficulty) => void;
  onContinue: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
}

const DIFFICULTIES: { id: Difficulty; label: string; pips: number }[] = [
  { id: 'easy', label: 'Easy', pips: 1 },
  { id: 'medium', label: 'Medium', pips: 2 },
  { id: 'hard', label: 'Hard', pips: 3 },
];

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export const StartPage: React.FC<StartPageProps> = ({
  theme,
  look,
  savedGame,
  onStartGame,
  onContinue,
  onOpenSettings,
  onToggleTheme
}) => {
  const filled = savedGame
    ? savedGame.board.reduce((n, row) => n + row.filter(c => c.value !== null).length, 0)
    : 0;

  return (
    <div className="home">
      <div className="home-top">
        <LookMark look={look} />
        <div className="header-actions">
          <button type="button" className="icon-btn" onClick={onOpenSettings} aria-label="Settings" title="Settings">
            <Icon name="sliders" />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title="Toggle theme"
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>
      </div>

      <h1 className="title home-title">Sudoku</h1>

      {savedGame && (
        <section className="home-section" aria-labelledby="saved-heading">
          <h2 id="saved-heading" className="eyebrow">Saved game</h2>
          <div className="continue-card">
            <div className="mini-board" aria-hidden="true">
              {savedGame.board.flat().map((cell, i) => (
                <span
                  key={i}
                  className={cell.value === null ? 'mini-cell' : cell.isInitial ? 'mini-cell given' : 'mini-cell user'}
                />
              ))}
            </div>
            <div className="continue-info">
              <div className="continue-difficulty">{cap(savedGame.difficulty)}</div>
              <div className="continue-count">{filled} of 81 filled</div>
              <div
                className="progress"
                role="progressbar"
                aria-label="Progress"
                aria-valuemin={0}
                aria-valuemax={81}
                aria-valuenow={filled}
              >
                <div className="progress-fill" style={{ width: `${(filled / 81) * 100}%` }} />
              </div>
              <button type="button" className="continue-btn" onClick={onContinue}>
                <span>Continue</span>
                <Icon name="chev" size={18} strokeWidth={2.4} />
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="home-section" aria-labelledby="new-heading">
        <h2 id="new-heading" className="eyebrow">New game</h2>
        <div className="difficulty-tiles">
          {DIFFICULTIES.map(d => (
            <button
              key={d.id}
              type="button"
              className={`difficulty-tile ${d.id}`}
              onClick={() => onStartGame(d.id)}
            >
              <span className="pips" aria-hidden="true">
                {[1, 2, 3].map(n => (
                  <span key={n} className={n <= d.pips ? 'pip on' : 'pip'} />
                ))}
              </span>
              <span className="tile-label">{d.label}</span>
            </button>
          ))}
        </div>
      </section>

      <details className="how-to">
        <summary>
          <span>How to play</span>
          <Icon name="chev" size={18} strokeWidth={2.4} />
        </summary>
        <ul>
          <li>Fill the 9×9 grid with digits 1-9</li>
          <li>Each row, column, and 3×3 box must contain all digits 1-9</li>
          <li>Use keyboard (1-9, arrows) or tap cells and use the number pad</li>
          <li>Turn on notes mode to add candidate numbers</li>
          <li>Use hints if you get stuck</li>
        </ul>
      </details>
    </div>
  );
};
