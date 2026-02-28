import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation } from "@tanstack/react-query";
import { Feather, Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { apiRequest } from "@/lib/query-client";
import { BIOMARKER_CATEGORIES, CATEGORY_ICONS, COMMON_BIOMARKERS } from "@/constants/biomarkers";

interface BiomarkerInfo {
  name: string;
  fullName: string;
  description: string;
  importance: string;
  highMeaning: string;
  lowMeaning: string;
  longTermImpact: string;
  tips: string[];
}

export default function LearnScreen() {
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === "web" ? 67 : 0;

  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedBiomarker, setSelectedBiomarker] = useState<string | null>(null);
  const [biomarkerInfo, setBiomarkerInfo] = useState<BiomarkerInfo | null>(null);

  const infoMutation = useMutation({
    mutationFn: async (biomarkerName: string) => {
      const res = await apiRequest("POST", "/api/biomarker-info", { biomarkerName });
      return res.json();
    },
    onSuccess: (data) => {
      setBiomarkerInfo(data);
    },
  });

  const handleSelectBiomarker = (name: string) => {
    setSelectedBiomarker(name);
    setBiomarkerInfo(null);
    infoMutation.mutate(name);
  };

  const filteredBiomarkers = selectedCategory
    ? COMMON_BIOMARKERS.filter((b) => b.category === selectedCategory)
    : [];

  if (selectedBiomarker) {
    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={{
          paddingTop: insets.top + webTopInset + 16,
          paddingBottom: Platform.OS === "web" ? 34 + 84 : 100,
        }}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View style={styles.header}>
          <Pressable onPress={() => { setSelectedBiomarker(null); setBiomarkerInfo(null); }}>
            <Feather name="arrow-left" size={24} color={Colors.text} />
          </Pressable>
        </View>

        {infoMutation.isPending ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.loadingText}>Loading information...</Text>
          </View>
        ) : biomarkerInfo ? (
          <View style={styles.infoContent}>
            <Text style={styles.infoTitle}>{biomarkerInfo.name}</Text>
            <Text style={styles.infoFullName}>{biomarkerInfo.fullName}</Text>

            <View style={styles.infoSection}>
              <View style={styles.infoIconRow}>
                <Ionicons name="information-circle" size={20} color={Colors.primary} />
                <Text style={styles.infoSectionTitle}>What It Measures</Text>
              </View>
              <Text style={styles.infoText}>{biomarkerInfo.description}</Text>
            </View>

            <View style={styles.infoSection}>
              <View style={styles.infoIconRow}>
                <Ionicons name="heart" size={20} color={Colors.statusRed} />
                <Text style={styles.infoSectionTitle}>Why It Matters</Text>
              </View>
              <Text style={styles.infoText}>{biomarkerInfo.importance}</Text>
            </View>

            <View style={styles.rangeCards}>
              <View style={[styles.rangeCard, { backgroundColor: Colors.criticalBg }]}>
                <Ionicons name="arrow-up" size={18} color={Colors.statusRed} />
                <Text style={[styles.rangeCardTitle, { color: Colors.statusRed }]}>High Values</Text>
                <Text style={styles.rangeCardText}>{biomarkerInfo.highMeaning}</Text>
              </View>
              <View style={[styles.rangeCard, { backgroundColor: "#E3F2FD" }]}>
                <Ionicons name="arrow-down" size={18} color="#1565C0" />
                <Text style={[styles.rangeCardTitle, { color: "#1565C0" }]}>Low Values</Text>
                <Text style={styles.rangeCardText}>{biomarkerInfo.lowMeaning}</Text>
              </View>
            </View>

            <View style={styles.infoSection}>
              <View style={styles.infoIconRow}>
                <Ionicons name="time" size={20} color={Colors.statusYellow} />
                <Text style={styles.infoSectionTitle}>Long-Term Impact</Text>
              </View>
              <Text style={styles.infoText}>{biomarkerInfo.longTermImpact}</Text>
            </View>

            <View style={styles.infoSection}>
              <View style={styles.infoIconRow}>
                <Ionicons name="bulb" size={20} color="#FFA726" />
                <Text style={styles.infoSectionTitle}>Tips</Text>
              </View>
              {biomarkerInfo.tips.map((tip, i) => (
                <View key={i} style={styles.tipRow}>
                  <View style={styles.tipDot} />
                  <Text style={styles.tipText}>{tip}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : (
          <View style={styles.loadingState}>
            <Text style={styles.errorText}>Failed to load information</Text>
          </View>
        )}
      </ScrollView>
    );
  }

  if (selectedCategory) {
    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={{
          paddingTop: insets.top + webTopInset + 16,
          paddingBottom: Platform.OS === "web" ? 34 + 84 : 100,
        }}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View style={styles.header}>
          <Pressable onPress={() => setSelectedCategory(null)}>
            <Feather name="arrow-left" size={24} color={Colors.text} />
          </Pressable>
          <Text style={styles.categoryTitle}>{selectedCategory}</Text>
        </View>

        <Text style={styles.categoryDesc}>
          {filteredBiomarkers.length} biomarkers in this category
        </Text>

        {filteredBiomarkers.map((b) => (
          <Pressable
            key={b.name}
            style={({ pressed }) => [styles.biomarkerRow, pressed && { opacity: 0.7 }]}
            onPress={() => handleSelectBiomarker(b.name)}
          >
            <View style={styles.biomarkerInfo}>
              <Text style={styles.biomarkerName}>{b.name}</Text>
              <Text style={styles.biomarkerUnit}>
                {b.referenceMin != null && b.referenceMax != null
                  ? `${b.referenceMin} - ${b.referenceMax} ${b.unit}`
                  : b.referenceMax != null
                    ? `< ${b.referenceMax} ${b.unit}`
                    : `> ${b.referenceMin} ${b.unit}`}
              </Text>
            </View>
            <Feather name="chevron-right" size={16} color={Colors.textTertiary} />
          </Pressable>
        ))}
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + webTopInset + 16,
        paddingBottom: Platform.OS === "web" ? 34 + 84 : 100,
      }}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={styles.header}>
        <Text style={styles.title}>Learn</Text>
        <Text style={styles.subtitle}>Understand your biomarkers</Text>
      </View>

      <View style={styles.heroCard}>
        <Ionicons name="school" size={32} color={Colors.primary} />
        <Text style={styles.heroTitle}>Health Knowledge Base</Text>
        <Text style={styles.heroText}>
          Tap any category to explore biomarkers and learn what they mean for your long-term health.
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Categories</Text>

      {BIOMARKER_CATEGORIES.map((cat) => {
        const count = COMMON_BIOMARKERS.filter((b) => b.category === cat).length;
        const iconName = CATEGORY_ICONS[cat] || "more-horizontal";

        return (
          <Pressable
            key={cat}
            style={({ pressed }) => [styles.categoryRow, pressed && { opacity: 0.7 }]}
            onPress={() => setSelectedCategory(cat)}
          >
            <View style={styles.categoryIcon}>
              <Feather name={iconName as any} size={20} color={Colors.primary} />
            </View>
            <View style={styles.categoryInfo}>
              <Text style={styles.categoryName}>{cat}</Text>
              <Text style={styles.categoryCount}>{count} biomarkers</Text>
            </View>
            <Feather name="chevron-right" size={16} color={Colors.textTertiary} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: 20, marginBottom: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontSize: 28, fontWeight: "700" as const, color: Colors.text },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginTop: 2 },
  heroCard: {
    backgroundColor: Colors.secondary, borderRadius: 20, padding: 24,
    marginHorizontal: 20, marginBottom: 24, alignItems: "center",
  },
  heroTitle: { fontSize: 18, fontWeight: "700" as const, color: Colors.primaryDark, marginTop: 12, marginBottom: 8 },
  heroText: { fontSize: 14, color: Colors.textSecondary, textAlign: "center", lineHeight: 20 },
  sectionTitle: { fontSize: 18, fontWeight: "700" as const, color: Colors.text, paddingHorizontal: 20, marginBottom: 12 },
  categoryRow: {
    flexDirection: "row", alignItems: "center", backgroundColor: Colors.card,
    borderRadius: 14, padding: 14, marginHorizontal: 20, marginBottom: 8,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  categoryIcon: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: Colors.secondary,
    alignItems: "center", justifyContent: "center", marginRight: 12,
  },
  categoryInfo: { flex: 1 },
  categoryName: { fontSize: 15, fontWeight: "600" as const, color: Colors.text },
  categoryCount: { fontSize: 12, color: Colors.textTertiary, marginTop: 2 },
  categoryTitle: { fontSize: 22, fontWeight: "700" as const, color: Colors.text },
  categoryDesc: { fontSize: 14, color: Colors.textSecondary, paddingHorizontal: 20, marginBottom: 16 },
  biomarkerRow: {
    flexDirection: "row", alignItems: "center", backgroundColor: Colors.card,
    borderRadius: 14, padding: 14, marginHorizontal: 20, marginBottom: 8,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  biomarkerInfo: { flex: 1 },
  biomarkerName: { fontSize: 15, fontWeight: "600" as const, color: Colors.text },
  biomarkerUnit: { fontSize: 12, color: Colors.textTertiary, marginTop: 2 },
  loadingState: { alignItems: "center", paddingTop: 60, gap: 12 },
  loadingText: { fontSize: 14, color: Colors.textSecondary },
  errorText: { fontSize: 14, color: Colors.statusRed },
  infoContent: { paddingHorizontal: 20 },
  infoTitle: { fontSize: 26, fontWeight: "700" as const, color: Colors.text },
  infoFullName: { fontSize: 14, color: Colors.textSecondary, marginTop: 4, marginBottom: 24 },
  infoSection: {
    backgroundColor: Colors.card, borderRadius: 16, padding: 16,
    marginBottom: 12, borderWidth: 1, borderColor: Colors.cardBorder,
  },
  infoIconRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  infoSectionTitle: { fontSize: 16, fontWeight: "600" as const, color: Colors.text },
  infoText: { fontSize: 14, color: Colors.textSecondary, lineHeight: 22 },
  rangeCards: { gap: 10, marginBottom: 12 },
  rangeCard: {
    borderRadius: 16, padding: 16,
  },
  rangeCardTitle: { fontSize: 14, fontWeight: "600" as const, marginTop: 8, marginBottom: 6 },
  rangeCardText: { fontSize: 13, color: Colors.textSecondary, lineHeight: 20 },
  tipRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 8 },
  tipDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.primary, marginTop: 6 },
  tipText: { fontSize: 14, color: Colors.textSecondary, lineHeight: 20, flex: 1 },
});
