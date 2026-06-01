import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import { router } from "expo-router";
import Colors from "@/constants/colors";
import { notifyConsentAccepted } from "@/lib/consent-gate";

export const CONSENT_KEY = "consent_v1_accepted";

const sections = [
  {
    icon: "server-outline" as const,
    title: "Your Data Stays on Your Device",
    body: "All blood test results, sessions, and health history are stored in a private database linked only to your account. Your data is never sold, shared with advertisers, or transferred to third parties for any purpose.",
  },
  {
    icon: "sparkles-outline" as const,
    title: "How AI Features Work",
    body: "When you scan a lab report, the image is sent to Google Gemini to extract biomarker values. When you request AI explanations or action plans, biomarker names and values are sent to Gemini. You can use the app without AI features.",
  },
  {
    icon: "shield-checkmark-outline" as const,
    title: "No Data Sales or Third-Party Sharing",
    body: "VitalTrack does not sell, rent, or share your health data with any third party. The only external service that receives any data is Google Gemini, and only when you actively use an AI feature.",
  },
  {
    icon: "trash-outline" as const,
    title: "You Control Your Data",
    body: "You can delete all your data and account at any time from Privacy & Data in the app settings. Deletion is immediate and permanent — all sessions, results, and personal information are erased from our servers.",
  },
];

export default function ConsentScreen() {
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === "web" ? 67 : 0;
  const [agreeing, setAgreeing] = useState(false);

  const handleAgree = async () => {
    if (agreeing) return;
    setAgreeing(true);
    try {
      await SecureStore.setItemAsync(CONSENT_KEY, "true");
    } catch {}
    notifyConsentAccepted();
  };

  const openPrivacyPolicy = () => {
    router.push("/policy");
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + webTopInset }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 140 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.logoRow}>
          <View style={styles.logoCircle}>
            <Ionicons name="pulse" size={32} color={Colors.primary} />
          </View>
        </View>

        <Text style={styles.heading}>Before You Begin</Text>
        <Text style={styles.subheading}>
          VitalTrack stores sensitive health data. Please review how we handle your information.
        </Text>

        {sections.map((s, i) => (
          <View key={i} style={styles.card}>
            <View style={styles.cardIconWrap}>
              <Ionicons name={s.icon} size={22} color={Colors.primary} />
            </View>
            <View style={styles.cardBody}>
              <Text style={styles.cardTitle}>{s.title}</Text>
              <Text style={styles.cardText}>{s.body}</Text>
            </View>
          </View>
        ))}

        <Pressable onPress={openPrivacyPolicy} style={styles.policyLink}>
          <Ionicons name="document-text-outline" size={14} color={Colors.primary} />
          <Text style={styles.policyLinkText}>Read full Privacy Policy</Text>
        </Pressable>
      </ScrollView>

      <View
        style={[
          styles.footer,
          { paddingBottom: insets.bottom + (Platform.OS === "web" ? 34 : 16) },
        ]}
      >
        <Text style={styles.footerNote}>
          By continuing you confirm you are 18 or older and agree to these terms.
        </Text>
        <Pressable
          style={({ pressed }) => [
            styles.agreeButton,
            pressed && { opacity: 0.85 },
            agreeing && { opacity: 0.6 },
          ]}
          onPress={handleAgree}
          disabled={agreeing}
        >
          <Ionicons name="checkmark-circle" size={20} color={Colors.textInverse} />
          <Text style={styles.agreeButtonText}>I Agree &amp; Continue</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  logoRow: {
    alignItems: "center",
    marginBottom: 20,
    marginTop: 12,
  },
  logoCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  heading: {
    fontSize: 26,
    fontFamily: "Inter_700Bold",
    color: Colors.text,
    textAlign: "center",
    marginBottom: 8,
  },
  subheading: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: Colors.textSecondary,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 24,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "flex-start",
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  cardIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
    flexShrink: 0,
  },
  cardBody: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    color: Colors.text,
    marginBottom: 6,
  },
  cardText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: Colors.textSecondary,
    lineHeight: 19,
  },
  policyLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 8,
    paddingVertical: 10,
  },
  policyLinkText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    color: Colors.primary,
    textDecorationLine: "underline",
  },
  footer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: Colors.background,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  footerNote: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: Colors.textTertiary,
    textAlign: "center",
    marginBottom: 12,
    lineHeight: 17,
  },
  agreeButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: 16,
  },
  agreeButtonText: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
    color: Colors.textInverse,
  },
});
