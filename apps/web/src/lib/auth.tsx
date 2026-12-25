import { createContext, useContext } from 'react';

import type { User } from './api';

export const AuthContext = createContext<User | null>(null);

export function useAuthUser(): User {
  const user = useContext(AuthContext);
  if (!user) {
    throw new Error('useAuthUser must be used within an authenticated session');
  }
  return user;
}
