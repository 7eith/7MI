import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { api } from './api';
import { clearUserCache } from './cache';

export const PLAYER_CLEAR_EVENT = '7mi:player-clear';

async function purgeLocalCaches() {
  try {
    window.localStorage.removeItem('7mi.player');
    window.sessionStorage.clear();
  } catch {
    // Stockage indisponible (navigation privée stricte) : ignorer.
  }
  if ('caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    } catch {
      // Cache Storage indisponible : ignorer.
    }
  }
}

/**
 * Déconnexion complète : révoque la session côté Core, vide la file de lecture,
 * purge les requêtes TanStack Query et les caches locaux (changement de compte).
 * Le lecteur audio écoute PLAYER_CLEAR_EVENT pour se vider sans dépendre du contexte.
 */
export function useLogout(): () => Promise<void> {
  const queryClient = useQueryClient();

  return useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Même si le Core est injoignable, on nettoie tout côté client.
    } finally {
      window.dispatchEvent(new CustomEvent(PLAYER_CLEAR_EVENT));
      await purgeLocalCaches();
      clearUserCache(queryClient);
      queryClient.setQueryData(['auth', 'me'], null);
    }
  }, [queryClient]);
}
