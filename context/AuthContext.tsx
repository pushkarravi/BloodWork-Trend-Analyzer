import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { Platform } from "react-native";
import { fetch } from "expo/fetch";
import { getApiUrl, queryClient, registerUnauthorizedHandler } from "@/lib/query-client";
import { getToken, setToken, loadToken } from "@/lib/auth-token";

type AuthUser = {
  id: string;
  email: string | null;
};

type AuthContextType = {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  loginWithApple: (identityToken: string, email: string | null, fullName: string | null) => Promise<void>;
  logout: () => void;
  deleteAccount: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | null>(null);

const defaultAuth: AuthContextType = {
  user: null,
  isLoading: true,
  isAuthenticated: false,
  login: async () => {},
  register: async () => {},
  loginWithApple: async () => {},
  logout: () => {},
  deleteAccount: async () => {},
};

export function useAuth(): AuthContextType {
  return useContext(AuthContext) ?? defaultAuth;
}

async function authFetch(route: string, method: string, body?: object): Promise<Response> {
  const url = new URL(route, getApiUrl());
  const token = getToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return fetch(url.toString(), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const token = await loadToken();
      if (token) {
        try {
          const res = await authFetch("/api/auth/me", "GET");
          if (res.ok) {
            const data = await res.json();
            setUser(data.user);
          } else {
            setToken(null);
          }
        } catch {
          setToken(null);
        }
      }
      setIsLoading(false);
    })();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await authFetch("/api/auth/login", "POST", { email, password });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as any).error || "Login failed");
    }
    const data = await res.json();
    setToken(data.token);
    setUser(data.user);
    queryClient.clear();
  }, []);

  const register = useCallback(async (email: string, password: string) => {
    const res = await authFetch("/api/auth/register", "POST", { email, password });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as any).error || "Registration failed");
    }
    const data = await res.json();
    setToken(data.token);
    setUser(data.user);
    queryClient.clear();
  }, []);

  const loginWithApple = useCallback(async (
    identityToken: string,
    email: string | null,
    fullName: string | null,
  ) => {
    const res = await authFetch("/api/auth/apple", "POST", { identityToken, email, fullName });
    if (__DEV__) console.log("[AppleSignIn] server response status:", res.status);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as any).error || "Apple sign in failed");
    }
    const data = await res.json();
    setToken(data.token);
    setUser(data.user);
    queryClient.clear();
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    queryClient.clear();
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(logout);
  }, [logout]);

  const deleteAccount = useCallback(async () => {
    const res = await authFetch("/api/auth/account", "DELETE");
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as any).error || "Account deletion failed");
    }
    setToken(null);
    setUser(null);
    queryClient.clear();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        login,
        register,
        loginWithApple,
        logout,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
