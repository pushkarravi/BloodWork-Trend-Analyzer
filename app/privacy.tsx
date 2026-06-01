import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  Alert,
  Platform,
  ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import { router } from "expo-router";
import Colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { CONSENT_KEY } from "./consent";

const sections = [
  {
    icon: "server-outline" as const,
    title: "What Data Is Stored",
    body: "Your blood test results, session dates, lab names, notes, and account email are stored in a secure database linked to your account. All data is scoped exclusively to your account and is never accessible to other users.",
  },
  {
    icon: "sparkles-outline" as const,
    title: "AI & Gemini Usage",
    body: "When you use AI features (lab report scanning, biomarker explanations, action plans), the relevant content — lab images or biomarker names/values — is sent to Google Gemini via API. This is the only external service that receives any of your data. No data is persisted by Google beyond their standard API terms.",
  },
  {
    icon: "shield-checkmark-outline" as const,
    title: "No Third-Party Data Sales",
    body: "VitalTrack does not sell, rent, or share your health data with advertisers, data brokers, or any other third party. Your health data is your own.",
  },
  {
    icon: "trash-outline" as const,
    title: "Data Deletion",
    body: "You can delete all your data at any time using the button below. Deletion is immediate and permanent — all sessions, biomarker results, AI-generated content, and your account record are erased from our servers.",
  },
];

export default function PrivacyScreen() {
  const insets = useSafeAreaInsets();
  const { deleteAccount } = useAuth();
  const [deleting, setDeleting] = useState(false);

  const openPrivacyPolicy = () => {
    router.push("/policy");
  };

  const handleDeleteAll = () => {
    Alert.alert(
      "Delete All My Data",
      "This permanently deletes all your blood test history and cannot be undone. Your account will be removed and you will be signed out.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Everything",
          style: "destructive",
          onPress: async () => {
            try {
              setDeleting(true);
              await SecureStore.deleteItemAsync(CONSENT_KEY).catch(() => {});
              await deleteAccount();
            } catch (err: any) {
              setDeleting(false);
              Alert.alert("Error", err.message || "Failed to delete data. Please try again.");
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + (Platform.OS === "web" ? 34 : 32) },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.intro}>
        VitalTrack is built around your privacy. Here is a plain-language summary of how your data is used.
      </Text>

      {sections.map((s, i) => (
        <View key={i} style={styles.card}>
          <View style={styles.cardIconWrap}>
            <Ionicons name={s.icon} size={20} color={Colors.primary} />
          </View>
          <View style={styles.cardBody}>
            <Text style={styles.cardTitle}>{s.title}</Text>
            <Text style={styles.cardText}>{s.body}</Text>
          </View>
        </View>
      ))}

      <Pressable onPress={openPrivacyPolicy} style={styles.policyLink}>
        <Ionicons name="document-text-outline" size={15} color={Colors.primary} />
        <Text style={styles.policyLinkText}>Full Privacy Policy</Text>
        <Ionicons name="chevron-forward" size={15} color={Colors.primary} />
      </Pressable>

      <View style={styles.dangerSection}>
        <Text style={styles.dangerTitle}>Delete All My Data</Text>
        <Text style={styles.dangerBody}>
          Permanently erases all blood test sessions, results, AI explanations, and your account.
          This action cannot be undone.
        </Text>
        <Pressable
          style={({ pressed }) => [
            styles.deleteButton,
            pressed && { opacity: 0.85 },
            deleting && { opacity: 0.6 },
          ]}
          onPress={handleDeleteAll}
          disabled={deleting}
        >
          {deleting ? (
            <ActivityIndicator size="small" color={Colors.textInverse} />
          ) : (
            <Ionicons name="trash" size={18} color={Colors.textInverse} />
          )}
          <Text style={styles.deleteButtonText}>
            {deleting ? "Deleting…" : "Delete All My Data"}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  intro: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: Colors.textSecondary,
    lineHeight: 22,
    marginBottom: 20,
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
    width: 36,
    height: 36,
    borderRadius: 10,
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
    marginBottom: 5,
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
    gap: 6,
    marginBottom: 32,
    paddingVertical: 4,
  },
  policyLinkText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    color: Colors.primary,
    textDecorationLine: "underline",
    flex: 1,
  },
  dangerSection: {
    backgroundColor: Colors.criticalBg,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.criticalLight,
  },
  dangerTitle: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
    color: Colors.critical,
    marginBottom: 8,
  },
  dangerBody: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: Colors.textSecondary,
    lineHeight: 19,
    marginBottom: 16,
  },
  deleteButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: Colors.critical,
    borderRadius: 12,
    paddingVertical: 14,
  },
  deleteButtonText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: Colors.textInverse,
  },
});
