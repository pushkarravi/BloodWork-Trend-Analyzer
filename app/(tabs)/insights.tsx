import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  ActivityIndicator,
  Pressable,
  Platform,
  Modal,
  TextInput,
  TouchableWithoutFeedback,
  KeyboardAvoidingView,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { StatusBadge, getStatusColor } from "@/components/StatusBadge";
import { apiRequest } from "@/lib/query-client";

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

type Goal = {
  id: number;
  biomarkerName: string;
  targetValue: number;
  direction: string;
};

function RiskBar({ score }: { score: number }) {
  const pct = Math.min((score / 2) * 100, 100);
  const color = score >= 1 ? Colors.statusRed : score >= 0.4 ? "#FFA726" : Colors.statusGreen;
  return (
    <View style={styles.riskBarTrack}>
      <View style={[styles.riskBarFill, { width: `${Math.round(pct)}%` as `${number}%`, backgroundColor: color }]} />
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

  const qc = useQueryClient();
  const { data: goalsList = [] } = useQuery<Goal[]>({ queryKey: ["/api/goals"] });
  const { data: allResults = [] } = useQuery<any[]>({ queryKey: ["/api/results"] });

  const latestByBiomarker = React.useMemo(() => {
    const map: Record<string, any> = {};
    for (const r of allResults) {
      const existing = map[r.biomarkerName];
      if (!existing || new Date(r.testDate) > new Date(existing.testDate)) {
        map[r.biomarkerName] = r;
      }
    }
    return map;
  }, [allResults]);

  const [showGoalModal, setShowGoalModal] = useState(false);
  const [goalBiomarker, setGoalBiomarker] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalDirection, setGoalDirection] = useState<"increase" | "decrease">("increase");

  const createGoalMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/goals", {
        biomarkerName: goalBiomarker.trim(),
        targetValue: parseFloat(goalTarget),
        direction: goalDirection,
      });
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/goals"] });
      setShowGoalModal(false);
      setGoalBiomarker("");
      setGoalTarget("");
      setGoalDirection("increase");
    },
  });

  const deleteGoalMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/goals/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/goals"] }),
  });

  const goalProgress = (goal: Goal): number => {
    const latest = latestByBiomarker[goal.biomarkerName];
    if (!latest) return 0;
    const current = latest.value as number;
    if (goal.direction === "increase") {
      return Math.min((current / goal.targetValue) * 100, 100);
    }
    if (current <= goal.targetValue) return 100;
    return Math.min((goal.targetValue / current) * 100, 100);
  };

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
                      width: `${Math.round(systemScoreBarWidth(s.score))}%` as `${number}%`,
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
      <View style={styles.section}>
        <View style={styles.goalSectionHeader}>
          <Text style={styles.sectionTitle}>Goals</Text>
          <Pressable style={styles.newGoalBtn} onPress={() => setShowGoalModal(true)}>
            <Ionicons name="add" size={16} color={Colors.primary} />
            <Text style={styles.newGoalBtnText}>New Goal</Text>
          </Pressable>
        </View>

        {goalsList.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="flag-outline" size={36} color={Colors.textTertiary} />
            <Text style={styles.emptyTitle}>No goals yet</Text>
            <Text style={styles.emptyBody}>Set a target for a biomarker to track your progress.</Text>
          </View>
        ) : (
          goalsList.map((goal) => {
            const latest = latestByBiomarker[goal.biomarkerName];
            const pct = goalProgress(goal);
            const barColor = pct >= 100 ? Colors.statusGreen : pct >= 60 ? Colors.warning : Colors.primary;
            return (
              <View key={goal.id} style={styles.goalCard}>
                <View style={styles.goalCardHeader}>
                  <View style={styles.goalCardLeft}>
                    <Text style={styles.goalBiomarker}>{goal.biomarkerName}</Text>
                    <View style={styles.goalDirectionPill}>
                      <Ionicons
                        name={goal.direction === "increase" ? "trending-up" : "trending-down"}
                        size={12}
                        color={goal.direction === "increase" ? Colors.statusGreen : Colors.statusRed}
                      />
                      <Text style={[styles.goalDirectionText, { color: goal.direction === "increase" ? Colors.statusGreen : Colors.statusRed }]}>
                        {goal.direction === "increase" ? "Increase" : "Decrease"} to {goal.targetValue}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.goalCardRight}>
                    {latest ? (
                      <Text style={styles.goalCurrentValue}>
                        {latest.value % 1 === 0 ? latest.value : latest.value.toFixed(1)} {latest.unit}
                      </Text>
                    ) : (
                      <Text style={styles.goalNoData}>No data</Text>
                    )}
                    <Pressable onPress={() => deleteGoalMutation.mutate(goal.id)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={16} color={Colors.textTertiary} />
                    </Pressable>
                  </View>
                </View>
                <View style={styles.goalBarTrack}>
                  <View style={[styles.goalBarFill, { width: `${Math.round(pct)}%` as `${number}%`, backgroundColor: barColor }]} />
                </View>
                <Text style={styles.goalPct}>{Math.round(pct)}% to goal</Text>
              </View>
            );
          })
        )}
      </View>

      <Modal visible={showGoalModal} transparent animationType="slide" onRequestClose={() => setShowGoalModal(false)}>
        <TouchableWithoutFeedback onPress={() => setShowGoalModal(false)}>
          <View style={styles.modalOverlay} />
        </TouchableWithoutFeedback>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalSheet}>
          <View style={styles.modalHandle} />
          <Text style={styles.modalTitle}>New Goal</Text>

          <Text style={styles.modalLabel}>Biomarker</Text>
          <TextInput
            style={styles.modalInput}
            value={goalBiomarker}
            onChangeText={setGoalBiomarker}
            placeholder="e.g. HDL Cholesterol"
            placeholderTextColor={Colors.textTertiary}
          />

          <Text style={styles.modalLabel}>Target Value</Text>
          <TextInput
            style={styles.modalInput}
            value={goalTarget}
            onChangeText={setGoalTarget}
            placeholder="e.g. 60"
            placeholderTextColor={Colors.textTertiary}
            keyboardType="decimal-pad"
          />

          <Text style={styles.modalLabel}>Direction</Text>
          <View style={styles.directionToggle}>
            <Pressable
              style={[styles.directionBtn, goalDirection === "increase" && styles.directionBtnActive]}
              onPress={() => setGoalDirection("increase")}
            >
              <Ionicons name="trending-up" size={16} color={goalDirection === "increase" ? Colors.textInverse : Colors.textSecondary} />
              <Text style={[styles.directionBtnText, goalDirection === "increase" && styles.directionBtnTextActive]}>Increase</Text>
            </Pressable>
            <Pressable
              style={[styles.directionBtn, goalDirection === "decrease" && styles.directionBtnActive]}
              onPress={() => setGoalDirection("decrease")}
            >
              <Ionicons name="trending-down" size={16} color={goalDirection === "decrease" ? Colors.textInverse : Colors.textSecondary} />
              <Text style={[styles.directionBtnText, goalDirection === "decrease" && styles.directionBtnTextActive]}>Decrease</Text>
            </Pressable>
          </View>

          <Pressable
            style={[styles.modalSaveBtn, (!goalBiomarker.trim() || !goalTarget.trim() || isNaN(parseFloat(goalTarget))) && { opacity: 0.5 }]}
            onPress={() => createGoalMutation.mutate()}
            disabled={!goalBiomarker.trim() || !goalTarget.trim() || isNaN(parseFloat(goalTarget)) || createGoalMutation.isPending}
          >
            {createGoalMutation.isPending ? (
              <ActivityIndicator color={Colors.textInverse} />
            ) : (
              <Text style={styles.modalSaveBtnText}>Save Goal</Text>
            )}
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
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
  goalSectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  newGoalBtn: {
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10,
    backgroundColor: Colors.secondary,
  },
  newGoalBtnText: { fontSize: 13, fontWeight: "600" as const, color: Colors.primary },
  goalCard: {
    backgroundColor: Colors.card, borderRadius: 14, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  goalCardHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 10 },
  goalCardLeft: { flex: 1 },
  goalBiomarker: { fontSize: 15, fontWeight: "600" as const, color: Colors.text },
  goalDirectionPill: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  goalDirectionText: { fontSize: 12, fontWeight: "600" as const },
  goalCardRight: { alignItems: "flex-end", gap: 6 },
  goalCurrentValue: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  goalNoData: { fontSize: 13, color: Colors.textTertiary },
  goalBarTrack: { height: 6, backgroundColor: Colors.cardBorder, borderRadius: 3, overflow: "hidden" },
  goalBarFill: { height: "100%", borderRadius: 3 },
  goalPct: { fontSize: 11, color: Colors.textTertiary, marginTop: 5 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)" },
  modalSheet: {
    backgroundColor: Colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 24, paddingTop: 12, paddingBottom: 40,
  },
  modalHandle: {
    width: 36, height: 4, borderRadius: 2, backgroundColor: Colors.border,
    alignSelf: "center", marginBottom: 20,
  },
  modalTitle: { fontSize: 20, fontWeight: "700" as const, color: Colors.text, marginBottom: 20 },
  modalLabel: { fontSize: 13, fontWeight: "600" as const, color: Colors.textSecondary, marginBottom: 6, marginTop: 12 },
  modalInput: {
    backgroundColor: Colors.surfaceElevated, borderRadius: 12,
    padding: 13, fontSize: 15, color: Colors.text,
    borderWidth: 1, borderColor: Colors.border,
  },
  directionToggle: { flexDirection: "row", gap: 12, marginTop: 4 },
  directionBtn: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, padding: 12, borderRadius: 12,
    backgroundColor: Colors.surfaceElevated, borderWidth: 1, borderColor: Colors.border,
  },
  directionBtnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  directionBtnText: { fontSize: 14, fontWeight: "600" as const, color: Colors.textSecondary },
  directionBtnTextActive: { color: Colors.textInverse },
  modalSaveBtn: {
    backgroundColor: Colors.primary, borderRadius: 14, padding: 16,
    alignItems: "center", marginTop: 24,
  },
  modalSaveBtnText: { color: Colors.textInverse, fontSize: 16, fontWeight: "600" as const },
});
