import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { api } from './api';
import { readLocal, writeLocal } from './storage';

/** Mêmes teintes et mêmes identifiants que le thème Pioneer du site. */
export const TINTS = [
  { id: 'cyan', primary: '#05c7dc', glow: '#00ffff' },
  { id: 'teal', primary: '#12c9a6', glow: '#5fffe0' },
  { id: 'lime', primary: '#9ee86a', glow: '#d2ff9e' },
  { id: 'amber', primary: '#ffb33c', glow: '#ffd98a' },
  { id: 'orange', primary: '#ff8a3d', glow: '#ffb787' },
  { id: 'red', primary: '#ff5060', glow: '#ff9aa4' },
  { id: 'pink', primary: '#ff6fb5', glow: '#ffabd4' },
  { id: 'magenta', primary: '#e45bff', glow: '#f4aaff' },
  { id: 'violet', primary: '#9d7bff', glow: '#c9b7ff' },
  { id: 'blue', primary: '#5aa7ff', glow: '#a8ceff' },
  { id: 'green', primary: '#7ee787', glow: '#c2f7c8' },
  { id: 'yellow', primary: '#ffe066', glow: '#fff2af' },
  { id: 'indigo', primary: '#7c8cff', glow: '#b8c2ff' },
  { id: 'white-on-black', primary: '#f1f5f9', glow: '#ffffff' },
] as const;

export const CLIPS = [
  'still_bgp01.lkd',
  'still_bgp02.lkd',
  'still_bgp03.lkd',
  'still_bgp04.lkd',
  'alt_bgv1.lkd',
] as const;

export type ClipId = (typeof CLIPS)[number];

/** Métal de la façade et verre de l'écran. */
export const chrome = {
  shine: '#d8dadc',
  light: '#b6b8bb',
  mid: '#969899',
  base: '#7a7c80',
  shade: '#5e6064',
  dark: '#3e4044',
  edge: '#2a2c30',
  ink: '#141a26',
};

export const glass = { void: '#02060c', deep: '#06121e', rim: '#1a2c3c' };

export const font = {
  lcd: 'VT323_400Regular',
  text: 'ShareTechMono_400Regular',
  key: 'Silkscreen_400Regular',
};

interface Settings {
  tint: string;
  clip: ClipId;
  animations: boolean;
  haptics: boolean;
}

const DEFAULTS: Settings = { tint: 'cyan', clip: CLIPS[0], animations: true, haptics: true };
const PREFERENCE = 'theme.pioneer';

interface Theme {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  /** Lit les réglages du compte, partagés avec le site. */
  loadAccount: () => Promise<void>;
  tint: string;
  glow: string;
  /** Teinte avec transparence, de 0 à 1. */
  alpha: (opacity: number) => string;
  animate: boolean;
  tap: () => void;
}

const ThemeContext = createContext<Theme | null>(null);

function clean(value: unknown, base: Settings): Settings {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    tint: TINTS.some((item) => item.id === raw.tint) ? (raw.tint as string) : base.tint,
    clip: CLIPS.includes(raw.clip as ClipId) ? (raw.clip as ClipId) : base.clip,
    animations: typeof raw.animations === 'boolean' ? raw.animations : base.animations,
    haptics: typeof raw.haptics === 'boolean' ? raw.haptics : base.haptics,
  };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(DEFAULTS);
  const [reduceMotion, setReduceMotion] = useState(false);
  const latest = useRef(settings);
  // Réglages du site que l'app ne connaît pas : renvoyés tels quels.
  const account = useRef<Record<string, unknown> | null>(null);

  const apply = useCallback((next: Settings) => {
    latest.current = next;
    setSettings(next);
    writeLocal('theme', next);
  }, []);

  useEffect(() => {
    void readLocal('theme').then((value) => {
      if (value && !account.current) apply(clean(value, DEFAULTS));
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => listener.remove();
  }, [apply]);

  const loadAccount = useCallback(async () => {
    const { preferences } = await api.preferences();
    const value = preferences[PREFERENCE];
    account.current = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
    apply(clean({ ...account.current, haptics: latest.current.haptics }, latest.current));
  }, [apply]);

  const update = useCallback(
    (patch: Partial<Settings>) => {
      apply({ ...latest.current, ...patch });
      // Sans lecture préalable du compte, un envoi effacerait les réglages du site.
      if (!account.current) return;
      const { haptics: _, ...shared } = latest.current;
      account.current = { ...account.current, ...shared };
      api.putPreference(PREFERENCE, account.current).catch(() => undefined);
    },
    [apply],
  );

  const value = useMemo<Theme>(() => {
    const tint = TINTS.find((item) => item.id === settings.tint) ?? TINTS[0];
    return {
      settings,
      update,
      loadAccount,
      tint: tint.primary,
      glow: tint.glow,
      alpha: (opacity) =>
        tint.primary +
        Math.round(opacity * 255)
          .toString(16)
          .padStart(2, '0'),
      animate: settings.animations && !reduceMotion,
      tap: () => {
        if (settings.haptics && Platform.OS !== 'web') {
          Haptics.selectionAsync().catch(() => undefined);
        }
      },
    };
  }, [settings, reduceMotion, update, loadAccount]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('ThemeProvider missing');
  return value;
}
