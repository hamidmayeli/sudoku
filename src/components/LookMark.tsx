import React from 'react';
import type { Look } from '../hooks/useTheme';

/** Small logo glyph that changes with the selected look. */
export const LookMark: React.FC<{ look: Look }> = ({ look }) => {
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];

  if (look === 'bauhaus') {
    return (
      <svg className="look-mark" width="72" height="40" viewBox="0 0 72 40" aria-hidden="true">
        <rect x="0" y="0" width="24" height="40" fill="#ffc72c" />
        <rect x="24" y="0" width="24" height="40" fill="#1f4fd8" />
        <rect x="48" y="0" width="24" height="40" fill="#d42e22" />
        <rect x="1.5" y="1.5" width="69" height="37" fill="none" stroke="var(--ink)" strokeWidth="3" />
      </svg>
    );
  }

  if (look === 'graphite') {
    return (
      <svg className="look-mark" width="60" height="60" viewBox="0 0 60 60" aria-hidden="true">
        {cells.map(i => (
          <rect
            key={i}
            x={(i % 3) * 21}
            y={Math.floor(i / 3) * 21}
            width="18"
            height="18"
            rx="3"
            fill={[1, 3, 8].includes(i) ? 'var(--accent)' : 'var(--line)'}
          />
        ))}
      </svg>
    );
  }

  if (look === 'soft') {
    return (
      <svg className="look-mark" width="68" height="68" viewBox="0 0 68 68" aria-hidden="true">
        {cells.map(i => (
          <rect
            key={i}
            x={(i % 3) * 24}
            y={Math.floor(i / 3) * 24}
            width="20"
            height="20"
            rx="7"
            fill={i % 2 === 0 ? 'var(--accent)' : 'var(--accent-2)'}
          />
        ))}
      </svg>
    );
  }

  return (
    <svg className="look-mark" width="70" height="70" viewBox="0 0 70 70" aria-hidden="true">
      <rect width="70" height="70" fill="var(--ink)" />
      {cells.map(i => (
        <rect
          key={i}
          x={2 + (i % 3) * 22}
          y={2 + Math.floor(i / 3) * 22}
          width="20"
          height="20"
          fill={i % 2 === 0 ? 'var(--accent)' : 'var(--surface)'}
        />
      ))}
    </svg>
  );
};
