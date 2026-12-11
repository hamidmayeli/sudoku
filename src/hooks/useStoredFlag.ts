import { useEffect, useState } from 'react';

/** A boolean preference kept in localStorage (not tied to a particular game). */
export const useStoredFlag = (key: string, initial: boolean) => {
  const [value, setValue] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? initial : saved === 'true';
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // Storage unavailable (private mode etc.): the preference just won't persist
    }
  }, [key, value]);

  const toggle = () => setValue(prev => !prev);
  return [value, toggle] as const;
};
