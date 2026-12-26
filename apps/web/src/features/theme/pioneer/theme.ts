export type ThemeMode = 'studio' | 'pioneer';

export type PioneerMode = 'FULL' | 'ECO';

export interface PioneerTint {
  id: string;
  label: string;
  primary: string;
  mid: string;
  glow: string;
  rgb: string;
}

/** 15 teintes inspirées du thème PioneerVFD (MIT). */
export const PIONEER_TINTS: PioneerTint[] = [
  { id: 'cyan', label: 'Cyan', primary: '#05c7dc', mid: '#06b2c5', glow: '#00ffff', rgb: '5, 199, 220' },
  { id: 'teal', label: 'Teal', primary: '#12c9a6', mid: '#0da98c', glow: '#5fffe0', rgb: '18, 201, 166' },
  { id: 'lime', label: 'Lime', primary: '#9ee86a', mid: '#79c94a', glow: '#d2ff9e', rgb: '158, 232, 106' },
  { id: 'amber', label: 'Amber', primary: '#ffb33c', mid: '#e09420', glow: '#ffd98a', rgb: '255, 179, 60' },
  { id: 'orange', label: 'Orange', primary: '#ff8a3d', mid: '#e06a1d', glow: '#ffb787', rgb: '255, 138, 61' },
  { id: 'red', label: 'Red', primary: '#ff5060', mid: '#d83344', glow: '#ff9aa4', rgb: '255, 80, 96' },
  { id: 'pink', label: 'Pink', primary: '#ff6fb5', mid: '#dd4a93', glow: '#ffabd4', rgb: '255, 111, 181' },
  { id: 'magenta', label: 'Magenta', primary: '#e45bff', mid: '#be37dc', glow: '#f4aaff', rgb: '228, 91, 255' },
  { id: 'violet', label: 'Violet', primary: '#9d7bff', mid: '#7b58e0', glow: '#c9b7ff', rgb: '157, 123, 255' },
  { id: 'blue', label: 'Blue', primary: '#5aa7ff', mid: '#3983df', glow: '#a8ceff', rgb: '90, 167, 255' },
  { id: 'green', label: 'Green', primary: '#7ee787', mid: '#55bf60', glow: '#c2f7c8', rgb: '126, 231, 135' },
  { id: 'yellow', label: 'Yellow', primary: '#ffe066', mid: '#ddb92f', glow: '#fff2af', rgb: '255, 224, 102' },
  { id: 'indigo', label: 'Indigo', primary: '#7c8cff', mid: '#5a6ade', glow: '#b8c2ff', rgb: '124, 140, 255' },
  { id: 'black-on-white', label: 'Black on white', primary: '#101418', mid: '#1d2732', glow: '#000000', rgb: '16, 20, 24' },
  { id: 'white-on-black', label: 'White on black', primary: '#f1f5f9', mid: '#bdc9d4', glow: '#ffffff', rgb: '241, 245, 249' },
];

export const DEFAULT_TINT: PioneerTint['id'] = 'cyan';

export const PIONEER_CLIP_IDS = [
  'still_bgp01.lkd',
  'still_bgp02.lkd',
  'still_bgp03.lkd',
  'still_bgp04.lkd',
  'alt_bgv1.lkd',
] as const;

export type PioneerClipId = (typeof PIONEER_CLIP_IDS)[number];

export interface PioneerSettings {
  tint: string;
  mode: PioneerMode;
  pulse: boolean;
  animations: boolean;
  dim: boolean;
  clip: string;
}

export const DEFAULT_PIONEER_SETTINGS: PioneerSettings = {
  tint: DEFAULT_TINT,
  mode: 'FULL',
  pulse: false,
  animations: true,
  dim: false,
  clip: PIONEER_CLIP_IDS[0],
};

export const PREF_THEME = 'ui.theme';
export const PREF_PIONEER = 'theme.pioneer';

export function getTint(id: string | undefined | null): PioneerTint {
  return PIONEER_TINTS.find((tint) => tint.id === id) ?? PIONEER_TINTS[0];
}

export function readThemeMode(preferences: Record<string, unknown>): ThemeMode {
  return preferences[PREF_THEME] === 'pioneer' ? 'pioneer' : 'studio';
}

const THEME_CACHE_KEY = '7mi.theme';

export function recallThemeMode(): ThemeMode {
  try {
    return window.localStorage.getItem(THEME_CACHE_KEY) === 'pioneer' ? 'pioneer' : 'studio';
  } catch {
    return 'studio';
  }
}

export function rememberThemeMode(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_CACHE_KEY, mode);
  } catch {
    // Stockage indisponible : le thème s'applique après le chargement du compte.
  }
}

export function readPioneerSettings(preferences: Record<string, unknown>): PioneerSettings {
  const raw = preferences[PREF_PIONEER];
  const source = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
  const tint = typeof source.tint === 'string' && PIONEER_TINTS.some((item) => item.id === source.tint)
    ? source.tint
    : DEFAULT_PIONEER_SETTINGS.tint;
  const mode: PioneerMode = source.mode === 'ECO' ? 'ECO' : 'FULL';
  const clip = typeof source.clip === 'string' && source.clip.length > 0
    ? source.clip
    : DEFAULT_PIONEER_SETTINGS.clip;
  return {
    tint,
    mode,
    pulse: typeof source.pulse === 'boolean' ? source.pulse : DEFAULT_PIONEER_SETTINGS.pulse,
    animations:
      typeof source.animations === 'boolean'
        ? source.animations
        : DEFAULT_PIONEER_SETTINGS.animations,
    dim: typeof source.dim === 'boolean' ? source.dim : DEFAULT_PIONEER_SETTINGS.dim,
    clip,
  };
}

export function nextClip(current: string, direction: 1 | -1): string {
  const index = Math.max(0, PIONEER_CLIP_IDS.indexOf(current as PioneerClipId));
  const length = PIONEER_CLIP_IDS.length;
  return PIONEER_CLIP_IDS[(index + direction + length) % length];
}

/** Applique le thème et les variables CSS sur <html> sans re-render React. */
export function applyPioneerTheme(mode: ThemeMode, settings: PioneerSettings) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const tint = getTint(settings.tint);
  root.dataset.theme = mode === 'pioneer' ? 'pioneer' : 'studio';
  root.dataset.pvcTint = tint.id;
  root.dataset.pvcMode = settings.mode;
  root.dataset.pvcDim = settings.dim ? 'on' : 'off';
  root.dataset.pvcPulse = settings.pulse ? 'on' : 'off';
  root.style.setProperty('--pvc-tint', tint.primary);
  root.style.setProperty('--pvc-tint-mid', tint.mid);
  root.style.setProperty('--pvc-tint-glow', tint.glow);
  root.style.setProperty('--pvc-tint-rgb', tint.rgb);
}
