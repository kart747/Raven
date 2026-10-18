import { useEffect, useState } from 'react';

const KEY = 'raven-theme';
const media = () => window.matchMedia?.('(prefers-color-scheme: dark)');

/** Light or dark: the system setting until the reader picks one (kept in localStorage). */
export function useTheme() {
  const [chosen, setChosen] = useState(() => {
    try { return localStorage.getItem(KEY); } catch { return null; }
  });
  const [systemDark, setSystemDark] = useState(() => !!media()?.matches);

  useEffect(() => {
    const m = media();
    if (!m) return undefined;
    const onChange = (e) => setSystemDark(e.matches);
    m.addEventListener('change', onChange);
    return () => m.removeEventListener('change', onChange);
  }, []);

  const theme = chosen === 'light' || chosen === 'dark' ? chosen : systemDark ? 'dark' : 'light';
  useEffect(() => {
    if (chosen) document.documentElement.setAttribute('data-theme', chosen);
    else document.documentElement.removeAttribute('data-theme');
  }, [chosen]);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setChosen(next);
    try { localStorage.setItem(KEY, next); } catch { /* private mode: the choice lasts for this page */ }
  };
  return [theme, toggle];
}
