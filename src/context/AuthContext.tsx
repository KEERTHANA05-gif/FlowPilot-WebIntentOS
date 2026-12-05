import React, { createContext, useCallback, useContext, useState } from 'react';
import { api, setApiAuthToken } from '../services/api.ts';
import { SafeUser, UserRole } from '../types/index.ts';

interface AuthContextValue {
  user: SafeUser | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<SafeUser>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    department?: string;
  }) => Promise<SafeUser>;
  demoLogin: (role: UserRole) => Promise<SafeUser>;
  refreshUser: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Auth token is held strictly in React memory (never localStorage/sessionStorage)
  const [user, setUser] = useState<SafeUser | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const applySession = useCallback((nextToken: string, nextUser: SafeUser) => {
    setApiAuthToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email, password);
      applySession(res.token, res.user);
      return res.user;
    },
    [applySession]
  );

  const register = useCallback(
    async (payload: { name: string; email: string; password: string; department?: string }) => {
      const res = await api.register(payload);
      applySession(res.token, res.user);
      return res.user;
    },
    [applySession]
  );

  const demoLogin = useCallback(
    async (role: UserRole) => {
      const res = await api.demoLogin(role);
      applySession(res.token, res.user);
      return res.user;
    },
    [applySession]
  );

  const refreshUser = useCallback(async () => {
    if (!token) return;
    const res = await api.getMe();
    setUser(res.user);
  }, [token]);

  const logout = useCallback(() => {
    setApiAuthToken(null);
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(user && token),
        login,
        register,
        demoLogin,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
