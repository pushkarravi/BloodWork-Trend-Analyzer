import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";

let AppleAuthentication: any = null;
if (Platform.OS === "ios") {
  try {
    AppleAuthentication = require("expo-apple-authentication");
  } catch {}
}

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { loginWithApple } = useAuth();
  const [appleLoading, setAppleLoading] = useState(false);

  const handleAppleSignIn = async () => {
    if (!AppleAuthentication) return;
    try {
      setAppleLoading(true);
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (__DEV__) {
        console.log(
          "[AppleSignIn] credential received, identityToken length:",
          credential?.identityToken?.length ?? 0,
        );
      }
      if (!credential.identityToken) throw new Error("No identity token");
      const fullName = credential.fullName
        ? [credential.fullName.givenName, credential.fullName.familyName]
            .filter(Boolean)
            .join(" ")
        : null;
      await loginWithApple(credential.identityToken, credential.email ?? null, fullName);
      if (__DEV__) console.log("[AppleSignIn] login complete, user authenticated");
    } catch (err: any) {
      if (__DEV__) {
        console.log("[AppleSignIn] failed:", err?.code ?? "(no code)", err?.message ?? String(err));
      }
      if (err?.code !== "ERR_REQUEST_CANCELED") {
        // Defer the alert: iOS silently drops alerts presented while the
        // Apple sheet is still dismissing, which hides real errors.
        const message = err?.message || "Please try again.";
        setTimeout(() => Alert.alert("Sign In Failed", message), 700);
      }
    } finally {
      setAppleLoading(false);
    }
  };

  const showAppleButton = Platform.OS === "ios" && !!AppleAuthentication;

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom + 32 }]}>
      <View style={styles.hero}>
        <View style={styles.logoCircle}>
          <Ionicons name="heart" size={40} color={Colors.textInverse} />
        </View>
        <Text style={styles.appName}>VitalTrack</Text>
        <Text style={styles.tagline}>Your personal blood work tracker</Text>
        <Text style={styles.subtitle}>
          Track biomarkers, spot trends, and understand your health over time.
        </Text>
      </View>

      <View style={styles.actions}>
        {showAppleButton && (
          <Pressable
            style={[styles.appleBtn, appleLoading && { opacity: 0.7 }]}
            onPress={handleAppleSignIn}
            disabled={appleLoading}
          >
            {appleLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="logo-apple" size={20} color="#fff" style={{ marginRight: 8 }} />
                <Text style={styles.appleBtnText}>Sign in with Apple</Text>
              </>
            )}
          </Pressable>
        )}

        <Pressable
          style={[styles.emailBtn, showAppleButton && { marginTop: 12 }]}
          onPress={() => router.push("/auth/login")}
        >
          <Ionicons name="mail-outline" size={18} color={Colors.primary} style={{ marginRight: 8 }} />
          <Text style={styles.emailBtnText}>Continue with Email</Text>
        </Pressable>

        <Pressable style={styles.registerLink} onPress={() => router.push("/auth/register")}>
          <Text style={styles.registerLinkText}>
            New here?{" "}
            <Text style={styles.registerLinkBold}>Create an account</Text>
          </Text>
        </Pressable>
      </View>

      <Text style={styles.legal}>
        By continuing, you agree to our Terms of Service and Privacy Policy.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    paddingHorizontal: 28,
    justifyContent: "space-between",
  },
  hero: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  logoCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 8,
  },
  appName: {
    fontSize: 36,
    fontFamily: "Inter_700Bold",
    color: Colors.text,
    marginBottom: 8,
  },
  tagline: {
    fontSize: 16,
    fontFamily: "Inter_500Medium",
    color: Colors.textSecondary,
    marginBottom: 16,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: Colors.textTertiary,
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 280,
  },
  actions: {
    width: "100%",
  },
  appleBtn: {
    backgroundColor: "#000",
    borderRadius: 14,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  appleBtnText: {
    color: "#fff",
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
  },
  emailBtn: {
    backgroundColor: Colors.secondary,
    borderRadius: 14,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: Colors.secondaryDark,
  },
  emailBtnText: {
    color: Colors.primary,
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
  },
  registerLink: {
    alignItems: "center",
    marginTop: 20,
  },
  registerLinkText: {
    fontSize: 15,
    color: Colors.textSecondary,
    fontFamily: "Inter_400Regular",
  },
  registerLinkBold: {
    color: Colors.primary,
    fontFamily: "Inter_600SemiBold",
  },
  legal: {
    fontSize: 11,
    color: Colors.textTertiary,
    textAlign: "center",
    fontFamily: "Inter_400Regular",
    marginTop: 16,
  },
});
