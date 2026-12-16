import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Theme = 'system' | 'light' | 'dark';
interface Prefs { theme: Theme; setTheme(t: Theme): void; hide: boolean; toggleHide(): void }
const Ctx = createContext<Prefs | null>(null);

const read = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => read('hishab.theme', 'system') as Theme);
  const [hide, setHide] = useState(() => read('hishab.hide', '0') === '1');

  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#020617' : '#f8fafc');
    };
    apply();
    try { localStorage.setItem('hishab.theme', theme); } catch { /* ignore */ }
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  const toggleHide = () => setHide((h) => { try { localStorage.setItem('hishab.hide', h ? '0' : '1'); } catch { /* ignore */ } return !h; });

  return <Ctx.Provider value={{ theme, setTheme, hide, toggleHide }}>{children}</Ctx.Provider>;
}

export function usePrefs() {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePrefs outside provider');
  return c;
}
