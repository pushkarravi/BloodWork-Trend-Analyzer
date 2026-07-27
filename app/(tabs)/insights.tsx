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
import { useAuth } from "@/context/AuthContext";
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
  direction: "increase" | "decrease";
  startValue?: number | null;
  startDate?: string | null;
  deadline?: string | null;
  unit?: string | null;
  notes?: string | null;
  status?: "active" | "completed" | "paused";
  currentValue?: number | null;
  currentUnit?: string | null;
  currentDate?: string | null;
  progressPercent?: number | null;
  remainingDelta?: number | null;
  isComplete?: boolean;
  daysRemaining?: number | null;
};

function formatGoalValue(value?: number | null, unit?: string | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const formatted = value % 1 === 0 ? value.toFixed(0) : value.toFixed(1);
  return `${formatted}${unit ? ` ${unit}` : ""}`;
}

function formatGoalDate(date?: string | null): string | null {
  if (!date) return null;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function goalDeadlineLabel(goal: Goal): string | null {
  if (!goal.deadline) return null;
  const dateText = formatGoalDate(goal.deadline);
  if (goal.daysRemaining == null || !dateText) return dateText;
  if (goal.daysRemaining < 0) return `${dateText} · overdue`;
  if (goal.daysRemaining === 0) return `${dateText} · due today`;
  return `${dateText} · ${goal.daysRemaining} day${goal.daysRemaining === 1 ? "" : "s"} left`;
}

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
  const { isAuthenticated } = useAuth();

  const { data, isLoading, isError, refetch } = useQuery<InsightsResponse>({
    queryKey: ["/api/insights"],
    enabled: isAuthenticated,
  });

  const { data: trendData } = useQuery<any[]>({
    queryKey: ["/api/trends"],
    enabled: isAuthenticated,
  });
  const trendMap = React.useMemo(() => {
    const m: Record<string, any> = {};
    for (const r of trendData ?? []) m[r.biomarkerName] = r;
    return m;
  }, [trendData]);

  const qc = useQueryClient();
  const { data: goalsList = [] } = useQuery<Goal[]>({
    queryKey: ["/api/goals"],
    enabled: isAuthenticated,
  });

  const [showGoalModal, setShowGoalModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [goalBiomarker, setGoalBiomarker] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalDirection, setGoalDirection] = useState<"increase" | "decrease">("increase");
  const [goalDeadline, setGoalDeadline] = useState("");
  const [goalNotes, setGoalNotes] = useState("");

  const resetGoalForm = () => {
    setEditingGoal(null);
    setGoalBiomarker("");
    setGoalTarget("");
    setGoalDirection("increase");
    setGoalDeadline("");
    setGoalNotes("");
  };

  const openNewGoal = () => {
    resetGoalForm();
    setShowGoalModal(true);
  };

  const openEditGoal = (goal: Goal) => {
    setEditingGoal(goal);
    setGoalBiomarker(goal.biomarkerName);
    setGoalTarget(String(goal.targetValue));
    setGoalDirection(goal.direction);
    setGoalDeadline(goal.deadline ? new Date(goal.deadline).toISOString().split("T")[0] : "");
    setGoalNotes(goal.notes ?? "");
    setShowGoalModal(true);
  };

  const closeGoalModal = () => {
    setShowGoalModal(false);
    resetGoalForm();
  };

  const saveGoalMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        biomarkerName: goalBiomarker.trim(),
        targetValue: parseFloat(goalTarget),
        direction: goalDirection,
        deadline: goalDeadline.trim() || null,
        notes: goalNotes.trim() || null,
      };
      const res = await apiRequest(
        editingGoal ? "PATCH" : "POST",
        editingGoal ? `/api/goals/${editingGoal.id}` : "/api/goals",
        payload,
      );
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/goals"] });
      closeGoalModal();
    },
  });

  const updateGoalStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: "active" | "completed" | "paused" }) => {
      const res = await apiRequest("PATCH", `/api/goals/${id}`, { status });
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/goals"] }),
  });

  const deleteGoalMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/goals/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/goals"] }),
  });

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
          <Pressable style={styles.newGoalBtn} onPress={openNewGoal}>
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
            const pct = Math.max(0, Math.min(100, Math.round(goal.progressPercent ?? 0)));
            const barColor = goal.status === "paused" ? Colors.textTertiary : pct >= 100 || goal.isComplete ? Colors.statusGreen : pct >= 60 ? Colors.warning : Colors.primary;
            const deadline = goalDeadlineLabel(goal);
            const status = goal.status ?? (goal.isComplete ? "completed" : "active");
            return (
              <View key={goal.id} style={styles.goalCard}>
                <View style={styles.goalCardHeader}>
                  <View style={styles.goalCardLeft}>
                    <View style={styles.goalTitleRow}>
                      <Text style={styles.goalBiomarker}>{goal.biomarkerName}</Text>
                      <View style={[styles.goalStatusPill, status === "completed" && styles.goalStatusComplete, status === "paused" && styles.goalStatusPaused]}>
                        <Text style={[styles.goalStatusText, status === "completed" && styles.goalStatusTextComplete]}>{status}</Text>
                      </View>
                    </View>
                    <View style={styles.goalDirectionPill}>
                      <Ionicons
                        name={goal.direction === "increase" ? "trending-up" : "trending-down"}
                        size={12}
                        color={goal.direction === "increase" ? Colors.statusGreen : Colors.statusRed}
                      />
                      <Text style={[styles.goalDirectionText, { color: goal.direction === "increase" ? Colors.statusGreen : Colors.statusRed }]}>
                        {goal.direction === "increase" ? "Increase" : "Decrease"} to {formatGoalValue(goal.targetValue, goal.unit ?? goal.currentUnit)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.goalCardRight}>
                    <Text style={goal.currentValue == null ? styles.goalNoData : styles.goalCurrentValue}>
                      {goal.currentValue == null ? "No data" : formatGoalValue(goal.currentValue, goal.currentUnit ?? goal.unit)}
                    </Text>
                    <View style={styles.goalActionRow}>
                      <Pressable onPress={() => openEditGoal(goal)} hitSlop={8}>
                        <Ionicons name="create-outline" size={16} color={Colors.textTertiary} />
                      </Pressable>
                      <Pressable onPress={() => deleteGoalMutation.mutate(goal.id)} hitSlop={8}>
                        <Ionicons name="trash-outline" size={16} color={Colors.textTertiary} />
                      </Pressable>
                    </View>
                  </View>
                </View>
                <View style={styles.goalMetricsRow}>
                  <View style={styles.goalMetricBox}>
                    <Text style={styles.goalMetricLabel}>Baseline</Text>
                    <Text style={styles.goalMetricValue}>{formatGoalValue(goal.startValue, goal.unit ?? goal.currentUnit)}</Text>
                  </View>
                  <View style={styles.goalMetricBox}>
                    <Text style={styles.goalMetricLabel}>Remaining</Text>
                    <Text style={styles.goalMetricValue}>{goal.remainingDelta == null ? "—" : formatGoalValue(goal.remainingDelta, goal.unit ?? goal.currentUnit)}</Text>
                  </View>
                  <View style={styles.goalMetricBox}>
                    <Text style={styles.goalMetricLabel}>Progress</Text>
                    <Text style={styles.goalMetricValue}>{pct}%</Text>
                  </View>
                </View>
                <View style={styles.goalBarTrack}>
                  <View style={[styles.goalBarFill, { width: `${pct}%` as `${number}%`, backgroundColor: barColor }]} />
                </View>
                <View style={styles.goalFooterRow}>
                  <Text style={styles.goalPct}>{goal.isComplete ? "Goal reached" : `${pct}% to goal`}</Text>
                  {deadline && <Text style={[styles.goalDeadline, goal.daysRemaining != null && goal.daysRemaining < 0 && styles.goalDeadlineOverdue]}>{deadline}</Text>}
                </View>
                {goal.notes ? <Text style={styles.goalNotes}>{goal.notes}</Text> : null}
                <View style={styles.goalQuickActions}>
                  <Pressable
                    style={styles.goalQuickBtn}
                    onPress={() => updateGoalStatusMutation.mutate({ id: goal.id, status: status === "paused" ? "active" : "paused" })}
                  >
                    <Text style={styles.goalQuickBtnText}>{status === "paused" ? "Resume" : "Pause"}</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.goalQuickBtn, styles.goalCompleteBtn]}
                    onPress={() => updateGoalStatusMutation.mutate({ id: goal.id, status: status === "completed" ? "active" : "completed" })}
                  >
                    <Text style={[styles.goalQuickBtnText, styles.goalCompleteBtnText]}>{status === "completed" ? "Reopen" : "Mark Complete"}</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </View>

      <Modal visible={showGoalModal} transparent animationType="slide" onRequestClose={closeGoalModal}>
        <TouchableWithoutFeedback onPress={closeGoalModal}>
          <View style={styles.modalOverlay} />
        </TouchableWithoutFeedback>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalSheet}>
          <View style={styles.modalHandle} />
          <Text style={styles.modalTitle}>{editingGoal ? "Edit Goal" : "New Goal"}</Text>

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

          <Text style={styles.modalLabel}>Deadline Optional</Text>
          <TextInput
            style={styles.modalInput}
            value={goalDeadline}
            onChangeText={setGoalDeadline}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={Colors.textTertiary}
          />

          <Text style={styles.modalLabel}>Notes Optional</Text>
          <TextInput
            style={[styles.modalInput, styles.modalTextArea]}
            value={goalNotes}
            onChangeText={setGoalNotes}
            placeholder="Lifestyle plan, medication change, or doctor advice"
            placeholderTextColor={Colors.textTertiary}
            multiline
          />

          <Pressable
            style={[styles.modalSaveBtn, (!goalBiomarker.trim() || !goalTarget.trim() || isNaN(parseFloat(goalTarget))) && { opacity: 0.5 }]}
            onPress={() => saveGoalMutation.mutate()}
            disabled={!goalBiomarker.trim() || !goalTarget.trim() || isNaN(parseFloat(goalTarget)) || saveGoalMutation.isPending}
          >
            {saveGoalMutation.isPending ? (
              <ActivityIndicator color={Colors.textInverse} />
            ) : (
              <Text style={styles.modalSaveBtnText}>{editingGoal ? "Update Goal" : "Save Goal"}</Text>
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
  goalCardHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 12 },
  goalCardLeft: { flex: 1, paddingRight: 10 },
  goalTitleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  goalBiomarker: { fontSize: 15, fontWeight: "600" as const, color: Colors.text },
  goalStatusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: Colors.secondary },
  goalStatusComplete: { backgroundColor: Colors.statusGreen + "18" },
  goalStatusPaused: { backgroundColor: Colors.cardBorder },
  goalStatusText: { fontSize: 10, fontWeight: "700" as const, color: Colors.textSecondary, textTransform: "uppercase" as const },
  goalStatusTextComplete: { color: Colors.statusGreen },
  goalDirectionPill: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  goalDirectionText: { fontSize: 12, fontWeight: "600" as const },
  goalCardRight: { alignItems: "flex-end", gap: 6 },
  goalActionRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  goalCurrentValue: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  goalNoData: { fontSize: 13, color: Colors.textTertiary },
  goalMetricsRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  goalMetricBox: { flex: 1, backgroundColor: Colors.surfaceElevated, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9 },
  goalMetricLabel: { fontSize: 10, color: Colors.textTertiary, marginBottom: 3, textTransform: "uppercase" as const, fontWeight: "700" as const },
  goalMetricValue: { fontSize: 13, color: Colors.text, fontWeight: "700" as const },
  goalBarTrack: { height: 7, backgroundColor: Colors.cardBorder, borderRadius: 4, overflow: "hidden" },
  goalBarFill: { height: "100%", borderRadius: 4 },
  goalFooterRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 6 },
  goalPct: { fontSize: 11, color: Colors.textTertiary },
  goalDeadline: { flex: 1, textAlign: "right", fontSize: 11, color: Colors.textTertiary },
  goalDeadlineOverdue: { color: Colors.statusRed, fontWeight: "600" as const },
  goalNotes: { fontSize: 12, color: Colors.textSecondary, lineHeight: 18, marginTop: 8 },
  goalQuickActions: { flexDirection: "row", gap: 8, marginTop: 10 },
  goalQuickBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: Colors.surfaceElevated, borderWidth: 1, borderColor: Colors.border },
  goalQuickBtnText: { fontSize: 12, fontWeight: "700" as const, color: Colors.textSecondary },
  goalCompleteBtn: { backgroundColor: Colors.statusGreen + "12", borderColor: Colors.statusGreen + "33" },
  goalCompleteBtnText: { color: Colors.statusGreen },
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
  modalTextArea: { minHeight: 88, textAlignVertical: "top" as const },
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
