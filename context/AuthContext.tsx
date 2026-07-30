import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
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
  logout: () => void;
  deleteAccount: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | null>(null);

const defaultAuth: AuthContextType = {
  user: null,
  isLoading: true,
  isAuthenticated: false,
  logout: () => {},
  deleteAccount: async () => {},
};

export function useAuth(): AuthContextType {
  return useContext(AuthContext) ?? defaultAuth;
}

const DEVICE_ID_KEY = "vitaltrack_device_id";

async function getOrCreateDeviceId(): Promise<string> {
  try {
    if (Platform.OS === "web") {
      let id = typeof localStorage !== "undefined" ? localStorage.getItem(DEVICE_ID_KEY) : null;
      if (!id) {
        id = Crypto.randomUUID();
        if (typeof localStorage !== "undefined") localStorage.setItem(DEVICE_ID_KEY, id);
      }
      return id;
    }
    let id = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (!id) {
      id = Crypto.randomUUID();
      await SecureStore.setItemAsync(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return Crypto.randomUUID();
  }
}

async function authFetch(route: string, method: string, body?: object): Promise<Response> {
  try {
    const url = new URL(route, getApiUrl());
    const token = getToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    
    // Add 10-second timeout to prevent infinite hangs
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    
    try {
      const response = await fetch(url.toString(), {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      return response;
    } catch (error) {
      clearTimeout(timeoutId);
      throw error;
    }
  } catch (error) {
    console.error(`[Auth] ${method} ${route} failed:`, error instanceof Error ? error.message : error);
    throw error;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        // 1. Try existing token
        const token = await loadToken();
        if (token) {
          const res = await authFetch("/api/auth/me", "GET");
          if (res.ok) {
            const data = await res.json();
            setUser(data.user);
            setIsLoading(false);
            return;
          }
          // Token invalid — clear it and fall through to auto-register
          setToken(null);
        }

        // 2. Auto-register a device account — no login UI needed
        const deviceId = await getOrCreateDeviceId();
        const email = `device-${deviceId}@vitaltrack.local`;
        const password = deviceId;

        // Try login first (device account may already exist)
        const loginRes = await authFetch("/api/auth/login", "POST", { email, password });
        if (loginRes.ok) {
          const data = await loginRes.json();
          setToken(data.token);
          setUser(data.user);
          setIsLoading(false);
          return;
        }

        // Not yet registered — create it
        const regRes = await authFetch("/api/auth/register", "POST", { email, password });
        if (regRes.ok) {
          const data = await regRes.json();
          setToken(data.token);
          setUser(data.user);
        }
      } catch (error) {
        // Network failure on startup — continue as unauthenticated, app will retry
        console.error("[Auth] Initialization failed:", error instanceof Error ? error.message : error);
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const logout = useCallback(() => {
    // No-op: this app has no login UI, so "logout" is meaningless.
    // Kept so settings screen doesn't crash if the button is somehow shown.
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
        logout,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
