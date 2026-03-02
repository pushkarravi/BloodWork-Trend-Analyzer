import React from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  ActivityIndicator,
  Pressable,
  Platform,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { StatusBadge, getStatusColor } from "@/components/StatusBadge";
import { TrendChart } from "@/components/TrendChart";
import { getBiomarkerByName } from "@/constants/biomarkers";

export default function BiomarkerDetailScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const insets = useSafeAreaInsets();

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

  const biomarkerRef = getBiomarkerByName(name || "");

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
        <Text style={styles.sectionTitle}>Trend</Text>
        <TrendChart
          data={chartData}
          referenceMin={latest?.referenceMin ?? biomarkerRef?.referenceMin}
          referenceMax={latest?.referenceMax ?? biomarkerRef?.referenceMax}
          unit={latest?.unit || biomarkerRef?.unit}
        />
        {(latest?.referenceMin != null || latest?.referenceMax != null) && (
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: Colors.chartRangeGreen }]} />
            <Text style={styles.legendText}>
              Reference range: {latest?.referenceMin ?? "?"} - {latest?.referenceMax ?? "?"} {latest?.unit}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>History</Text>
        {sortedResults.length === 0 ? (
          <Text style={styles.emptyText}>No records found</Text>
        ) : (
          [...sortedResults].reverse().map((r, i) => (
            <View key={r.id || i} style={styles.historyRow}>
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
});
