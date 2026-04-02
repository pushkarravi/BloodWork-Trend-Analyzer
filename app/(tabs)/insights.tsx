import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  ActivityIndicator,
  Pressable,
  Platform,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { StatusBadge, getStatusColor } from "@/components/StatusBadge";

type InsightItem = {
  id: number;
  biomarkerName: string;
  riskScore: number;
  rank: number;
  confidenceScore: number;
  value: number | null;
  unit: string | null;
  status: string | null;
  biomarkerCategory: string | null;
  systemCategory: string | null;
  referenceMin: number | null;
  referenceMax: number | null;
};

function confidenceLevel(score: number): { label: string; color: string } {
  if (score >= 0.7) return { label: "High Confidence", color: Colors.statusGreen };
  if (score >= 0.4) return { label: "Medium Confidence", color: "#FFA726" };
  return { label: "Low Confidence", color: Colors.textTertiary };
}

type SystemScore = {
  id: number;
  category: string;
  score: number;
  biomarkerCount: number;
};

type InsightsResponse = {
  insights: InsightItem[];
  systemScores: SystemScore[];
};

function systemScoreColor(score: number): string {
  if (score >= 1.5) return Colors.statusRed;
  if (score >= 0.5) return "#FFA726";
  return Colors.statusGreen;
}

function systemScoreLabel(score: number): string {
  if (score >= 1.5) return "Needs Attention";
  if (score >= 0.5) return "Borderline";
  return "Optimal";
}

function systemScoreBarWidth(score: number): number {
  return Math.min((score / 3) * 100, 100);
}

const SYSTEM_ICONS: { [key: string]: string } = {
  Cardiometabolic: "heart",
  Glycemic: "water",
  Inflammatory: "flame",
};

const TREND_ICON: Record<string, { name: "trending-up" | "trending-down" | "remove"; color: string }> = {
  improving: { name: "trending-up", color: Colors.statusGreen },
  worsening: { name: "trending-down", color: Colors.statusRed },
  stable: { name: "remove", color: Colors.textTertiary },
};

function RiskBar({ score }: { score: number }) {
  const pct = Math.min((score / 2) * 100, 100);
  const color = score >= 1 ? Colors.statusRed : score >= 0.4 ? "#FFA726" : Colors.statusGreen;
  return (
    <View style={styles.riskBarTrack}>
      <View style={[styles.riskBarFill, { width: `${pct}%` as any, backgroundColor: color }]} />
    </View>
  );
}

