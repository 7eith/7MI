import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export interface Session {
  server: string;
  token: string;
}

const SESSION_KEY = 'session';

// L'aperçu web n'a pas de coffre sécurisé : la session y disparaît au rechargement.
const secure = Platform.OS === 'web' ? null : SecureStore;

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await secure?.getItemAsync(SESSION_KEY);
    const value = raw ? (JSON.parse(raw) as Partial<Session>) : null;
    return value?.server && value.token ? { server: value.server, token: value.token } : null;
  } catch {
    // Coffre illisible (appareil restauré, clé perdue) : il faut se reconnecter.
    return null;
  }
}

export async function saveSession(session: Session | null): Promise<void> {
  if (session) await secure?.setItemAsync(SESSION_KEY, JSON.stringify(session));
  else await secure?.deleteItemAsync(SESSION_KEY);
}

/** Réglages et file d'attente : rien de secret. */
export async function readLocal<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(`7mi.${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: unknown): void {
  const name = `7mi.${key}`;
  const task =
    value === null ? AsyncStorage.removeItem(name) : AsyncStorage.setItem(name, JSON.stringify(value));
  task.catch(() => undefined);
}
