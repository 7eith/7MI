/**
 * Adaptateur natif Tauri / web.
 *
 * En Tauri, le jeton de session Bearer est conservé dans le trousseau de l'OS
 * via les commandes Rust `store_session_token`, `load_session_token` et
 * `clear_session_token`. Dans le navigateur (PWA), l'authentification repose
 * sur le cookie httpOnly `sid` et ce module ne fait rien.
 */
export const isTauri =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

interface TauriInternals {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
}

function tauriInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri) {
    return Promise.reject(new Error('Tauri runtime unavailable'));
  }
  const internals = (window as unknown as { __TAURI_INTERNALS__: TauriInternals })
    .__TAURI_INTERNALS__;
  return internals.invoke<T>(command, args);
}

export async function saveSessionToken(token: string): Promise<void> {
  if (!isTauri) return;
  try {
    await tauriInvoke('store_session_token', { token });
  } catch (error) {
    console.warn('Unable to persist the session token in the OS keychain', error);
  }
}

export async function loadSessionToken(): Promise<string | null> {
  if (!isTauri) return null;
  try {
    const token = await tauriInvoke<string | null>('load_session_token');
    return typeof token === 'string' && token.length > 0 ? token : null;
  } catch (error) {
    console.warn('Unable to read the session token from the OS keychain', error);
    return null;
  }
}

export async function clearSessionToken(): Promise<void> {
  if (!isTauri) return;
  try {
    await tauriInvoke('clear_session_token');
  } catch (error) {
    console.warn('Unable to clear the session token from the OS keychain', error);
  }
}
