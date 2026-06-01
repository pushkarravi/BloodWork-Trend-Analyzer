import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const TOKEN_KEY = "vitaltrack_auth_token";
let _token: string | null = null;

export function setToken(token: string | null): void {
  _token = token;
  if (Platform.OS === "web") {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {}
  } else {
    if (token) {
      SecureStore.setItemAsync(TOKEN_KEY, token).catch(() => {});
    } else {
      SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
    }
  }
}

export function getToken(): string | null {
  return _token;
}

export async function loadToken(): Promise<string | null> {
  try {
    let token: string | null = null;
    if (Platform.OS === "web") {
      token = typeof localStorage !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null;
    } else {
      token = await SecureStore.getItemAsync(TOKEN_KEY);
    }
    _token = token;
    return token;
  } catch {
    return null;
  }
}
