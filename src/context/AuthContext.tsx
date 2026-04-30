import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';
import type { ReactElement } from 'react';
import axios from 'axios';

interface AuthState {
  authenticated: boolean;
  accessToken?: string;
  refreshToken?: string;
  idToken?: string;
  tokenExpiry?: number;
  user?: {
    name: string;
    email?: string;
    preferred_username?: string;
  };
}

interface AuthContextType {
  authState: AuthState;
  loading: boolean;
  login: () => void;
  logout: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }): ReactElement {
  const [authState, setAuthState] = useState<AuthState>({ authenticated: false });
  const [loading, setLoading] = useState(true);

  const checkAuth = useCallback(async () => {
    try {
      const { data } = await axios.get('/auth/status');
      setAuthState(data);
    } catch {
      setAuthState({ authenticated: false });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.data?.type === 'auth-complete' && event.data.claimCode) {
        try {
          await axios.get(`/auth/claim?code=${event.data.claimCode}`);
        } catch {
          // claim failed
        }
        checkAuth();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [checkAuth]);

  const login = useCallback(() => {
    const width = 500;
    const height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;
    window.open(
      '/auth/login',
      'easyaml-login',
      `width=${width},height=${height},left=${left},top=${top}`
    );
  }, []);

  const logout = useCallback(async () => {
    try {
      const { data } = await axios.post('/auth/logout');
      setAuthState({ authenticated: false });
      if (data.logoutUrl) {
        window.location.href = data.logoutUrl;
      }
    } catch {
      setAuthState({ authenticated: false });
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      await axios.post('/auth/refresh');
      await checkAuth();
    } catch {
      setAuthState({ authenticated: false });
    }
  }, [checkAuth]);

  return (
    <AuthContext.Provider value={{ authState, loading, login, logout, refreshAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
