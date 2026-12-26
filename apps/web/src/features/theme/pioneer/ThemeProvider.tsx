import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

import { usePreferences } from '../../../lib/preferences';
import { driveEngine } from './engine/settings';
import { isEngineStarted } from './engine/spicetify';
import {
  PREF_PIONEER,
  PREF_THEME,
  applyPioneerTheme,
  readPioneerSettings,
  readThemeMode,
  recallThemeMode,
  rememberThemeMode,
} from './theme';
import type { PioneerSettings, ThemeMode } from './theme';

interface ThemeContextValue {
  mode: ThemeMode;
  /** Vrai quand l'interface PioneerVFD complète est affichée, et pas la variante mobile. */
  fullPioneer: boolean;
  settings: PioneerSettings;
  setMode: (mode: ThemeMode) => void;
  updateSettings: (patch: Partial<PioneerSettings>) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

// La façade d'origine est dessinée pour un ordinateur. En dessous de la taille
// minimale de l'app de bureau, on garde l'interface mobile aux couleurs Pioneer.
const FULL_PIONEER_QUERY = '(min-width: 760px) and (min-height: 520px)';

function subscribeToSize(onChange: () => void): () => void {
  const media = window.matchMedia(FULL_PIONEER_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

// Une fois le moteur lancé il ne s'arrête plus : la fenêtre peut rétrécir sans changer d'interface.
function fitsFullPioneer(): boolean {
  return isEngineStarted() || window.matchMedia(FULL_PIONEER_QUERY).matches;
}

let pendingReload: number | null = null;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { preferences, isLoading, isSaving, setPreference } = usePreferences();
  // Tant que le compte n'a pas répondu, on garde le dernier thème de cet appareil
  // pour ne pas afficher Studio une seconde avant Pioneer.
  const mode = useMemo(
    () => (isLoading ? recallThemeMode() : readThemeMode(preferences)),
    [isLoading, preferences],
  );
  const fullPioneer = useSyncExternalStore(subscribeToSize, fitsFullPioneer) && mode === 'pioneer';
  const settings = useMemo(() => readPioneerSettings(preferences), [preferences]);

  useEffect(() => {
    applyPioneerTheme(mode, settings);
  }, [mode, settings]);

  useEffect(() => {
    if (!isLoading) rememberThemeMode(mode);
  }, [isLoading, mode]);

  // Le moteur PioneerVFD et sa feuille de style ne se démontent pas : quitter le
  // thème recharge la page, une fois la préférence enregistrée.
  useEffect(() => {
    if (mode === 'studio' && !isSaving && isEngineStarted()) window.location.reload();
  }, [mode, isSaving]);

  // Même raison à la déconnexion. Le délai absorbe le double montage de StrictMode.
  useEffect(() => {
    if (pendingReload !== null) window.clearTimeout(pendingReload);
    pendingReload = null;
    return () => {
      if (!isEngineStarted()) return;
      pendingReload = window.setTimeout(() => window.location.reload(), 50);
    };
  }, []);

  const setMode = useCallback(
    (next: ThemeMode) => {
      setPreference(PREF_THEME, next);
    },
    [setPreference],
  );

  const updateSettings = useCallback(
    (patch: Partial<PioneerSettings>) => {
      driveEngine(patch);
      setPreference(PREF_PIONEER, { ...settings, ...patch });
    },
    [setPreference, settings],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, fullPioneer, settings, setMode, updateSettings }),
    [mode, fullPioneer, settings, setMode, updateSettings],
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
