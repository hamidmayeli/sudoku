import React from 'react';
import { Icon } from './Icon';
import type { Theme } from '../hooks/useTheme';

interface HeaderProps {
  theme: Theme;
  onNewGame: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
}

export const Header: React.FC<HeaderProps> = ({ theme, onNewGame, onOpenSettings, onToggleTheme }) => (
  <header className="game-header">
    <h1 className="title">Sudoku</h1>
    <div className="header-actions">
      <button type="button" className="icon-btn" onClick={onNewGame} aria-label="New game" title="New game">
        <Icon name="plus" />
      </button>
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
  </header>
);
