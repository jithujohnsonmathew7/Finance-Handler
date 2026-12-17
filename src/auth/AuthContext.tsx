import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { getSnapshot, platformAdmins, signIn, signOut, subscribe } from './googleAuth';

export { platformAdmins, signIn, signOut };

const AuthContext = createContext(getSnapshot());

export function AuthProvider({ children }: { children: ReactNode }) {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return <AuthContext.Provider value={snapshot}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
