import type { QueryClient } from '@tanstack/react-query';

/**
 * Supprime toutes les données de requêtes propres à l'utilisateur (favoris, playlists,
 * bibliothèque, administration…) tout en conservant la configuration publique et l'état
 * d'authentification. Utilisé à la connexion, à la déconnexion et à l'expiration de session
 * pour garantir qu'aucune donnée d'un compte ne fuite vers un autre.
 */
export function clearUserCache(queryClient: QueryClient): void {
  queryClient.removeQueries({
    predicate: (query) => {
      const root = query.queryKey[0];
      return root !== 'app' && root !== 'auth';
    },
  });
}
