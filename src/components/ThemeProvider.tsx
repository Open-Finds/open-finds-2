import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';
import { Monitor, Moon, Sun } from 'lucide-react';
import { SegmentedControl } from './ui/segmented-control';
import { fixedMode, LOOK_STORAGE_KEY, lookFor, type Look, type LookId } from '../lib/looks';

export const THEME_STORAGE_KEY = 'the-unsaved-theme';

const LookContext = createContext<{ look: Look; setLook: (id: LookId) => void }>({ look: lookFor(null), setLook: () => {} });

const storedLook = () => {
  try { return localStorage.getItem(LOOK_STORAGE_KEY); } catch { return null; }
};

/**
 * Two choices, both remembered on this device: the look (lib/looks), and, for a look that has both, light, dark or the
 * device's setting. Sets `data-look` and `.dark` on <html>, which switch the design tokens (index.css, theme.css).
 * index.html applies both saved choices before the first paint.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [id, setId] = useState(storedLook);
  const look = lookFor(id);
  useEffect(() => { document.documentElement.dataset.look = look.id; }, [look.id]);
  const value = useMemo(() => ({
    look,
    setLook: (next: LookId) => {
      setId(next);
      try { localStorage.setItem(LOOK_STORAGE_KEY, next); } catch { /* storage unavailable: kept until the app closes */ }
    },
  }), [look]);
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem storageKey={THEME_STORAGE_KEY} forcedTheme={fixedMode(look)} disableTransitionOnChange>
      <LookContext.Provider value={value}>{children}</LookContext.Provider>
    </NextThemesProvider>
  );
}

export const useLook = () => useContext(LookContext);

/** Which of the two is showing now, whether chosen, the device's own, or the only one the look has. */
export const useMode = (): 'light' | 'dark' => {
  const { forcedTheme, resolvedTheme } = useTheme();
  return (forcedTheme ?? resolvedTheme) === 'dark' ? 'dark' : 'light';
};

const OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

/** The light or dark setting; takes effect immediately. Nothing for a look that has only one. */
export function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const { look } = useLook();
  if (fixedMode(look)) return null;
  return <div>
    <SegmentedControl ariaLabel="Light or dark" value={theme ?? 'system'} onChange={setTheme} options={OPTIONS} />
    <p className="mt-3 text-small text-muted-foreground">System follows your phone or computer's light or dark setting.</p>
  </div>;
}
