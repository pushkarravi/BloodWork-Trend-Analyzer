import { fetch } from "expo/fetch";
import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { getToken, setToken } from "./auth-token";

let _onUnauthorized: (() => void) | null = null;

export function registerUnauthorizedHandler(fn: () => void): void {
  _onUnauthorized = fn;
}

/**
 * Gets the base URL for the Express API server (e.g., "https://your-domain.replit.dev:5000")
 * EXPO_PUBLIC_DOMAIN is injected by the `npm run expo:dev` script automatically.
 * If it is missing, we surface a clear error rather than silently pointing at
 * an unreachable address (localhost is the device itself on a physical phone).
 */
export function getApiUrl(): string {
  const host = process.env.EXPO_PUBLIC_DOMAIN;
  if (!host) {
    const debugInfo = __DEV__
      ? `\n\nDebug: EXPO_PUBLIC_DOMAIN=${process.env.EXPO_PUBLIC_DOMAIN || "(not set)"}`
      : "";
    throw new Error(
      __DEV__
        ? `Cannot connect to the server.\n\nMake sure you started the app with 'npm run expo:dev' (not 'npx expo start' directly) — that script sets the server URL automatically.${debugInfo}`
        : "Server URL not configured. Please reinstall or contact support.",
    );
  }
  return new URL(`https://${host}`).href;
}

function getAuthHeaders(hasBody = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (hasBody) headers["Content-Type"] = "application/json";
  const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    if (res.status === 401) {
      setToken(null);
      _onUnauthorized?.();
    }
    const text = (await res.text()) || res.statusText;
    throw new Error(`${res.status}: ${text}`);
  }
}

export async function apiRequest(
  method: string,
  route: string,
  data?: unknown,
): Promise<Response> {
  const url = new URL(route, getApiUrl());
  const res = await fetch(url.toString(), {
    method,
    headers: getAuthHeaders(!!data),
    body: data ? JSON.stringify(data) : undefined,
  });
  await throwIfResNotOk(res);
  return res;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    const url = new URL(queryKey.join("/") as string, getApiUrl());
    const res = await fetch(url.toString(), {
      headers: getAuthHeaders(),
    });

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    return await res.json();
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