export default function InsightsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const { data, isLoading, isError, refetch } = useQuery<InsightsResponse>({
    queryKey: ["/api/insights"],
  });

  const { data: trendData } = useQuery<any[]>({
    queryKey: ["/api/trends"],
  });
  const trendMap = React.useMemo(() => {
    const m: Record<string, any> = {};
    for (const r of trendData ?? []) m[r.biomarkerName] = r;
    return m;
  }, [trendData]);

  const topInWeb = Platform.OS === "web" ? insets.top + 67 : insets.top + 16;

  if (isLoading) {
    return (
      <View style={[styles.center, { paddingTop: topInWeb }]}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View style={[styles.center, { paddingTop: topInWeb }]}>
        <Ionicons name="alert-circle-outline" size={48} color={Colors.statusRed} />
        <Text style={styles.errorText}>Failed to load insights</Text>
        <Pressable onPress={() => refetch()} style={styles.retryBtn}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const { insights, systemScores } = data;
  const top3 = insights.slice(0, 3);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: topInWeb,
        paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 100,
      }}
    >
      <View style={styles.headerRow}>
        <Text style={styles.pageTitle}>Insights</Text>
        <Text style={styles.pageSubtitle}>Priority biomarkers from your latest results</Text>
      </View>

      {systemScores.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>System Health</Text>
          {systemScores.map((s) => (
            <View key={s.id} style={styles.systemCard}>
              <View style={styles.systemCardHeader}>
                <Ionicons
                  name={(SYSTEM_ICONS[s.category] ?? "analytics") as any}
                  size={20}
                  color={systemScoreColor(s.score)}
                />
                <Text style={styles.systemCategory}>{s.category}</Text>
                <Text style={[styles.systemLabel, { color: systemScoreColor(s.score) }]}>
                  {systemScoreLabel(s.score)}
                </Text>
              </View>
              <View style={styles.systemBarTrack}>
                <View
                  style={[
                    styles.systemBarFill,
                    {
                      width: `${systemScoreBarWidth(s.score)}%` as any,
                      backgroundColor: systemScoreColor(s.score),
                    },
                  ]}
                />
              </View>
              <Text style={styles.systemCount}>{s.biomarkerCount} biomarkers tracked</Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Priority Biomarkers</Text>
        {top3.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="checkmark-circle-outline" size={40} color={Colors.statusGreen} />
            <Text style={styles.emptyTitle}>All clear</Text>
            <Text style={styles.emptyBody}>No high-priority biomarkers detected. Add blood work to generate insights.</Text>
          </View>
        ) : (
          top3.map((item) => {
            const trend = trendMap?.[item.biomarkerName];
            const trendIcon = TREND_ICON[trend?.trendClassification ?? "stable"];
            return (
              <Pressable
                key={item.id}
                style={styles.insightCard}
                onPress={() =>
                  router.push(`/biomarker/${encodeURIComponent(item.biomarkerName)}`)
                }
              >
                <View style={styles.insightTopRow}>
                  <View style={styles.rankBadge}>
                    <Text style={styles.rankText}>#{item.rank}</Text>
                  </View>
                  <View style={styles.insightMeta}>
                    <Text style={styles.insightName}>{item.biomarkerName}</Text>
                    {item.systemCategory && (
                      <Text style={styles.insightCategory}>{item.systemCategory}</Text>
                    )}
                  </View>
                  <View style={styles.insightRight}>
                    {item.status && <StatusBadge status={item.status} size="small" />}
                    <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} style={{ marginTop: 4 }} />
                  </View>
                </View>

                <View style={styles.insightValueRow}>
                  {item.value != null && (
                    <Text style={[styles.insightValue, { color: getStatusColor(item.status ?? "normal") }]}>
                      {item.value % 1 === 0 ? item.value : item.value.toFixed(1)}{" "}
                      <Text style={styles.insightUnit}>{item.unit}</Text>
                    </Text>
                  )}
                  {trend && (
                    <View style={styles.trendPill}>
                      <Ionicons name={trendIcon.name} size={13} color={trendIcon.color} />
                      <Text style={[styles.trendPillText, { color: trendIcon.color }]}>
                        {trend.trendClassification}
                      </Text>
                    </View>
                  )}
                </View>

                <RiskBar score={item.riskScore} />
                <View style={styles.riskFooter}>
                  <Text style={styles.riskLabel}>Risk score: {item.riskScore.toFixed(3)}</Text>
                  {item.confidenceScore != null && (() => {
                    const conf = confidenceLevel(item.confidenceScore);
                    return (
                      <View style={[styles.confidencePill, { backgroundColor: conf.color + "18" }]}>
                        <Text style={[styles.confidenceText, { color: conf.color }]}>{conf.label}</Text>
                      </View>
                    );
                  })()}
                </View>
              </Pressable>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: Colors.background },
  errorText: { fontSize: 15, color: Colors.textSecondary, marginTop: 12 },
  retryBtn: { marginTop: 16, paddingHorizontal: 24, paddingVertical: 12, backgroundColor: Colors.primary, borderRadius: 12 },
  retryText: { color: Colors.textInverse, fontWeight: "600" as const },
  headerRow: { paddingHorizontal: 20, paddingBottom: 4 },
  pageTitle: { fontSize: 28, fontWeight: "700" as const, color: Colors.text },
  pageSubtitle: { fontSize: 14, color: Colors.textSecondary, marginTop: 4 },
  section: { paddingHorizontal: 20, marginTop: 24 },
  sectionTitle: { fontSize: 18, fontWeight: "700" as const, color: Colors.text, marginBottom: 12 },
  systemCard: {
    backgroundColor: Colors.card, borderRadius: 14, padding: 16, marginBottom: 10,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  systemCardHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  systemCategory: { flex: 1, fontSize: 15, fontWeight: "600" as const, color: Colors.text },
  systemLabel: { fontSize: 13, fontWeight: "600" as const },
  systemBarTrack: { height: 6, backgroundColor: Colors.cardBorder, borderRadius: 3, overflow: "hidden" },
  systemBarFill: { height: "100%", borderRadius: 3 },
  systemCount: { fontSize: 12, color: Colors.textTertiary, marginTop: 6 },
  insightCard: {
    backgroundColor: Colors.card, borderRadius: 16, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  insightTopRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 10 },
  rankBadge: {
    width: 28, height: 28, borderRadius: 8, backgroundColor: Colors.primary + "15",
    alignItems: "center", justifyContent: "center",
  },
  rankText: { fontSize: 13, fontWeight: "700" as const, color: Colors.primary },
  insightMeta: { flex: 1 },
  insightName: { fontSize: 15, fontWeight: "600" as const, color: Colors.text },
  insightCategory: { fontSize: 12, color: Colors.textTertiary, marginTop: 2 },
  insightRight: { alignItems: "flex-end", gap: 2 },
  insightValueRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  insightValue: { fontSize: 20, fontWeight: "700" as const },
  insightUnit: { fontSize: 13, color: Colors.textSecondary, fontWeight: "400" as const },
  trendPill: {
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10,
    backgroundColor: Colors.cardBorder,
  },
  trendPillText: { fontSize: 12, fontWeight: "600" as const },
  riskBarTrack: { height: 4, backgroundColor: Colors.cardBorder, borderRadius: 2, overflow: "hidden", marginBottom: 4 },
  riskBarFill: { height: "100%", borderRadius: 2 },
  riskFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  riskLabel: { fontSize: 11, color: Colors.textTertiary },
  confidencePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  confidenceText: { fontSize: 11, fontWeight: "600" as const },
  emptyCard: {
    backgroundColor: Colors.card, borderRadius: 16, padding: 28, alignItems: "center",
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  emptyTitle: { fontSize: 17, fontWeight: "700" as const, color: Colors.text, marginTop: 12 },
  emptyBody: { fontSize: 14, color: Colors.textSecondary, textAlign: "center", marginTop: 6, lineHeight: 20 },
});
