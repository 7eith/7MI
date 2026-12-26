/**
 * Stockage hors ligne : cache des réponses API, titres téléchargés et file de
 * mutations à rejouer. Tout est IndexedDB, isolé par utilisateur et purgé à la
 * déconnexion (changement de compte).
 */
import type { PublicConfig, Track, User } from './api';

const DB_NAME = '7mi-offline';
const DB_VERSION = 1;
const STORE_API = 'api';
const STORE_DOWNLOADS = 'downloads';
const STORE_BLOBS = 'blobs';
const STORE_MUTATIONS = 'mutations';

export const OFFLINE_EVENT = '7mi:offline-status';
export const QUEUE_EVENT = '7mi:offline-queue';

const SESSION_CONFIG_KEY = '7mi.offline.config';
const SESSION_USER_KEY = '7mi.offline.user';

let dbPromise: Promise<IDBDatabase | null> | null = null;
let dbInstance: IDBDatabase | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_API)) db.createObjectStore(STORE_API);
        if (!db.objectStoreNames.contains(STORE_DOWNLOADS)) db.createObjectStore(STORE_DOWNLOADS);
        if (!db.objectStoreNames.contains(STORE_BLOBS)) db.createObjectStore(STORE_BLOBS);
        if (!db.objectStoreNames.contains(STORE_MUTATIONS)) {
          db.createObjectStore(STORE_MUTATIONS, { autoIncrement: true });
        }
      };
      request.onsuccess = () => {
        dbInstance = request.result;
        resolve(dbInstance);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbGet<T>(store: string, key: IDBValidKey): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = db.transaction(store, 'readonly').objectStore(store).get(key);
      request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(store: string, key: IDBValidKey | null, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite');
      const objectStore = tx.objectStore(store);
      if (key === null) {
        objectStore.put(value);
      } else {
        objectStore.put(value, key);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbDelete(store: string, key: IDBValidKey): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbEntries<T>(store: string): Promise<Array<{ key: IDBValidKey; value: T }>> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readonly');
      const request = tx.objectStore(store).openCursor();
      const entries: Array<{ key: IDBValidKey; value: T }> = [];
      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) {
          entries.push({ key: cursor.key, value: cursor.value as T });
          cursor.continue();
        } else {
          resolve(entries);
        }
      };
      request.onerror = () => resolve(entries);
    } catch {
      resolve([]);
    }
  });
}

// ── Session / config en cache (démarrage hors ligne) ────────────────────────

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Stockage indisponible : le mode hors ligne se limite à la session.
  }
}

export function saveCachedConfig(config: PublicConfig): void {
  writeJson(SESSION_CONFIG_KEY, config);
}

export function loadCachedConfig(): PublicConfig | null {
  return readJson<PublicConfig>(SESSION_CONFIG_KEY);
}

export function saveCachedUser(user: User): void {
  writeJson(SESSION_USER_KEY, user);
}

export function loadCachedUser(): User | null {
  return readJson<User>(SESSION_USER_KEY);
}

export function clearCachedSession(): void {
  writeJson(SESSION_CONFIG_KEY, null);
  writeJson(SESSION_USER_KEY, null);
}

// ── Cache des réponses API ──────────────────────────────────────────────────

function userKey(userId: string, key: string): string {
  return `${userId}:${key}`;
}

export async function cacheGet(userId: string, path: string): Promise<unknown | null> {
  const row = await idbGet<{ data: unknown }>(STORE_API, userKey(userId, path));
  return row ? row.data : null;
}

export async function cacheSet(userId: string, path: string, data: unknown): Promise<void> {
  if (data === undefined) return;
  await idbPut(STORE_API, userKey(userId, path), { data, saved_at: Date.now() });
}

// ── Téléchargements ─────────────────────────────────────────────────────────

export interface DownloadedTrack {
  track: Track;
  size: number;
  downloaded_at: number;
}

const objectUrls = new Map<string, string>();

