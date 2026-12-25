import { PIONEER_CLIP_IDS } from './theme';
import { decodeLKD } from './lkd';
import type { DecodedClip } from './lkd';

const DB_NAME = '7mi-oel-clips';
const STORE_NAME = 'clips';
const DB_VERSION = 1;
const memory = new Map<string, DecodedClip>();
const pending = new Map<string, Promise<DecodedClip>>();

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readCached(name: string): Promise<ArrayBuffer | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(name);
      request.onsuccess = () => {
        db.close();
        resolve(request.result instanceof ArrayBuffer ? request.result : null);
      };
      request.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeCached(name: string, buffer: ArrayBuffer): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(buffer, name);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

export function clipUrl(name: string): string {
  return `/oel/clips/${encodeURIComponent(name)}`;
}

/** Charge un clip `.lkd` à la demande (mémoire -> IndexedDB -> réseau), avec dédoublonnage. */
export function loadClip(name: string): Promise<DecodedClip> {
  const existing = memory.get(name);
  if (existing) return Promise.resolve(existing);
  const inFlight = pending.get(name);
  if (inFlight) return inFlight;

  const task = (async () => {
    let buffer = await readCached(name);
    if (!buffer) {
      const response = await fetch(clipUrl(name));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      buffer = await response.arrayBuffer();
      void writeCached(name, buffer.slice(0));
    }
    const decoded = await decodeLKD(buffer);
    memory.set(name, decoded);
    pending.delete(name);
    return decoded;
  })().catch((error) => {
    pending.delete(name);
    throw error;
  });
  pending.set(name, task);
  return task;
}

export function nextClipName(name: string): string {
  const index = PIONEER_CLIP_IDS.indexOf(name as (typeof PIONEER_CLIP_IDS)[number]);
  if (index < 0) return PIONEER_CLIP_IDS[0];
  return PIONEER_CLIP_IDS[(index + 1) % PIONEER_CLIP_IDS.length];
}

/** Précharge le clip voisin (sélection active + voisin uniquement). */
export function preloadNeighborClip(name: string): void {
  const neighbor = nextClipName(name);
  if (neighbor === name || memory.has(neighbor)) return;
  void loadClip(neighbor).catch(() => undefined);
}

export function clearClipCache(): void {
  memory.clear();
  pending.clear();
}
