import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';
export type Look = 'paper' | 'graphite' | 'soft' | 'bauhaus';

export const LOOKS: { id: Look; name: string }[] = [
  { id: 'paper', name: 'Paper' },
  { id: 'graphite', name: 'Graphite' },
  { id: 'soft', name: 'Soft' },
  { id: 'bauhaus', name: 'Bauhaus' },
];

const DEFAULT_LOOK: Look = 'paper';

const isLook = (value: string | null): value is Look =>
  LOOKS.some(l => l.id === value);

export const useTheme = () => {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('sudoku-theme');
    if (saved === 'light' || saved === 'dark') return saved;

    // Check system preference
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [look, setLook] = useState<Look>(() => {
    const saved = localStorage.getItem('sudoku-look');
    return isLook(saved) ? saved : DEFAULT_LOOK;
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-look', look);
    localStorage.setItem('sudoku-theme', theme);
    localStorage.setItem('sudoku-look', look);

    // Keep the browser / PWA chrome in step with the page background
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    if (bg) {
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
    }
  }, [theme, look]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'light' ? 'dark' : 'light');
  };

  return { theme, toggleTheme, look, setLook };
};