export async function listDownloads(userId: string): Promise<DownloadedTrack[]> {
  const entries = await idbEntries<DownloadedTrack>(STORE_DOWNLOADS);
  return entries
    .filter(({ key }) => String(key).startsWith(`${userId}:`))
    .map(({ value }) => value)
    .sort((left, right) => right.downloaded_at - left.downloaded_at);
}

export async function getDownloadMeta(
  userId: string,
  trackId: string,
): Promise<DownloadedTrack | null> {
  return idbGet<DownloadedTrack>(STORE_DOWNLOADS, userKey(userId, trackId));
}

export async function saveDownload(
  userId: string,
  track: Track,
  blob: Blob,
): Promise<DownloadedTrack> {
  const key = userKey(userId, track.id);
  const meta: DownloadedTrack = {
    track,
    size: blob.size,
    downloaded_at: Math.floor(Date.now() / 1000),
  };
  await idbPut(STORE_DOWNLOADS, key, meta);
  await idbPut(STORE_BLOBS, key, blob);
  const existing = objectUrls.get(key);
  if (existing) {
    URL.revokeObjectURL(existing);
    objectUrls.delete(key);
  }
  return meta;
}

export async function deleteDownload(userId: string, trackId: string): Promise<void> {
  const key = userKey(userId, trackId);
  await idbDelete(STORE_DOWNLOADS, key);
  await idbDelete(STORE_BLOBS, key);
  const url = objectUrls.get(key);
  if (url) {
    URL.revokeObjectURL(url);
    objectUrls.delete(key);
  }
}

/** URL blob locale d'une piste téléchargée, ou null si absente. */
export async function getDownloadedObjectUrl(
  userId: string,
  trackId: string,
): Promise<string | null> {
  const key = userKey(userId, trackId);
  const cached = objectUrls.get(key);
  if (cached) return cached;
  const blob = await idbGet<Blob>(STORE_BLOBS, key);
  if (!(blob instanceof Blob)) return null;
  const url = URL.createObjectURL(blob);
  objectUrls.set(key, url);
  return url;
}

export function revokeDownloadedObjectUrls(): void {
  for (const url of objectUrls.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignorer
    }
  }
  objectUrls.clear();
}

// ── File de mutations hors ligne ────────────────────────────────────────────

export interface QueuedMutation {
  id?: number;
  user_id: string;
  path: string;
  method: string;
  body: unknown;
  created_at: number;
}

export async function enqueueOfflineMutation(
  userId: string,
  path: string,
  method: string,
  body: unknown,
): Promise<void> {
  const mutation: QueuedMutation = {
    user_id: userId,
    path,
    method,
    body,
    created_at: Math.floor(Date.now() / 1000),
  };
  await idbPut(STORE_MUTATIONS, null, mutation);
  window.dispatchEvent(new CustomEvent(QUEUE_EVENT));
}

export async function listOfflineMutations(userId: string): Promise<QueuedMutation[]> {
  const entries = await idbEntries<QueuedMutation>(STORE_MUTATIONS);
  return entries
    .filter(({ value }) => value.user_id === userId)
    .sort((left, right) => Number(left.key) - Number(right.key))
    .map(({ key, value }) => ({ ...value, id: Number(key) }));
}

export async function deleteOfflineMutation(id: number): Promise<void> {
  await idbDelete(STORE_MUTATIONS, id);
  window.dispatchEvent(new CustomEvent(QUEUE_EVENT));
}

export async function countOfflineMutations(userId: string): Promise<number> {
  return (await listOfflineMutations(userId)).length;
}

// ── Connectivité (événement applicatif) ─────────────────────────────────────

export function reportConnectivity(offline: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OFFLINE_EVENT, { detail: { offline } }));
}

/** Purge complète des données locales (déconnexion / changement de compte). */
export async function purgeOfflineStorage(): Promise<void> {
  revokeDownloadedObjectUrls();
  clearCachedSession();
  try {
    dbInstance?.close();
  } catch {
    // ignorer
  }
  dbInstance = null;
  dbPromise = null;
  try {
    if (typeof indexedDB !== 'undefined') {
      await new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase(DB_NAME);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        request.onblocked = () => resolve();
      });
    }
  } catch {
    // ignorer
  }
}
