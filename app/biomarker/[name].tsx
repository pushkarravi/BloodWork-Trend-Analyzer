import React, { useState, useMemo } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  ActivityIndicator,
  Pressable,
  Platform,
  Alert,
  Modal,
  TextInput,
  TouchableWithoutFeedback,
  FlatList,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/query-client";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { StatusBadge, getStatusColor } from "@/components/StatusBadge";
import { TrendChart, OverlaySeries } from "@/components/TrendChart";
import { getBiomarkerByName } from "@/constants/biomarkers";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { MedicalDisclaimer } from "@/components/MedicalDisclaimer";

type ExplanationData = {
  summary: string;
  contributing_factors: string[];
  lifestyle_considerations: string[];
  monitoring_note: string;
  confidence?: "high" | "medium" | "low";
  confidenceReason?: string;
  conditionContext: {
    conditionName: string;
    conditionSlug: string;
    relevance: "primary" | "secondary" | "tertiary";
    direction: "elevates" | "lowers" | "no_direct_impact" | "complex";
    rationale: string;
  }[];
};

type InsightItem = {
  biomarkerName: string;
  riskScore: number;
  rank: number;
  systemCategory: string | null;
};

export default function BiomarkerDetailScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const insets = useSafeAreaInsets();
  const [explanationExpanded, setExplanationExpanded] = useState(false);

  const { data: results, isLoading, isError, refetch } = useQuery<any[]>({
    queryKey: ["/api/results/biomarker", name],
    enabled: !!name,
  });

  const { data: trendData } = useQuery<{
    biomarkerName: string;
    trendClassification: string;
    slope: number;
    percentChange: number;
  }>({
    queryKey: ["/api/trends", name],
    enabled: !!name,
  });

  const { data: insightsData } = useQuery<{ insights: InsightItem[]; systemScores: any[] }>({
    queryKey: ["/api/insights"],
  });

  const thisInsight = insightsData?.insights.find((i) => i.biomarkerName === name);

  const {
    data: explanation,
    isLoading: explanationLoading,
    isError: explanationError,
    refetch: refetchExplanation,
  } = useQuery<ExplanationData>({
    queryKey: ["/api/biomarker-explanation", name],
    enabled: !!name && explanationExpanded,
    retry: 1,
  });

  const biomarkerRef = getBiomarkerByName(name || "");
  const queryClient = useQueryClient();

  const [compareNames, setCompareNames] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [compareSearch, setCompareSearch] = useState("");

  const { data: allResults = [] } = useQuery<any[]>({ queryKey: ["/api/results"] });
  const { data: sessions = [] } = useQuery<any[]>({ queryKey: ["/api/sessions"] });

  const tagsByDate = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const s of sessions) {
      if (s.tags?.length) {
        const key = s.testDate as string;
        map[key] = s.tags;
      }
    }
    return map;
  }, [sessions]);

  const availableBiomarkers = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const r of allResults) {
      if (r.biomarkerName !== name && !seen.has(r.biomarkerName)) {
        seen.add(r.biomarkerName);
        list.push(r.biomarkerName);
      }
    }
    return list.sort();
  }, [allResults, name]);

  const filteredBiomarkers = useMemo(() =>
    compareSearch.trim()
      ? availableBiomarkers.filter((b) => b.toLowerCase().includes(compareSearch.toLowerCase()))
      : availableBiomarkers,
    [availableBiomarkers, compareSearch]
  );

  const { data: compare1Results } = useQuery<any[]>({
    queryKey: ["/api/results/biomarker", compareNames[0]],
    enabled: !!compareNames[0],
  });

  const { data: compare2Results } = useQuery<any[]>({
    queryKey: ["/api/results/biomarker", compareNames[1]],
    enabled: !!compareNames[1],
  });

  const confirmOutlierMutation = useMutation({
    mutationFn: (resultId: number) =>
      apiRequest("PATCH", `/api/results/${resultId}/confirm-outlier`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/results/biomarker", name] });
    },
    onError: () => {
      Alert.alert("Error", "Could not confirm this reading. Please try again.");
    },
  });

  const dismissOutlierMutation = useMutation({
    mutationFn: (resultId: number) =>
      apiRequest("PATCH", `/api/results/${resultId}/dismiss-outlier`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/results/biomarker", name] });
    },
    onError: () => {
      Alert.alert("Error", "Could not dismiss this anomaly. Please try again.");
    },
  });

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (isError) {
    return (
      <View style={styles.loadingContainer}>
        <Ionicons name="alert-circle-outline" size={48} color={Colors.statusRed} />
        <Text style={{ fontSize: 16, color: Colors.textSecondary, marginTop: 12 }}>Failed to load data</Text>
        <Pressable onPress={() => refetch()} style={{ marginTop: 16, paddingHorizontal: 24, paddingVertical: 12, backgroundColor: Colors.primary, borderRadius: 12 }}>
          <Text style={{ color: Colors.textInverse, fontWeight: "600" as const }}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const sortedResults = results
    ? [...results].sort((a, b) => new Date(a.testDate).getTime() - new Date(b.testDate).getTime())
    : [];

  const latest = sortedResults.length > 0 ? sortedResults[sortedResults.length - 1] : null;
  const previous = sortedResults.length > 1 ? sortedResults[sortedResults.length - 2] : null;

  const trend =
    latest && previous
      ? latest.value > previous.value
        ? "up"
        : latest.value < previous.value
          ? "down"
          : "stable"
      : null;

  const trendDelta = latest && previous ? latest.value - previous.value : null;

  const chartData = sortedResults.map((r) => ({
    date: r.testDate,
    value: r.value,
  }));

  const COMPARE_COLORS = [Colors.primary, "#1565C0", "#7B1FA2"] as const;

  const overlaySeries: OverlaySeries[] | undefined = compareNames.length > 0
    ? [
        {
          name: name ?? "",
          data: chartData,
          referenceMin: latest?.referenceMin ?? biomarkerRef?.referenceMin,
          referenceMax: latest?.referenceMax ?? biomarkerRef?.referenceMax,
          color: COMPARE_COLORS[0],
        },
        ...(compareNames[0] && compare1Results
          ? [{
              name: compareNames[0],
              data: [...compare1Results]
                .sort((a: any, b: any) => new Date(a.testDate).getTime() - new Date(b.testDate).getTime())
                .map((r: any) => ({ date: r.testDate, value: r.value })),
              referenceMin: compare1Results.find((r: any) => r.referenceMin != null)?.referenceMin,
              referenceMax: compare1Results.find((r: any) => r.referenceMax != null)?.referenceMax,
              color: COMPARE_COLORS[1],
            }]
          : []),
        ...(compareNames[1] && compare2Results
          ? [{
              name: compareNames[1],
              data: [...compare2Results]
                .sort((a: any, b: any) => new Date(a.testDate).getTime() - new Date(b.testDate).getTime())
                .map((r: any) => ({ date: r.testDate, value: r.value })),
              referenceMin: compare2Results.find((r: any) => r.referenceMin != null)?.referenceMin,
              referenceMax: compare2Results.find((r: any) => r.referenceMax != null)?.referenceMax,
              color: COMPARE_COLORS[2],
            }]
          : []),
      ]
    : undefined;

  const toggleCompareName = (bName: string) => {
    if (compareNames.includes(bName)) {
      setCompareNames((prev) => prev.filter((n) => n !== bName));
    } else if (compareNames.length < 2) {
      setCompareNames((prev) => [...prev, bName]);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 20,
      }}
    >
      <View style={styles.heroSection}>
        <Text style={styles.biomarkerName}>{name}</Text>
        {latest && (
          <View style={styles.heroValue}>
            <Text style={[styles.currentValue, { color: getStatusColor(latest.status) }]}>
              {latest.value % 1 === 0 ? latest.value : latest.value.toFixed(1)}
            </Text>
            <Text style={styles.unitText}>{latest.unit}</Text>
          </View>
        )}
        {latest && <StatusBadge status={latest.status} />}

        {latest?.outlierFlag && (
          <View style={styles.heroBanner}>
            <Ionicons name="warning-outline" size={15} color="#E65100" style={{ flexShrink: 0 }} />
            <Text style={styles.heroBannerText}>Possible anomaly — significantly different from your baseline</Text>
            <View style={styles.heroBannerActions}>
              <Pressable
                onPress={() => dismissOutlierMutation.mutate(latest.id)}
                style={[styles.heroBannerButton, styles.heroBannerButtonOutline]}
                disabled={dismissOutlierMutation.isPending}
              >
                <Text style={[styles.heroBannerButtonText, { color: "#E65100" }]}>Dismiss</Text>
              </Pressable>
              <Pressable
                onPress={() => confirmOutlierMutation.mutate(latest.id)}
                style={styles.heroBannerButton}
                disabled={confirmOutlierMutation.isPending}
              >
                <Text style={styles.heroBannerButtonText}>Confirm</Text>
              </Pressable>
            </View>
          </View>
        )}

        <View style={styles.metaRow}>
          {thisInsight?.systemCategory && (
            <View style={styles.categoryPill}>
              <Text style={styles.categoryText}>{thisInsight.systemCategory}</Text>
            </View>
          )}
          {thisInsight && (
            <View style={styles.riskPill}>
              <Ionicons name="alert-circle-outline" size={12} color={Colors.textSecondary} />
              <Text style={styles.riskPillText}>Risk {thisInsight.riskScore.toFixed(3)}</Text>
            </View>
          )}
        </View>

        {trendData?.trendClassification && (() => {
          const classification = trendData.trendClassification.toLowerCase();
          const trendColor = classification === "improving" ? "#66BB6A" : classification === "worsening" ? "#EF5350" : Colors.textTertiary;
          const trendIcon: "trending-down" | "trending-up" | "remove" = classification === "improving" ? "trending-up" : classification === "worsening" ? "trending-down" : "remove";
          const trendLabel = classification === "improving" ? "Improving" : classification === "worsening" ? "Worsening" : "Stable";
          const pctChange = trendData.percentChange;
          const pctStr = pctChange >= 0 ? `+${pctChange.toFixed(1)}%` : `${pctChange.toFixed(1)}%`;
          return (
            <View style={[styles.trendBadge, { backgroundColor: trendColor + "1A" }]}>
              <Ionicons name={trendIcon} size={16} color={trendColor} />
              <Text style={[styles.trendBadgeText, { color: trendColor }]}>{trendLabel}</Text>
              <Text style={[styles.trendBadgeText, { color: trendColor }]}>{pctStr}</Text>
            </View>
          );
        })()}

        {trend && trendDelta !== null && (
          <View style={styles.trendRow}>
            <Ionicons
              name={trend === "up" ? "trending-up" : trend === "down" ? "trending-down" : "remove"}
              size={18}
              color={trend === "stable" ? Colors.textTertiary : getStatusColor(latest?.status || "normal")}
            />
            <Text style={styles.trendText}>
              {trendDelta > 0 ? "+" : ""}{trendDelta.toFixed(1)} from last test
            </Text>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <View style={styles.trendSectionHeader}>
          <Text style={styles.sectionTitle}>Trend</Text>
          <Pressable style={styles.compareBtn} onPress={() => setShowCompareModal(true)}>
            <Ionicons name="git-compare-outline" size={15} color={Colors.primary} />
            <Text style={styles.compareBtnText}>Compare</Text>
            {compareNames.length > 0 && (
              <View style={styles.compareBadge}>
                <Text style={styles.compareBadgeText}>{compareNames.length}</Text>
              </View>
            )}
          </Pressable>
        </View>

        {compareNames.length > 0 && (
          <View style={styles.compareChips}>
            <View style={styles.compareChip}>
              <View style={[styles.compareChipDot, { backgroundColor: Colors.primary }]} />
              <Text style={styles.compareChipText} numberOfLines={1}>{name}</Text>
            </View>
            {compareNames.map((n, i) => (
              <View key={n} style={styles.compareChip}>
                <View style={[styles.compareChipDot, { backgroundColor: COMPARE_COLORS[i + 1] }]} />
                <Text style={styles.compareChipText} numberOfLines={1}>{n}</Text>
                <Pressable onPress={() => toggleCompareName(n)} hitSlop={8}>
                  <Ionicons name="close" size={13} color={Colors.textTertiary} />
                </Pressable>
              </View>
            ))}
          </View>
        )}

        <TrendChart
          data={chartData}
          referenceMin={latest?.referenceMin ?? biomarkerRef?.referenceMin}
          referenceMax={latest?.referenceMax ?? biomarkerRef?.referenceMax}
          unit={latest?.unit || biomarkerRef?.unit}
          overlaySeries={overlaySeries}
          tagsByDate={!overlaySeries ? tagsByDate : undefined}
        />
        {!overlaySeries && (latest?.referenceMin != null || latest?.referenceMax != null) && (
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: Colors.chartRangeGreen }]} />
            <Text style={styles.legendText}>
              Reference range: {latest?.referenceMin ?? "?"} - {latest?.referenceMax ?? "?"} {latest?.unit}
            </Text>
          </View>
        )}
      </View>

      <Modal visible={showCompareModal} transparent animationType="slide" onRequestClose={() => setShowCompareModal(false)}>
        <TouchableWithoutFeedback onPress={() => setShowCompareModal(false)}>
          <View style={styles.compareModalOverlay} />
        </TouchableWithoutFeedback>
        <View style={styles.compareModalSheet}>
          <View style={styles.compareModalHandle} />
          <View style={styles.compareModalTitleRow}>
            <Text style={styles.compareModalTitle}>Compare Biomarkers</Text>
            <Text style={styles.compareModalSubtitle}>Select up to 2 to overlay</Text>
          </View>
          <TextInput
            style={styles.compareSearch}
            value={compareSearch}
            onChangeText={setCompareSearch}
            placeholder="Search biomarkers..."
            placeholderTextColor={Colors.textTertiary}
            autoFocus
          />
          <FlatList
            data={filteredBiomarkers}
            keyExtractor={(item) => item}
            style={styles.compareList}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const selected = compareNames.includes(item);
              const disabled = !selected && compareNames.length >= 2;
              return (
                <Pressable
                  style={[styles.compareListItem, selected && styles.compareListItemSelected, disabled && { opacity: 0.4 }]}
                  onPress={() => toggleCompareName(item)}
                  disabled={disabled}
                >
                  <Text style={[styles.compareListItemText, selected && { color: Colors.primary }]}>{item}</Text>
                  {selected && <Ionicons name="checkmark-circle" size={18} color={Colors.primary} />}
                </Pressable>
              );
            }}
            ListEmptyComponent={<Text style={styles.compareEmpty}>No biomarkers found</Text>}
          />
          <Pressable
            style={styles.compareDoneBtn}
            onPress={() => { setShowCompareModal(false); setCompareSearch(""); }}
          >
            <Text style={styles.comparedoneBtnText}>Done</Text>
          </Pressable>
        </View>
      </Modal>

      <View style={styles.section}>
        <Pressable
          style={styles.whyCard}
          onPress={() => setExplanationExpanded((v) => !v)}
        >
          <View style={styles.whyHeader}>
            <Ionicons name="information-circle-outline" size={20} color={Colors.primary} />
            <Text style={styles.whyTitle}>Why this matters</Text>
            <Ionicons
              name={explanationExpanded ? "chevron-up" : "chevron-down"}
              size={18}
              color={Colors.textSecondary}
            />
          </View>

          {explanationExpanded && (
            explanationLoading ? (
              <View style={styles.whyLoading}>
                <ActivityIndicator size="small" color={Colors.primary} />
                <Text style={styles.whyLoadingText}>Generating explanation...</Text>
              </View>
            ) : explanationError || !explanation ? (
              <Pressable
                style={styles.whyRetry}
                onPress={(e) => { e.stopPropagation(); refetchExplanation(); }}
              >
                <Ionicons name="cloud-offline-outline" size={18} color={Colors.textTertiary} />
                <Text style={styles.whyRetryText}>AI unavailable — tap to retry</Text>
              </Pressable>
            ) : (
              <View style={styles.whyContent}>
                <Text style={styles.whySummary}>{explanation.summary}</Text>

                <Text style={styles.whySubhead}>Contributing Factors</Text>
                {explanation.contributing_factors.map((f, i) => (
                  <View key={i} style={styles.whyBullet}>
                    <View style={styles.whyDot} />
                    <Text style={styles.whyBulletText}>{f}</Text>
                  </View>
                ))}

                <Text style={styles.whySubhead}>Lifestyle Considerations</Text>
                {explanation.lifestyle_considerations.map((c, i) => (
                  <View key={i} style={styles.whyBullet}>
                    <View style={[styles.whyDot, { backgroundColor: Colors.statusGreen }]} />
                    <Text style={styles.whyBulletText}>{c}</Text>
                  </View>
                ))}

                {explanation.conditionContext.length > 0 && (
                  <View>
                    <Text style={styles.whySubhead}>Relevant Conditions</Text>
                    {explanation.conditionContext.map((c, i) => (
                      <View key={i} style={styles.whyBullet}>
                        <View style={[styles.whyDot, { backgroundColor: Colors.primary }]} />
                        <Text style={styles.whyBulletText}>
                          <Text style={{ fontWeight: "600" }}>{c.conditionName}:</Text> {c.rationale}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.whyNoteCard}>
                  <Ionicons name="time-outline" size={14} color={Colors.textSecondary} />
                  <Text style={styles.whyNoteText}>{explanation.monitoring_note}</Text>
                </View>

                <ConfidenceBadge
                  level={explanation.confidence ?? "medium"}
                  reason={explanation.confidenceReason}
                />
                <MedicalDisclaimer />
              </View>
            )
          )}
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>History</Text>
        {sortedResults.length === 0 ? (
          <Text style={styles.emptyText}>No records found</Text>
        ) : (
          [...sortedResults].reverse().map((r, i) => (
            <View key={r.id || i}>
              <View style={styles.historyRow}>
                <View style={[styles.historyDot, { backgroundColor: getStatusColor(r.status) }]} />
                <View style={styles.historyInfo}>
                  <Text style={styles.historyDate}>
                    {new Date(r.testDate).toLocaleDateString("en-US", {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </Text>
                </View>
                <View style={styles.historyValueContainer}>
                  <Text style={[styles.historyValue, { color: getStatusColor(r.status) }]}>
                    {r.value % 1 === 0 ? r.value : r.value.toFixed(1)}
                  </Text>
                  <Text style={styles.historyUnit}>{r.unit}</Text>
                </View>
                <StatusBadge status={r.status} size="small" />
              </View>
              {r.outlierFlag && (
                <View style={styles.outlierRow}>
                  <Ionicons name="warning-outline" size={14} color="#FFA726" style={{ flexShrink: 0 }} />
                  <Text style={styles.outlierText}>Possible anomaly</Text>
                  <Pressable
                    onPress={() => dismissOutlierMutation.mutate(r.id)}
                    style={styles.dismissButton}
                    disabled={dismissOutlierMutation.isPending}
                  >
                    <Text style={styles.dismissButtonText}>Dismiss</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => confirmOutlierMutation.mutate(r.id)}
                    style={styles.confirmButton}
                    disabled={confirmOutlierMutation.isPending}
                  >
                    <Text style={styles.confirmButtonText}>Confirm</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: Colors.background },
  heroSection: {
    alignItems: "center", paddingVertical: 24, paddingHorizontal: 20,
    backgroundColor: Colors.card, borderBottomWidth: 1, borderBottomColor: Colors.cardBorder,
  },
  biomarkerName: { fontSize: 14, fontWeight: "600" as const, color: Colors.textSecondary, marginBottom: 8, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  heroValue: { flexDirection: "row", alignItems: "baseline", gap: 6, marginBottom: 10 },
  currentValue: { fontSize: 48, fontWeight: "700" as const },
  unitText: { fontSize: 18, color: Colors.textSecondary, fontWeight: "500" as const },
  trendBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, marginTop: 12 },
  trendBadgeText: { fontSize: 13, fontWeight: "600" as const },
  trendRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 },
  trendText: { fontSize: 13, color: Colors.textSecondary },
  section: { paddingHorizontal: 20, marginTop: 24 },
  sectionTitle: { fontSize: 18, fontWeight: "700" as const, color: Colors.text, marginBottom: 12 },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  legendDot: { width: 16, height: 10, borderRadius: 3 },
  legendText: { fontSize: 12, color: Colors.textTertiary },
  heroBanner: {
    flexDirection: "row", alignItems: "flex-start", gap: 8,
    backgroundColor: "#FFF8E1", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10,
    marginTop: 12, marginHorizontal: 0,
  },
  heroBannerText: { flex: 1, fontSize: 12, color: "#E65100", lineHeight: 17 },
  heroBannerActions: { flexDirection: "row", gap: 6, marginLeft: 4 },
  heroBannerButton: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8,
    backgroundColor: "#FFA726",
  },
  heroBannerButtonOutline: {
    backgroundColor: "transparent",
    borderWidth: 1, borderColor: "#E65100",
  },
  heroBannerButtonText: { fontSize: 11, fontWeight: "600" as const, color: "#fff" },
  outlierRow: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "#FFF8E1", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8,
    marginTop: 4, marginBottom: 4,
  },
  outlierText: { flex: 1, fontSize: 12, color: "#E65100", lineHeight: 16 },
  dismissButton: {
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7,
    backgroundColor: "transparent", borderWidth: 1, borderColor: "#E65100",
  },
  dismissButtonText: { fontSize: 11, fontWeight: "600" as const, color: "#E65100" },
  confirmButton: {
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7,
    backgroundColor: "#FFA726",
  },
  confirmButtonText: { fontSize: 11, fontWeight: "600" as const, color: "#fff" },
  metaRow: { flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" as const, justifyContent: "center" },
  categoryPill: {
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10,
    backgroundColor: Colors.primary + "15",
  },
  categoryText: { fontSize: 12, fontWeight: "600" as const, color: Colors.primary },
  riskPill: {
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10,
    backgroundColor: Colors.cardBorder,
  },
  riskPillText: { fontSize: 12, color: Colors.textSecondary },
  whyCard: {
    backgroundColor: Colors.card, borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  whyHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  whyTitle: { flex: 1, fontSize: 16, fontWeight: "600" as const, color: Colors.text },
  whyContent: { marginTop: 14 },
  whySummary: { fontSize: 14, color: Colors.text, lineHeight: 21, marginBottom: 14 },
  whySubhead: { fontSize: 13, fontWeight: "700" as const, color: Colors.textSecondary, marginBottom: 8, textTransform: "uppercase" as const, letterSpacing: 0.4 },
  whyBullet: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 6 },
  whyDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.primary, marginTop: 6 },
  whyBulletText: { flex: 1, fontSize: 14, color: Colors.text, lineHeight: 20 },
  whyNoteCard: {
    flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 14,
    backgroundColor: Colors.cardBorder, borderRadius: 10, padding: 10,
  },
  whyNoteText: { flex: 1, fontSize: 13, color: Colors.textSecondary, lineHeight: 18 },
  whyLoading: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 },
  whyLoadingText: { fontSize: 14, color: Colors.textSecondary },
  whyError: { fontSize: 14, color: Colors.statusRed, marginTop: 10 },
  whyRetry: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14, paddingVertical: 4 },
  whyRetryText: { fontSize: 13, color: Colors.textTertiary, fontStyle: "italic" as const },
  emptyText: { fontSize: 14, color: Colors.textTertiary },
  historyRow: {
    flexDirection: "row", alignItems: "center", backgroundColor: Colors.card,
    borderRadius: 14, padding: 14, marginBottom: 8,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  historyDot: { width: 8, height: 8, borderRadius: 4, marginRight: 12 },
  historyInfo: { flex: 1 },
  historyDate: { fontSize: 14, fontWeight: "500" as const, color: Colors.text },
  historyValueContainer: { alignItems: "flex-end", marginRight: 10 },
  historyValue: { fontSize: 16, fontWeight: "700" as const },
  historyUnit: { fontSize: 10, color: Colors.textTertiary },
  trendSectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  compareBtn: {
    flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10,
    backgroundColor: Colors.secondary,
  },
  compareBtnText: { fontSize: 13, fontWeight: "600" as const, color: Colors.primary },
  compareBadge: {
    minWidth: 18, height: 18, borderRadius: 9, backgroundColor: Colors.primary,
    alignItems: "center", justifyContent: "center", paddingHorizontal: 4,
  },
  compareBadgeText: { fontSize: 11, fontWeight: "700" as const, color: Colors.textInverse },
  compareChips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  compareChip: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 16,
    backgroundColor: Colors.surfaceElevated, borderWidth: 1, borderColor: Colors.border,
    maxWidth: 160,
  },
  compareChipDot: { width: 8, height: 8, borderRadius: 4 },
  compareChipText: { fontSize: 12, color: Colors.text, fontWeight: "500" as const, flex: 1 },
  compareModalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)" },
  compareModalSheet: {
    backgroundColor: Colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingTop: 12, paddingBottom: 40, maxHeight: "75%",
  },
  compareModalHandle: {
    width: 36, height: 4, borderRadius: 2, backgroundColor: Colors.border,
    alignSelf: "center", marginBottom: 16,
  },
  compareModalTitleRow: { paddingHorizontal: 20, marginBottom: 12 },
  compareModalTitle: { fontSize: 18, fontWeight: "700" as const, color: Colors.text },
  compareModalSubtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  compareSearch: {
    marginHorizontal: 20, marginBottom: 8,
    backgroundColor: Colors.surfaceElevated, borderRadius: 12,
    padding: 12, fontSize: 15, color: Colors.text,
    borderWidth: 1, borderColor: Colors.border,
  },
  compareList: { flex: 1 },
  compareListItem: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: Colors.divider,
  },
  compareListItemSelected: { backgroundColor: Colors.secondary },
  compareListItemText: { fontSize: 15, color: Colors.text, flex: 1 },
  compareEmpty: { textAlign: "center", color: Colors.textTertiary, fontSize: 14, marginTop: 24 },
  compareDoneBtn: {
    marginHorizontal: 20, marginTop: 12,
    backgroundColor: Colors.primary, borderRadius: 14, padding: 14, alignItems: "center",
  },
  comparedoneBtnText: { color: Colors.textInverse, fontSize: 16, fontWeight: "600" as const },
});
