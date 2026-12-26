import { PIONEER_TINTS } from '../theme';
import type { PioneerSettings } from '../theme';

/** Réglages du moteur (localStorage) recopiés dans les préférences du compte 7MI. */
export const PREF_ENGINE = 'theme.pioneer.engine';

const SYNCED_KEYS = [
  'pvfd-tint-mode',
  'pvfd-dim-mode',
  'pvfd-font-preset',
  'pvfd-lcd-font-preset',
  'pvfd-performance-mode',
  'pvfd-oel-clip',
  'pvfd-oel-display',
  'pvfd-racing-color-mode',
  'pvfd-chrome-mode',
  'pvfd-logo-style',
  'pvfd-ever-scroll',
  'pvfd-eeq-tint',
  'pvfd-led-glow',
  'pvfd-knob-glow',
  'pvfd-att-mode',
  'pvfd-art-pixel',
] as const;

export type EngineSnapshot = Record<string, string>;

const TINT_LABELS: Record<string, string> = {
  'black-on-white': 'B ON W',
  'white-on-black': 'W ON B',
};

function tintLabel(id: string): string {
  return TINT_LABELS[id] ?? id.toUpperCase();
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readEngineSnapshot(): EngineSnapshot {
  const snapshot: EngineSnapshot = {};
  for (const key of SYNCED_KEYS) {
    const value = read(key);
    if (value !== null) snapshot[key] = value;
  }
  return snapshot;
}

/**
 * À appeler avant le démarrage du moteur, qui ne lit localStorage qu'à ce
 * moment. Le compte fait foi ; à défaut, on part des réglages 2DIN existants.
 */
export function seedEngineSettings(stored: unknown, settings: PioneerSettings): void {
  const values: EngineSnapshot = {};
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    for (const key of SYNCED_KEYS) {
      const value = (stored as Record<string, unknown>)[key];
      if (typeof value === 'string') values[key] = value;
    }
  } else {
    values['pvfd-tint-mode'] = tintLabel(settings.tint);
    values['pvfd-performance-mode'] = settings.mode;
    values['pvfd-dim-mode'] = settings.dim ? 'ON' : 'OFF';
  }
  try {
    for (const [key, value] of Object.entries(values)) window.localStorage.setItem(key, value);
  } catch {
    // Stockage indisponible : le moteur garde ses valeurs par défaut.
  }
}

/** Partie des réglages du moteur que le panneau Réglages de 7MI affiche aussi. */
export function settingsFromSnapshot(snapshot: EngineSnapshot): Partial<PioneerSettings> {
  const patch: Partial<PioneerSettings> = {};
  const tint = PIONEER_TINTS.find((item) => tintLabel(item.id) === snapshot['pvfd-tint-mode']);
  if (tint) patch.tint = tint.id;
  if (snapshot['pvfd-performance-mode']) {
    patch.mode = snapshot['pvfd-performance-mode'] === 'ECO' ? 'ECO' : 'FULL';
  }
  if (snapshot['pvfd-dim-mode']) patch.dim = snapshot['pvfd-dim-mode'] === 'ON';
  return patch;
}

/** Répercute un choix du panneau Réglages sur la façade affichée, via ses propres touches. */
export function driveEngine(patch: Partial<PioneerSettings>): void {
  const chassis = document.querySelector<HTMLElement>('.pvfd-chassis');
  if (!chassis) return;
  const current = settingsFromSnapshot(readEngineSnapshot());
  if (patch.tint !== undefined) {
    const index = PIONEER_TINTS.findIndex((item) => item.id === patch.tint);
    chassis.querySelector<HTMLElement>(`[data-pvfd-tint-idx="${index}"]`)?.click();
  }
  if (patch.mode !== undefined && patch.mode !== (current.mode ?? 'FULL')) {
    chassis.querySelector<HTMLElement>('[data-pvfd-menu-action="perf"]')?.click();
  }
  if (patch.dim !== undefined && patch.dim !== (current.dim ?? false)) {
    chassis.querySelector<HTMLElement>('[data-pvfd="dim"]')?.click();
  }
}
