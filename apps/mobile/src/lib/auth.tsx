import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { ApiError, api, setApiSession, setUnauthorizedHandler, signIn } from './api';
import { usePlayer } from './player';
import { loadSession, saveSession } from './storage';
import { useTheme } from './theme';
import type { User } from './types';

type Status = 'loading' | 'signedOut' | 'signedIn' | 'unreachable';

interface Auth {
  status: Status;
  user: User | null;
  signIn: (server: string, username: string, password: string) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
  signOut: () => Promise<void>;
  restore: () => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { clear } = usePlayer();
  const { loadAccount } = useTheme();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);

  const forget = useCallback(async () => {
    setApiSession(null);
    clear();
    queryClient.clear();
    setUser(null);
    setStatus('signedOut');
    await saveSession(null);
  }, [clear, queryClient]);

  const enter = useCallback(
    (account: User) => {
      setUser(account);
      setStatus('signedIn');
      loadAccount().catch(() => undefined);
    },
    [loadAccount],
  );

  const restore = useCallback(async () => {
    setStatus('loading');
    const session = await loadSession();
    if (!session) {
      setStatus('signedOut');
      return;
    }
    setApiSession(session);
    try {
      enter(await api.me());
    } catch (error) {
      // Hors réseau, on garde la session : seul un refus du serveur déconnecte.
      if (error instanceof ApiError && error.status === 401) await forget();
      else setStatus('unreachable');
    }
  }, [enter, forget]);

  useEffect(() => {
    setUnauthorizedHandler(() => void forget());
    void restore();
  }, [forget, restore]);

  const value = useMemo<Auth>(
    () => ({
      status,
      user,
      restore,
      signIn: async (server, username, password) => {
        const result = await signIn(server, username, password);
        setApiSession(result.session);
        await saveSession(result.session);
        enter(result.user);
      },
      changePassword: async (current, next) => {
        await api.changePassword(current, next);
        enter(await api.me());
      },
      signOut: async () => {
        await api.logout().catch(() => undefined);
        await forget();
      },
    }),
    [status, user, restore, enter, forget],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider missing');
  return value;
}
