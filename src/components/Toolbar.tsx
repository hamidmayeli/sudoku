import React from 'react';
import { Icon } from './Icon';

interface ToolbarProps {
  notesMode: boolean;
  isComplete: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasSnapshots: boolean;
  snapshotCount: number;
  clearDisabled: boolean;
  isClearSelected?: boolean;
  onToggleNotes: () => void;
  onClear: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onTakeSnapshot: () => void;
  onUndoToSnapshot: () => void;
  onHint: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  notesMode,
  isComplete,
  canUndo,
  canRedo,
  hasSnapshots,
  snapshotCount,
  clearDisabled,
  isClearSelected,
  onToggleNotes,
  onClear,
  onUndo,
  onRedo,
  onTakeSnapshot,
  onUndoToSnapshot,
  onHint
}) => (
  <div className="tools" role="toolbar" aria-label="Game tools">
    <button type="button" className="icon-btn" onClick={onUndo} disabled={isComplete || !canUndo} aria-label="Undo" title="Undo">
      <Icon name="undo" />
    </button>
    <button type="button" className="icon-btn" onClick={onRedo} disabled={isComplete || !canRedo} aria-label="Redo" title="Redo">
      <Icon name="redo" />
    </button>
    <button
      type="button"
      className="icon-btn"
      onClick={onToggleNotes}
      disabled={isComplete}
      aria-pressed={notesMode}
      aria-label="Notes mode"
      title="Toggle notes mode"
    >
      <Icon name="pencil" />
    </button>
    <button
      type="button"
      className="icon-btn"
      onClick={onClear}
      disabled={clearDisabled}
      aria-pressed={isClearSelected}
      aria-label="Clear cell"
      title="Clear cell"
    >
      <Icon name="eraser" />
    </button>
    <button type="button" className="icon-btn snapshot-button" onClick={onTakeSnapshot} disabled={isComplete} aria-label="Save snapshot" title="Save current state">
      <Icon name="cam" />
      {snapshotCount > 0 && (
        <span className="snapshot-count-badge" aria-label={`${snapshotCount} snapshots saved`}>
          {snapshotCount}
        </span>
      )}
    </button>
    <button type="button" className="icon-btn" onClick={onUndoToSnapshot} disabled={isComplete || !hasSnapshots} aria-label="Restore last snapshot" title="Restore last snapshot">
      <Icon name="restore" />
    </button>
    <button type="button" className="icon-btn tool-hint" onClick={onHint} disabled={isComplete} aria-label="Get a hint" title="Get a hint">
      <Icon name="bulb" size={20} />
      <span className="tool-hint-label">Hint</span>
    </button>
  </div>
);
