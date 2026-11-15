import { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { getDatabase } from '../database/schema';

type AuthState = 'loading' | 'no-user' | 'needs-onboarding' | 'ready';

interface AuthContextValue {
  authState: AuthState;
  setAuthState: (state: AuthState) => void;
  recheckAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<AuthState>('loading');

  const recheckAuth = useCallback(async () => {
    try {
      const db = await getDatabase();
      const user = await db.getFirstAsync<{ id: number; calorie_target: number | null }>(
        'SELECT id, calorie_target FROM user LIMIT 1'
      );

      if (!user) {
        setAuthState('no-user');
      } else if (!user.calorie_target) {
        setAuthState('needs-onboarding');
      } else {
        setAuthState('ready');
      }
    } catch (e) {
      // Retry once. Database init can race on reload
      try {
        const db = await getDatabase();
        const user = await db.getFirstAsync<{ id: number; calorie_target: number | null }>(
          'SELECT id, calorie_target FROM user LIMIT 1'
        );
        if (!user) {
          setAuthState('no-user');
        } else if (!user.calorie_target) {
          setAuthState('needs-onboarding');
        } else {
          setAuthState('ready');
        }
      } catch {
        setAuthState('no-user');
      }
    }
  }, []);

  return (
    <AuthContext.Provider value={{ authState, setAuthState, recheckAuth }}>
      {children}
    </AuthContext.Provider>
  );
}
