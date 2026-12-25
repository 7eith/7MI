import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';

import { usePreferences } from '../../../lib/preferences';
import {
  PREF_PIONEER,
  PREF_THEME,
  applyPioneerTheme,
  readPioneerSettings,
  readThemeMode,
} from './theme';
import type { PioneerSettings, ThemeMode } from './theme';

interface ThemeContextValue {
  mode: ThemeMode;
  settings: PioneerSettings;
  setMode: (mode: ThemeMode) => void;
  updateSettings: (patch: Partial<PioneerSettings>) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { preferences, setPreference } = usePreferences();
  const mode = useMemo(() => readThemeMode(preferences), [preferences]);
  const settings = useMemo(() => readPioneerSettings(preferences), [preferences]);

  useEffect(() => {
    applyPioneerTheme(mode, settings);
  }, [mode, settings]);

  const setMode = useCallback(
    (next: ThemeMode) => {
      setPreference(PREF_THEME, next);
    },
    [setPreference],
  );

  const updateSettings = useCallback(
    (patch: Partial<PioneerSettings>) => {
      setPreference(PREF_PIONEER, { ...settings, ...patch });
    },
    [setPreference, settings],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, settings, setMode, updateSettings }),
    [mode, settings, setMode, updateSettings],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}
