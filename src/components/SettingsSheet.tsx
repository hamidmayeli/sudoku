import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { LOOKS, type Look, type Theme } from '../hooks/useTheme';
import { exportGameState } from '../services/gameStorage';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  look: Look;
  onSelectLook: (look: Look) => void;
  theme: Theme;
  onToggleTheme: () => void;
  /** Replace the current game with exported JSON. Resolves to an error message, or null on success. */
  onImport: (text: string) => Promise<string | null>;
  twoStepHints: boolean;
  onToggleTwoStepHints: () => void;
  /** Game options are only shown while a game is on screen */
  game: {
    showIncorrect: boolean;
    inputMode: 'cell-first' | 'number-first';
    highlightNotes: boolean;
    onToggleIncorrect: () => void;
    onToggleInputMode: () => void;
    onToggleHighlightNotes: () => void;
    onRestartGame: () => void;
  } | null;
}

interface SwitchRowProps {
  label: string;
  note?: string;
  checked: boolean;
  onChange: () => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({ label, note, checked, onChange }) => (
  <label className="switch-row">
    <span className="switch-label">
      {label}
      {note && <small className="switch-note">{note}</small>}
    </span>
    <input type="checkbox" role="switch" className="switch" checked={checked} onChange={onChange} />
  </label>
);

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  open,
  onClose,
  look,
  onSelectLook,
  theme,
  onToggleTheme,
  onImport,
  twoStepHints,
  onToggleTwoStepHints,
  game
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [exportStatus, setExportStatus] = useState('');
  const [importText, setImportText] = useState('');
  const [importStatus, setImportStatus] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const exportStateToClipboard = async () => {
    const json = await exportGameState();
    if (!json) {
      setExportStatus('No saved game to export');
      return;
    }
    try {
      await navigator.clipboard.writeText(json);
      setExportStatus('Copied to clipboard');
    } catch {
      setExportStatus('Could not copy to clipboard');
    }
  };

  const importGame = async () => {
    if (!importText.trim()) {
      setImportStatus('Paste the exported text first.');
      return;
    }
    const error = await onImport(importText);
    if (error) {
      setImportStatus(error);
      return;
    }
    setImportText('');
    setImportStatus('');
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="sheet settings-sheet"
      aria-labelledby="settings-title"
      onClose={onClose}
      onClick={e => {
        // Click on the backdrop (the dialog element itself) closes the sheet
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-handle" aria-hidden="true" />
      <div className="sheet-header">
        <h2 id="settings-title">Settings</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings">
          <Icon name="x" />
        </button>
      </div>

      <fieldset className="look-picker">
        <legend>Look</legend>
        <div className="look-options">
          {LOOKS.map(l => (
            <label key={l.id} className="look-option">
              <input
                type="radio"
                name="look"
                value={l.id}
                checked={look === l.id}
                onChange={() => onSelectLook(l.id)}
              />
              <span className={`look-chip look-chip-${l.id}`} aria-hidden="true">
                <i /><i /><i />
              </span>
              <span className="look-name">{l.name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="switch-list">
        <SwitchRow label="Dark theme" checked={theme === 'dark'} onChange={onToggleTheme} />
        <SwitchRow
          label="Two-step hints"
          note="Hints name the technique first. Tap Reveal to see where."
          checked={twoStepHints}
          onChange={onToggleTwoStepHints}
        />
        {game && (
          <>
            <SwitchRow label="Show incorrect" checked={game.showIncorrect} onChange={game.onToggleIncorrect} />
            <SwitchRow label="Number first" checked={game.inputMode === 'number-first'} onChange={game.onToggleInputMode} />
            <SwitchRow label="Highlight notes" checked={game.highlightNotes} onChange={game.onToggleHighlightNotes} />
          </>
        )}
      </div>

      {game && (
        <div className="sheet-actions">
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              game.onRestartGame();
              onClose();
            }}
          >
            Restart this game
          </button>
          <button type="button" className="text-btn" onClick={exportStateToClipboard}>
            Export state
          </button>
        </div>
      )}
      <p className="sheet-status" role="status">{exportStatus}</p>

      <details className="import-box">
        <summary>Import a saved game</summary>
        <p className="import-help">
          Paste the text from another device's <strong>Export state</strong>. This replaces your current game.
        </p>
        <textarea
          className="import-text"
          value={importText}
          onChange={e => {
            setImportText(e.target.value);
            setImportStatus('');
          }}
          rows={4}
          spellCheck={false}
          aria-label="Exported game data"
          placeholder='{"board": …}'
        />
        <button type="button" className="text-btn primary" onClick={importGame}>
          Import
        </button>
        <p className="sheet-status" role="status">{importStatus}</p>
      </details>
    </dialog>
  );
};
