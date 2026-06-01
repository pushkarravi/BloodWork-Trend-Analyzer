import { QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import * as SecureStore from "expo-secure-store";
import React, { useEffect, useRef, useState } from "react";
import { AppState, AppStateStatus, Platform } from "react-native";
import { checkAndRunAutoBackup, registerBackgroundBackup, getAutoBackupSettings } from "@/lib/auto-backup";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { queryClient } from "@/lib/query-client";
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import Colors from "@/constants/colors";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { CONSENT_KEY } from "./consent";
import { registerConsentCallback } from "@/lib/consent-gate";

let KeyboardProvider: React.ComponentType<{ children: React.ReactNode }> | null = null;
if (Platform.OS !== "web") {
  try {
    KeyboardProvider = require("react-native-keyboard-controller").KeyboardProvider;
  } catch {}
}

SplashScreen.preventAutoHideAsync();

function ConsentOnlyStack() {
  return (
    <Stack screenOptions={{ headerShown: false, gestureEnabled: false }}>
      <Stack.Screen name="consent" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="policy" options={{ title: "Privacy Policy", headerShown: true, headerStyle: { backgroundColor: Colors.background }, headerTintColor: Colors.text, headerShadowVisible: false }} />
    </Stack>
  );
}

function AuthGatedNav() {
  const { isAuthenticated, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    const inAuthGroup = segments[0] === "auth";
    if (!isAuthenticated && !inAuthGroup) {
      router.replace("/auth/welcome");
    } else if (isAuthenticated && inAuthGroup) {
      router.replace("/");
    }
  }, [isAuthenticated, isLoading, segments]);

  if (isLoading) return null;
  if (!isAuthenticated && segments[0] !== "auth") return null;

  return (
    <Stack screenOptions={{ headerBackTitle: "Back" }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="auth" options={{ headerShown: false }} />
      <Stack.Screen name="consent" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen
        name="policy"
        options={{
          title: "Privacy Policy",
          headerStyle: { backgroundColor: Colors.background },
          headerTintColor: Colors.text,
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen
        name="privacy"
        options={{
          title: "Privacy & Data",
          headerStyle: { backgroundColor: Colors.background },
          headerTintColor: Colors.text,
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen
        name="settings"
        options={{
          title: "Settings",
          headerStyle: { backgroundColor: Colors.background },
          headerTintColor: Colors.text,
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen
        name="biomarker/[name]"
        options={{
          title: "Biomarker Detail",
          headerStyle: { backgroundColor: Colors.background },
          headerTintColor: Colors.text,
        }}
      />
      <Stack.Screen
        name="session/[id]"
        options={{
          title: "Test Results",
          headerStyle: { backgroundColor: Colors.background },
          headerTintColor: Colors.text,
        }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const [consentLoading, setConsentLoading] = useState(true);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const appState = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    getAutoBackupSettings().then((settings) => {
      if (settings.enabled) {
        registerBackgroundBackup();
      }
    });
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (appState.current.match(/inactive|background/) && nextState === "active") {
        checkAndRunAutoBackup();
      }
      appState.current = nextState;
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    registerConsentCallback(() => setConsentAccepted(true));
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const val = await SecureStore.getItemAsync(CONSENT_KEY);
        setConsentAccepted(val === "true");
      } catch {
        setConsentAccepted(false);
      } finally {
        setConsentLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;
  if (consentLoading) return null;

  const mainContent = consentAccepted ? (
    <AuthProvider>
      <AuthGatedNav />
    </AuthProvider>
  ) : (
    <ConsentOnlyStack />
  );

  const withKeyboard = KeyboardProvider ? (
    <KeyboardProvider>{mainContent}</KeyboardProvider>
  ) : (
    mainContent
  );

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          {withKeyboard}
        </GestureHandlerRootView>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
