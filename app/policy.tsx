import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";

type PolicySection = {
  title: string;
  content: (string | { list: string[] })[];
};

const POLICY_SECTIONS: PolicySection[] = [
  {
    title: "1. Data We Collect",
    content: [
      "We collect only the information you provide directly:",
      {
        list: [
          "Account information: your email address and a hashed password (or your Apple ID if you sign in with Apple).",
          "Health data: blood test results, biomarker values, session dates, lab names, and notes that you enter or scan.",
          "Usage data: we do not collect analytics, crash reports, or behavioral tracking data.",
        ],
      },
    ],
  },
  {
    title: "2. How Your Data Is Stored",
    content: [
      "All data is stored in a private, server-side database. Each account's data is isolated and inaccessible to other users. We do not store data on third-party analytics platforms.",
    ],
  },
  {
    title: "3. AI Features & Google Gemini",
    content: [
      "VitalTrack uses Google Gemini to power optional AI features:",
      {
        list: [
          "Lab report scanning: when you scan a document, the image is sent to Gemini to extract biomarker values.",
          "Biomarker explanations & action plans: biomarker names and values are sent to Gemini to generate personalised explanations.",
        ],
      },
      "These requests are made only when you actively use an AI feature. No data is stored by Google beyond what their standard API terms of service allow. You can use the core app (manual entry, trend charts, history) without enabling any AI feature.",
      "Google's privacy policy is available at policies.google.com/privacy",
    ],
  },
  {
    title: "4. Data Sharing",
    content: [
      "We do not sell, rent, or share your health data with advertisers, data brokers, insurance companies, employers, or any other third party. The only external service that receives any of your data is Google Gemini, and only as described in Section 3 above.",
    ],
  },
  {
    title: "5. Data Retention & Deletion",
    content: [
      "Your data is retained for as long as your account exists. You can permanently delete all your data and your account at any time from Privacy & Data in the app. Deletion is immediate and irreversible — all sessions, results, and account records are erased from our servers.",
    ],
  },
  {
    title: "6. Security",
    content: [
      "Passwords are hashed using bcrypt. All data is transmitted over HTTPS. We apply standard security practices to protect your data.",
    ],
  },
  {
    title: "7. Children's Privacy",
    content: [
      "VitalTrack is intended for users aged 18 and older. We do not knowingly collect data from children under 13.",
    ],
  },
  {
    title: "8. Changes to This Policy",
    content: [
      "If we make material changes to this policy, we will update the effective date above and, where appropriate, notify you within the app.",
    ],
  },
  {
    title: "9. Contact",
    content: [
      "Questions about this policy? Contact us through the app or the Replit project page.",
    ],
  },
];

export default function PolicyScreen() {
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === "web" ? 67 : 0;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + (Platform.OS === "web" ? 34 : 32) },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title}>Privacy Policy</Text>
      <Text style={styles.updated}>Last updated: June 2025</Text>

      <Text style={styles.intro}>
        VitalTrack is a personal blood work tracking app. We take your privacy seriously. This policy explains what data we collect, how we use it, and your rights.
      </Text>

      {POLICY_SECTIONS.map((section, si) => (
        <View key={si} style={styles.section}>
          <Text style={styles.sectionTitle}>{section.title}</Text>
          {section.content.map((item, ii) => {
            if (typeof item === "string") {
              return (
                <Text key={ii} style={styles.paragraph}>{item}</Text>
              );
            }
            return (
              <View key={ii} style={styles.list}>
                {item.list.map((bullet, bi) => (
                  <View key={bi} style={styles.bulletRow}>
                    <Text style={styles.bullet}>{"\u2022"}</Text>
                    <Text style={styles.bulletText}>{bullet}</Text>
                  </View>
                ))}
              </View>
            );
          })}
        </View>
      ))}

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          VitalTrack — Personal health tracking. This app is not a medical device and does not provide medical advice.
        </Text>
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
  title: {
    fontSize: 24,
    fontFamily: "Inter_700Bold",
    color: Colors.primary,
    marginBottom: 4,
  },
  updated: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: Colors.textTertiary,
    marginBottom: 20,
  },
  intro: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: Colors.textSecondary,
    lineHeight: 22,
    marginBottom: 20,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
    color: Colors.primary,
    marginBottom: 8,
  },
  paragraph: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: Colors.textSecondary,
    lineHeight: 21,
    marginBottom: 8,
  },
  list: {
    marginBottom: 8,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 6,
  },
  bullet: {
    fontSize: 14,
    color: Colors.primary,
    marginRight: 8,
    marginTop: 2,
  },
  bulletText: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  footer: {
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
  },
  footerText: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: Colors.textTertiary,
    textAlign: "center",
    lineHeight: 18,
  },
});
