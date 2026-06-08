import React, { useState, useCallback, useMemo } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  Platform,
  LayoutAnimation,
  UIManager,
  Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, Redirect } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { Feather, Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { getStatusColor } from "@/components/StatusBadge";
import { HealthKitCard } from "@/components/HealthKitCard";
import ExportBackupSheet from "@/components/ExportBackupSheet";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { MedicalDisclaimer } from "@/components/MedicalDisclaimer";
import { apiRequest } from "@/lib/query-client";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type HealthOpportunity = {
  biomarkerName: string;
  scoreImpact: number;
  estimatedVitalScoreGain: number;
  riskScore: number;
  confidenceScore: number;
  confidenceLevel: "high" | "medium" | "low";
  trendClassification: string | null;
  currentValue: number | null;
  unit: string | null;
  status: string | null;
  biomarkerCategory: string | null;
  systemCategory: string | null;
  rationale: string;
};

type HealthIntelligenceData = {
  vitalScore: {
    score: number | null;
    grade: "A" | "B" | "C" | "D" | "F" | null;
    label: string;
    confidence: "high" | "medium" | "low";
    biomarkerCount: number;
    systemBreakdown: {
      key: string;
      label: string;
      score: number;
      weight: number;
      biomarkerCount: number;
      source: "system_scores" | "latest_results";
    }[];
  };
  momentum: {
    direction: "improving" | "stable" | "declining" | "insufficient_data";
    delta: number | null;
    percentage: number | null;
    label: string;
  };
  opportunities: HealthOpportunity[];
  selectedConditions: {
    conditionName: string;
    conditionSlug: string;
    status: "active" | "past" | "watching";
    notes: string | null;
  }[];
};

function getVitalScoreColor(score: number | null | undefined) {
  if (score == null) return Colors.textTertiary;
  if (score >= 80) return Colors.statusGreen;
  if (score >= 70) return "#E65100";
  return Colors.statusRed;
}

function getMomentumMeta(direction: HealthIntelligenceData["momentum"]["direction"]) {
  if (direction === "improving") {
    return { icon: "trending-up" as const, color: Colors.statusGreen, label: "Improving" };
  }
  if (direction === "declining") {
    return { icon: "trending-down" as const, color: Colors.statusRed, label: "Declining" };
  }
  if (direction === "stable") {
    return { icon: "remove" as const, color: Colors.textTertiary, label: "Stable" };
  }
  return { icon: "information-circle-outline" as const, color: Colors.textTertiary, label: "More data needed" };
}

function VitalScoreCard({
  data,
  loading,
}: {
  data?: HealthIntelligenceData;
  loading: boolean;
}) {
  if (loading && !data) {
    return (
      <View style={styles.vitalScoreCard}>
        <View style={styles.vitalScoreHeader}>
          <View style={styles.vitalScoreIcon}>
            <Ionicons name="pulse" size={18} color={Colors.textInverse} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.vitalScoreEyebrow}>Health Intelligence</Text>
            <Text style={styles.vitalScoreTitle}>Calculating VitalScore…</Text>
          </View>
        </View>
        <View style={styles.vitalScoreSkeleton} />
        <View style={[styles.vitalScoreSkeleton, { width: "72%" }]} />
      </View>
    );
  }

  if (!data?.vitalScore?.score) return null;

  const score = data.vitalScore.score;
  const scoreColor = getVitalScoreColor(score);
  const momentumMeta = getMomentumMeta(data.momentum.direction);
  const topSystems = data.vitalScore.systemBreakdown
    .slice()
    .sort((a, b) => a.score - b.score)
    .slice(0, 2);

  return (
    <View style={styles.vitalScoreCard}>
      <View style={styles.vitalScoreHeader}>
        <View style={styles.vitalScoreIcon}>
          <Ionicons name="pulse" size={18} color={Colors.textInverse} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.vitalScoreEyebrow}>Health Intelligence</Text>
          <Text style={styles.vitalScoreTitle}>VitalScore</Text>
        </View>
        <View style={[styles.vitalScoreGradeBadge, { borderColor: scoreColor + "55" }]}>
          <Text style={[styles.vitalScoreGrade, { color: scoreColor }]}>{data.vitalScore.grade}</Text>
        </View>
      </View>

      <View style={styles.vitalScoreMainRow}>
        <View>
          <Text style={[styles.vitalScoreNumber, { color: scoreColor }]}>{Math.round(score)}</Text>
          <Text style={styles.vitalScoreLabel}>{data.vitalScore.label}</Text>
        </View>
        <View style={styles.momentumPill}>
          <Ionicons name={momentumMeta.icon} size={14} color={momentumMeta.color} />
          <Text style={[styles.momentumText, { color: momentumMeta.color }]}>
            {data.momentum.delta == null
              ? momentumMeta.label
              : `${data.momentum.delta > 0 ? "+" : ""}${data.momentum.delta.toFixed(1)} pts`}
          </Text>
        </View>
      </View>

      <Text style={styles.vitalScoreDescription}>{data.momentum.label}</Text>

      {topSystems.length > 0 && (
        <View style={styles.systemMiniGrid}>
          {topSystems.map((system) => (
            <View key={system.key} style={styles.systemMiniItem}>
              <Text style={styles.systemMiniLabel}>{system.label}</Text>
              <View style={styles.systemMiniBarTrack}>
                <View
                  style={[
                    styles.systemMiniBarFill,
                    {
                      width: `${Math.max(4, Math.min(100, system.score))}%`,
                      backgroundColor: getVitalScoreColor(system.score),
                    },
                  ]}
                />
              </View>
              <Text style={styles.systemMiniScore}>{Math.round(system.score)}</Text>
            </View>
          ))}
        </View>
      )}

      {data.opportunities.length > 0 && (
        <View style={styles.opportunitySection}>
          <View style={styles.opportunityHeader}>
            <Ionicons name="flash-outline" size={14} color={Colors.primary} />
            <Text style={styles.opportunityHeaderText}>Fastest wins</Text>
          </View>
          {data.opportunities.slice(0, 3).map((item) => (
            <Pressable
              key={item.biomarkerName}
              style={({ pressed }) => [styles.opportunityRow, pressed && { opacity: 0.75 }]}
              onPress={() =>
                router.push({
                  pathname: "/biomarker/[name]",
                  params: { name: item.biomarkerName },
                })
              }
            >
              <View style={styles.opportunityBullet} />
              <View style={styles.opportunityInfo}>
                <Text style={styles.opportunityName}>{item.biomarkerName}</Text>
                <Text style={styles.opportunityMeta} numberOfLines={1}>
                  {item.systemCategory ?? item.biomarkerCategory ?? "Biomarker"} • +{item.estimatedVitalScoreGain.toFixed(1)} potential pts
                </Text>
              </View>
              <Feather name="chevron-right" size={15} color={Colors.textTertiary} />
            </Pressable>
          ))}
        </View>
      )}

      {data.selectedConditions.length > 0 && (
        <View style={styles.conditionsSection}>
          <View style={styles.conditionsHeader}>
            <Ionicons name="medical-outline" size={14} color={Colors.primary} />
            <Text style={styles.conditionsHeaderText}>Your Conditions</Text>
          </View>
          <View style={styles.conditionsList}>
            {data.selectedConditions.map((condition) => (
              <View key={condition.conditionSlug} style={styles.conditionChip}>
                <Text style={styles.conditionChipText}>{condition.conditionName}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

function CollapsibleSection({
  title,
  count,
  defaultExpanded = false,
  children,
}: {
  title: string;
  count: number;
  defaultExpanded?: boolean;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const toggle = useCallback(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((prev) => !prev);
  }, []);

  return (
    <View style={styles.collapsibleCard}>
      <Pressable
        style={({ pressed }) => [styles.collapsibleHeader, pressed && { opacity: 0.7 }]}
        onPress={toggle}
      >
        <View style={styles.collapsibleTitleRow}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{count}</Text>
          </View>
        </View>
        <Feather
          name={expanded ? "chevron-up" : "chevron-down"}
          size={20}
          color={Colors.textTertiary}
        />
      </Pressable>
      {expanded && <View style={styles.collapsibleContent}>{children}</View>}
    </View>
  );
}

export default function DashboardScreen() {
  const { isAuthenticated } = useAuth();
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === "web" ? 67 : 0;
  const [exportSheetVisible, setExportSheetVisible] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const generateReport = useCallback(async () => {
    setReportLoading(true);
    setReportError(null);
    try {
      const res = await apiRequest("POST", "/api/export/health-snapshot", {});
      const { pdfBase64, filename } = await res.json();
      const fileUri = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(fileUri, pdfBase64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, {
          mimeType: "application/pdf",
          dialogTitle: "Share Health Report",
          UTI: "com.adobe.pdf",
        });
      } else {
        Alert.alert("Report Ready", `PDF saved as ${filename}. Sharing is not available on this device.`);
      }
    } catch (err: any) {
      const msg = err?.message?.includes("400")
        ? "Add at least one test session to generate a report."
        : "Failed to generate report. Please try again.";
      setReportError(msg);
    } finally {
      setReportLoading(false);
    }
  }, []);

  const {
    data: results,
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery<any[]>({
    queryKey: ["/api/results"],
    enabled: isAuthenticated,
  });

  const { data: sessions } = useQuery<any[]>({
    queryKey: ["/api/sessions"],
    enabled: isAuthenticated,
  });

  const { data: trends } = useQuery<any[]>({
    queryKey: ["/api/trends"],
    enabled: isAuthenticated,
  });

  const {
    data: healthIntelligence,
    isLoading: healthIntelligenceLoading,
    refetch: refetchHealthIntelligence,
  } = useQuery<HealthIntelligenceData>({
    queryKey: ["/api/health-intelligence"],
    enabled: isAuthenticated,
    retry: 1,
  });

  const queryClient = useQueryClient();

  const {
    data: healthStoryData,
    isLoading: storyLoading,
    isError: storyError,
    refetch: refetchStory,
  } = useQuery<{ narrative: string; confidence: "high" | "medium" | "low"; confidenceReason: string }>({
    queryKey: ["/api/health-story"],
    enabled: isAuthenticated,
    retry: 1,
  });

  const { data: changeEventsList } = useQuery<any[]>({
    queryKey: ["/api/change-events"],
    enabled: isAuthenticated,
    retry: 1,
  });

  const { data: timelineEntries } = useQuery<any[]>({
    queryKey: ["/api/timeline-narrative"],
    enabled: isAuthenticated,
    retry: 1,
  });

  const handleRefresh = useCallback(() => {
    void Promise.all([
      refetch(),
      refetchHealthIntelligence(),
      queryClient.invalidateQueries({ queryKey: ["/api/health-story"] }),
      queryClient.invalidateQueries({ queryKey: ["/api/change-events"] }),
      queryClient.invalidateQueries({ queryKey: ["/api/timeline-narrative"] }),
    ]);
  }, [queryClient, refetch, refetchHealthIntelligence]);

  const trendMap = useMemo(() => {
    const map = new Map<string, any>();
    if (trends) {
      for (const t of trends) {
        map.set(t.biomarkerName, t);
      }
    }
    return map;
  }, [trends]);

  const latestResults = React.useMemo(() => {
    if (!results || results.length === 0) return [];
    const seen = new Map<string, any>();
    for (const r of results) {
      if (!seen.has(r.biomarkerName)) {
        seen.set(r.biomarkerName, r);
      }
    }
    return Array.from(seen.values());
  }, [results]);

  const statusCounts = React.useMemo(() => {
    const counts = { normal: 0, high: 0, low: 0, critical: 0 };
    for (const r of latestResults) {
      const s = r.status as keyof typeof counts;
      if (counts[s] !== undefined) counts[s]++;
    }
    return counts;
  }, [latestResults]);

  const outOfRange = latestResults.filter(
    (r) => r.status !== "normal",
  );

  const groupedByCategory = React.useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const r of latestResults) {
      const cat = r.biomarkerCategory || "Other";
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat)!.push(r);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [latestResults]);

  if (!isAuthenticated) {
    return <Redirect href="/auth/welcome" />;
  }

  if (isLoading) {
    return (
      <View style={[styles.loadingContainer, { paddingTop: insets.top + webTopInset }]}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (isError) {
    return (
      <View style={[styles.loadingContainer, { paddingTop: insets.top + webTopInset }]}>
        <Ionicons name="alert-circle-outline" size={48} color={Colors.statusRed} />
        <Text style={{ fontSize: 16, color: Colors.textSecondary, marginTop: 12 }}>
          Could not load your health data
        </Text>
        <Pressable
          onPress={() => refetch()}
          style={{ marginTop: 16, paddingHorizontal: 24, paddingVertical: 12, backgroundColor: Colors.primary, borderRadius: 12 }}
        >
          <Text style={{ color: Colors.textInverse, fontWeight: "600" as const }}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const hasData = latestResults.length > 0;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + webTopInset + 16,
        paddingBottom: Platform.OS === "web" ? 34 + 84 : 100,
      }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={handleRefresh} tintColor={Colors.primary} />
      }
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Your Health</Text>
          <Text style={styles.subtitle}>
            {hasData
              ? `Tracking ${latestResults.length} biomarkers`
              : "Start tracking your bloodwork"}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.8 }]}
            onPress={() => router.push("/privacy")}
            hitSlop={8}
          >
            <Ionicons name="shield-checkmark-outline" size={19} color={Colors.primary} />
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.8 }]}
            onPress={() => setExportSheetVisible(true)}
            hitSlop={8}
          >
            <Feather name="archive" size={19} color={Colors.primary} />
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.addIconButton, pressed && { opacity: 0.8 }]}
            onPress={() => router.push("/(tabs)/add")}
          >
            <Feather name="plus" size={22} color={Colors.textInverse} />
          </Pressable>
        </View>
      </View>

      <ExportBackupSheet
        visible={exportSheetVisible}
        onClose={() => setExportSheetVisible(false)}
      />

      <Pressable
        style={({ pressed }) => [styles.reportCard, pressed && { opacity: 0.88 }]}
        onPress={generateReport}
        disabled={reportLoading}
        testID="generate-report-button"
      >
        <View style={styles.reportCardLeft}>
          <View style={styles.reportCardIcon}>
            {reportLoading ? (
              <ActivityIndicator size="small" color={Colors.textInverse} />
            ) : (
              <Feather name="file-text" size={18} color={Colors.textInverse} />
            )}
          </View>
          <View style={styles.reportCardText}>
            <Text style={styles.reportCardTitle}>
              {reportLoading ? "Generating your report…" : "Generate Health Summary"}
            </Text>
            <Text style={styles.reportCardSubtitle}>
              {reportLoading ? "Building your PDF, this takes a moment" : "Export a polished PDF to share with your doctor"}
            </Text>
          </View>
        </View>
        {!reportLoading && (
          <Feather name="share" size={16} color={Colors.primary} />
        )}
      </Pressable>

      {reportError && (
        <View style={styles.reportError}>
          <Ionicons name="alert-circle-outline" size={15} color={Colors.statusRed} />
          <Text style={styles.reportErrorText}>{reportError}</Text>
          <Pressable onPress={generateReport} hitSlop={8}>
            <Text style={styles.reportRetry}>Retry</Text>
          </Pressable>
        </View>
      )}

      {hasData && (
        <VitalScoreCard data={healthIntelligence} loading={healthIntelligenceLoading} />
      )}

      {(storyLoading || healthStoryData || storyError) && (
        <View style={styles.storyCard}>
          <View style={styles.storyHeader}>
            <Ionicons name="sparkles" size={15} color={Colors.primary} />
            <Text style={styles.storyHeaderText}>Health Story</Text>
            <View style={styles.aiBadge}>
              <Text style={styles.aiBadgeText}>AI</Text>
            </View>
          </View>
          {storyLoading ? (
            <>
              <View style={styles.skeletonLine} />
              <View style={[styles.skeletonLine, { width: "90%" }]} />
              <View style={[styles.skeletonLine, { width: "75%" }]} />
            </>
          ) : storyError ? (
            <Pressable
              style={styles.storyUnavailable}
              onPress={() => refetchStory()}
            >
              <Ionicons name="cloud-offline-outline" size={20} color={Colors.textTertiary} />
              <Text style={styles.storyUnavailableText}>AI unavailable — tap to retry</Text>
            </Pressable>
          ) : (
            <>
              <Text style={styles.storyText}>{healthStoryData?.narrative}</Text>
              {healthStoryData?.confidence === "low" && (
                <View style={styles.storyDisclaimer}>
                  <Ionicons name="alert-circle-outline" size={13} color={Colors.statusYellow} />
                  <Text style={styles.storyDisclaimerText}>
                    This is a general summary only. Consult your healthcare provider before making changes.
                  </Text>
                </View>
              )}
              {healthStoryData && (
                <ConfidenceBadge
                  level={healthStoryData.confidence}
                  reason={healthStoryData.confidenceReason}
                />
              )}
              <MedicalDisclaimer />
            </>
          )}
        </View>
      )}

      {timelineEntries && timelineEntries.length > 0 && (
        <View style={styles.timelineCard}>
          <View style={styles.timelineHeader}>
            <Ionicons name="time-outline" size={15} color={Colors.primary} />
            <Text style={styles.timelineHeaderText}>Health Timeline</Text>
            <View style={styles.aiBadge}>
              <Text style={styles.aiBadgeText}>AI</Text>
            </View>
          </View>
          {timelineEntries.slice(0, 2).map((entry: any) => {
            const sentimentColors: Record<string, string> = {
              improving: "#2E7D32",
              worsening: "#C62828",
              mixed: "#E65100",
              stable: "#6B7280",
            };
            const dotColor = sentimentColors[entry.sentiment] ?? "#6B7280";
            const dateLabel = new Date(entry.sessionDate).toLocaleDateString("en-US", {
              month: "long",
              year: "numeric",
            });
            return (
              <View key={entry.sessionId} style={styles.timelineEntry}>
                <View style={[styles.timelineDot, { backgroundColor: dotColor }]} />
                <View style={styles.timelineEntryContent}>
                  <Text style={styles.timelineEntryDate}>{dateLabel}</Text>
                  <Text style={styles.timelineEntryText} numberOfLines={2}>{entry.narrativeText}</Text>
                </View>
              </View>
            );
          })}
          <Pressable
            style={({ pressed }) => [styles.viewTimelineButton, pressed && { opacity: 0.8 }]}
            onPress={() => router.push("/health-timeline")}
          >
            <Text style={styles.viewTimelineText}>View Full Health Timeline</Text>
            <Feather name="arrow-right" size={14} color={Colors.primary} />
          </Pressable>
        </View>
      )}

      <HealthKitCard />

      {!hasData ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <Ionicons name="pulse" size={48} color={Colors.primaryLight} />
          </View>
          <Text style={styles.emptyTitle}>No bloodwork data yet</Text>
          <Text style={styles.emptySubtitle}>
            Add your first blood test results to start tracking your health
          </Text>
          <Pressable
            style={({ pressed }) => [styles.addButton, pressed && { opacity: 0.9 }]}
            onPress={() => router.push("/(tabs)/add")}
          >
            <Feather name="plus" size={18} color={Colors.textInverse} />
            <Text style={styles.addButtonText}>Add Results</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.summaryCards}>
            <View style={[styles.summaryCard, { backgroundColor: Colors.successBg }]}>
              <Text style={[styles.summaryNumber, { color: "#2E7D32" }]}>
                {statusCounts.normal}
              </Text>
              <Text style={[styles.summaryLabel, { color: "#4CAF50" }]}>Optimal</Text>
            </View>
            <View style={[styles.summaryCard, { backgroundColor: Colors.warningBg }]}>
              <Text style={[styles.summaryNumber, { color: "#E65100" }]}>
                {statusCounts.high + statusCounts.low}
              </Text>
              <Text style={[styles.summaryLabel, { color: "#FF9800" }]}>Borderline</Text>
            </View>
            <View style={[styles.summaryCard, { backgroundColor: Colors.criticalBg }]}>
              <Text style={[styles.summaryNumber, { color: "#C62828" }]}>
                {statusCounts.critical}
              </Text>
              <Text style={[styles.summaryLabel, { color: "#EF5350" }]}>Critical</Text>
            </View>
          </View>

          {changeEventsList && changeEventsList.length > 0 && (
            <View style={styles.updatesCard}>
              <View style={styles.updatesHeader}>
                <Ionicons name="flash" size={15} color="#FF9800" />
                <Text style={styles.updatesTitle}>Updates</Text>
              </View>
              {changeEventsList.slice(0, 5).map((evt: any) => {
                const isPositive =
                  evt.eventType === "threshold_returned" ||
                  evt.eventType === "significant_decrease";
                const isNegative =
                  evt.eventType === "threshold_crossed_high" ||
                  evt.eventType === "threshold_crossed_low" ||
                  evt.eventType === "significant_increase";
                const iconName: "trending-up" | "trending-down" | "checkmark-circle" | "swap-horizontal" | "ellipse" =
                  evt.eventType === "threshold_returned"
                    ? "checkmark-circle"
                    : evt.eventType === "trend_reversal"
                      ? "swap-horizontal"
                      : evt.eventType === "significant_decrease" || evt.eventType === "threshold_crossed_low"
                        ? "trending-down"
                        : "trending-up";
                const iconColor = isPositive
                  ? Colors.statusGreen
                  : isNegative
                    ? "#FF9800"
                    : Colors.textTertiary;
                return (
                  <View key={evt.id} style={styles.eventRow}>
                    <Ionicons name={iconName} size={16} color={iconColor} style={{ marginRight: 10 }} />
                    <Text style={styles.eventText}>{evt.description}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {outOfRange.length > 0 && (
            <CollapsibleSection
              title="Needs Attention"
              count={outOfRange.length}
              defaultExpanded={true}
            >
              {outOfRange.slice(0, 5).map((r: any) => (
                <Pressable
                  key={r.id}
                  style={({ pressed }) => [styles.resultRow, pressed && { opacity: 0.7 }]}
                  onPress={() =>
                    router.push({
                      pathname: "/biomarker/[name]",
                      params: { name: r.biomarkerName },
                    })
                  }
                >
                  <View style={[styles.statusDot, { backgroundColor: getStatusColor(r.status) }]} />
                  <View style={styles.resultInfo}>
                    <Text style={styles.resultName}>{r.biomarkerName}</Text>
                    <Text style={styles.resultRange}>
                      {r.referenceMin != null && r.referenceMax != null
                        ? `Ref: ${r.referenceMin}-${r.referenceMax} ${r.unit}`
                        : r.referenceMax != null
                          ? `Ref: <${r.referenceMax} ${r.unit}`
                          : `Ref: >${r.referenceMin} ${r.unit}`}
                    </Text>
                  </View>
                  <View style={styles.resultValueContainer}>
                    <Text style={[styles.resultValue, { color: getStatusColor(r.status) }]}>
                      {r.value % 1 === 0 ? r.value : r.value.toFixed(1)}
                    </Text>
                    <Text style={styles.resultUnit}>{r.unit}</Text>
                  </View>
                  <Feather name="chevron-right" size={16} color={Colors.textTertiary} />
                </Pressable>
              ))}
            </CollapsibleSection>
          )}

          <CollapsibleSection
            title="Recent Tests"
            count={sessions?.length || 0}
            defaultExpanded={false}
          >
            {sessions?.slice(0, 5).map((s: any) => (
              <Pressable
                key={s.id}
                style={({ pressed }) => [styles.sessionRow, pressed && { opacity: 0.7 }]}
                onPress={() =>
                  router.push({ pathname: "/session/[id]", params: { id: s.id.toString() } })
                }
              >
                <View style={styles.sessionIcon}>
                  <Ionicons name="document-text" size={20} color={Colors.primary} />
                </View>
                <View style={styles.sessionInfo}>
                  <Text style={styles.sessionDate}>
                    {new Date(s.testDate).toLocaleDateString("en-US", {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </Text>
                  {s.labName && <Text style={styles.sessionLab}>{s.labName}</Text>}
                </View>
                <Feather name="chevron-right" size={16} color={Colors.textTertiary} />
              </Pressable>
            ))}
          </CollapsibleSection>

          <CollapsibleSection
            title="All Biomarkers"
            count={latestResults.length}
            defaultExpanded={false}
          >
            {groupedByCategory.map(([category, items]) => (
              <View key={category} style={styles.categoryGroup}>
                <View style={styles.categoryHeader}>
                  <Text style={styles.categoryTitle}>{category}</Text>
                  <Text style={styles.categoryCount}>{items.length}</Text>
                </View>
                {items.map((r: any) => {
                  const isDerived = r.isDerived === true || r.biomarkerCategory === "Derived Metrics";
                  const trend = trendMap.get(r.biomarkerName);
                  const trendIconName = trend?.trendClassification === "improving"
                    ? "trending-up"
                    : trend?.trendClassification === "worsening"
                      ? "trending-down"
                      : "remove";
                  const trendColor = trend?.trendClassification === "improving"
                    ? Colors.statusGreen
                    : trend?.trendClassification === "worsening"
                      ? Colors.statusRed
                      : Colors.textTertiary;
                  return (
                    <Pressable
                      key={r.id}
                      style={({ pressed }) => [styles.resultRow, pressed && { opacity: 0.7 }]}
                      onPress={() =>
                        router.push({
                          pathname: "/biomarker/[name]",
                          params: { name: r.biomarkerName },
                        })
                      }
                    >
                      <View style={[styles.statusDot, { backgroundColor: getStatusColor(r.status) }]} />
                      <View style={styles.resultInfo}>
                        <View style={styles.resultNameRow}>
                          <Text style={styles.resultName}>{r.biomarkerName}</Text>
                          {isDerived && (
                            <View style={styles.derivedBadge}>
                              <Text style={styles.derivedBadgeText}>Derived</Text>
                            </View>
                          )}
                        </View>
                      </View>
                      <View style={styles.resultValueContainer}>
                        <Text style={styles.resultValue}>
                          {r.value % 1 === 0 ? r.value : r.value.toFixed(1)}
                        </Text>
                        <Text style={styles.resultUnit}>{r.unit}</Text>
                      </View>
                      {trend && (
                        <Ionicons name={trendIconName} size={16} color={trendColor} style={{ marginRight: 4 }} />
                      )}
                      <Feather name="chevron-right" size={16} color={Colors.textTertiary} />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </CollapsibleSection>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  greeting: {
    fontSize: 28,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  addIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyState: {
    alignItems: "center",
    paddingHorizontal: 40,
    paddingTop: 60,
  },
  emptyIcon: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "600" as const,
    color: Colors.text,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 24,
  },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
  },
  addButtonText: {
    color: Colors.textInverse,
    fontSize: 16,
    fontWeight: "600" as const,
  },
  summaryCards: {
    flexDirection: "row",
    paddingHorizontal: 20,
    gap: 10,
    marginBottom: 16,
  },
  summaryCard: {
    flex: 1,
    borderRadius: 16,
    padding: 16,
    alignItems: "center",
  },
  summaryNumber: {
    fontSize: 28,
    fontWeight: "700" as const,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: "600" as const,
    marginTop: 4,
  },
  collapsibleCard: {
    marginHorizontal: 20,
    marginBottom: 12,
    backgroundColor: Colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    overflow: "hidden",
  },
  collapsibleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
  },
  collapsibleTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  countBadge: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    minWidth: 24,
    alignItems: "center",
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: Colors.textSecondary,
  },
  collapsibleContent: {
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  categoryGroup: {
    marginBottom: 8,
  },
  categoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  categoryTitle: {
    fontSize: 13,
    fontWeight: "600" as const,
    color: Colors.textSecondary,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
  },
  categoryCount: {
    fontSize: 12,
    color: Colors.textTertiary,
    fontWeight: "600" as const,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 12,
    padding: 12,
    marginBottom: 6,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 12,
  },
  resultInfo: {
    flex: 1,
  },
  resultNameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  derivedBadge: {
    backgroundColor: "#7C4DFF",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 8,
  },
  derivedBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "700" as const,
  },
  resultName: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: Colors.text,
  },
  resultRange: {
    fontSize: 11,
    color: Colors.textTertiary,
    marginTop: 2,
  },
  resultValueContainer: {
    alignItems: "flex-end",
    marginRight: 8,
  },
  resultValue: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  resultUnit: {
    fontSize: 10,
    color: Colors.textTertiary,
  },
  sessionRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 12,
    padding: 12,
    marginBottom: 6,
  },
  sessionIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  sessionInfo: {
    flex: 1,
  },
  sessionDate: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: Colors.text,
  },
  sessionLab: {
    fontSize: 11,
    color: Colors.textTertiary,
    marginTop: 2,
  },
  reportCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 20,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: Colors.primary + "30",
  },
  reportCardLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 12,
  },
  reportCardIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  reportCardText: {
    flex: 1,
  },
  reportCardTitle: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  reportCardSubtitle: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  reportError: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginHorizontal: 20,
    marginBottom: 12,
    backgroundColor: Colors.criticalBg,
    borderRadius: 10,
    padding: 10,
  },
  reportErrorText: {
    flex: 1,
    fontSize: 13,
    color: Colors.statusRed,
  },
  reportRetry: {
    fontSize: 13,
    fontWeight: "600" as const,
    color: Colors.primary,
  },
  vitalScoreCard: {
    backgroundColor: Colors.card,
    borderRadius: 20,
    padding: 18,
    marginHorizontal: 20,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: Colors.primary + "28",
    shadowColor: Colors.primary,
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  vitalScoreHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  vitalScoreIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  vitalScoreEyebrow: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: Colors.primary,
    textTransform: "uppercase" as const,
    letterSpacing: 0.7,
  },
  vitalScoreTitle: {
    fontSize: 17,
    fontWeight: "800" as const,
    color: Colors.text,
    marginTop: 1,
  },
  vitalScoreGradeBadge: {
    minWidth: 38,
    height: 32,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.surfaceElevated,
  },
  vitalScoreGrade: {
    fontSize: 16,
    fontWeight: "800" as const,
  },
  vitalScoreMainRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
  },
  vitalScoreNumber: {
    fontSize: 52,
    lineHeight: 58,
    fontWeight: "800" as const,
    letterSpacing: -1.5,
  },
  vitalScoreLabel: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: Colors.textSecondary,
    marginTop: -2,
  },
  momentumPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.surfaceElevated,
    marginTop: 8,
  },
  momentumText: {
    fontSize: 12,
    fontWeight: "800" as const,
  },
  vitalScoreDescription: {
    fontSize: 13,
    lineHeight: 19,
    color: Colors.textSecondary,
    marginTop: 10,
  },
  vitalScoreSkeleton: {
    height: 12,
    borderRadius: 999,
    backgroundColor: Colors.surfaceElevated,
    marginTop: 10,
    width: "88%",
  },
  systemMiniGrid: {
    gap: 10,
    marginTop: 16,
  },
  systemMiniItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  systemMiniLabel: {
    width: 128,
    fontSize: 12,
    fontWeight: "700" as const,
    color: Colors.textSecondary,
  },
  systemMiniBarTrack: {
    flex: 1,
    height: 7,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: Colors.surfaceElevated,
  },
  systemMiniBarFill: {
    height: "100%",
    borderRadius: 999,
  },
  systemMiniScore: {
    width: 32,
    textAlign: "right" as const,
    fontSize: 12,
    fontWeight: "800" as const,
    color: Colors.text,
  },
  opportunitySection: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
  },
  opportunityHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  opportunityHeaderText: {
    fontSize: 12,
    fontWeight: "800" as const,
    color: Colors.primary,
    textTransform: "uppercase" as const,
    letterSpacing: 0.6,
  },
  opportunityRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    gap: 10,
  },
  opportunityBullet: {
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: Colors.primary,
  },
  opportunityInfo: {
    flex: 1,
  },
  opportunityName: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  opportunityMeta: {
    fontSize: 11,
    color: Colors.textTertiary,
    marginTop: 2,
  },
  conditionsSection: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
  },
  conditionsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  conditionsHeaderText: {
    fontSize: 12,
    fontWeight: "800" as const,
    color: Colors.primary,
    textTransform: "uppercase" as const,
    letterSpacing: 0.6,
  },
  conditionsList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  conditionChip: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  conditionChipText: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: Colors.text,
  },
  storyCard: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.primary + "25",
  },
  storyHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  storyHeaderText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600" as const,
    color: Colors.primary,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
  },
  aiBadge: {
    backgroundColor: Colors.primary + "18",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  aiBadgeText: {
    fontSize: 10,
    fontWeight: "700" as const,
    color: Colors.primary,
    letterSpacing: 0.5,
  },
  storyText: {
    fontSize: 14,
    color: Colors.text,
    lineHeight: 21,
  },
  storyUnavailable: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
  },
  storyUnavailableText: {
    fontSize: 13,
    color: Colors.textTertiary,
    fontStyle: "italic" as const,
  },
  storyDisclaimer: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 5,
    marginTop: 8,
    backgroundColor: Colors.warningBg,
    borderRadius: 8,
    padding: 8,
  },
  storyDisclaimerText: {
    flex: 1,
    fontSize: 12,
    color: "#E65100",
    lineHeight: 17,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.cardBorder,
    marginBottom: 8,
    width: "100%",
  },
  timelineCard: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.primary + "25",
  },
  timelineHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 12,
  },
  timelineHeaderText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600" as const,
    color: Colors.primary,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
  },
  timelineEntry: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 12,
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 3,
    flexShrink: 0,
  },
  timelineEntryContent: {
    flex: 1,
  },
  timelineEntryDate: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: Colors.text,
    marginBottom: 2,
  },
  timelineEntryText: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  viewTimelineButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
    marginTop: 4,
  },
  viewTimelineText: {
    fontSize: 13,
    fontWeight: "600" as const,
    color: Colors.primary,
  },
  updatesCard: {
    backgroundColor: Colors.card,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginHorizontal: 20,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  updatesHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  updatesTitle: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: Colors.text,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
  },
  eventRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
  },
  eventText: {
    flex: 1,
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
});
