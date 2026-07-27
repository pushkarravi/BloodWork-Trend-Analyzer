import React, { useState, useMemo } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Feather, Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { getStatusColor } from "@/components/StatusBadge";
import { useAuth } from "@/context/AuthContext";

type SortMode = "date" | "name" | "status";
type FilterStatus = "all" | "normal" | "attention" | "critical";

export default function TimelineScreen() {
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === "web" ? 67 : 0;
  const { isAuthenticated } = useAuth();

  const [sortMode, setSortMode] = useState<SortMode>("date");
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("all");

  const { data: results, isLoading, isError, refetch, isRefetching } = useQuery<any[]>({
    queryKey: ["/api/results"],
    enabled: isAuthenticated,
  });

  const { data: sessions = [] } = useQuery<any[]>({
    queryKey: ["/api/sessions"],
    enabled: isAuthenticated,
  });

  const tagsByDate = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const s of sessions) {
      if (!s.tags?.length) continue;
      const key = new Date(s.testDate).toLocaleDateString("en-US", {
        month: "long", day: "numeric", year: "numeric",
      });
      map[key] = [...(map[key] ?? []), ...s.tags];
    }
    return map;
  }, [sessions]);

  const filtered = useMemo(() => {
    if (!results) return [];
    let items = [...results];

    if (filterStatus === "normal") items = items.filter((r) => r.status === "normal");
    else if (filterStatus === "attention") items = items.filter((r) => r.status === "high" || r.status === "low");
    else if (filterStatus === "critical") items = items.filter((r) => r.status === "critical");

    if (sortMode === "name") items.sort((a, b) => a.biomarkerName.localeCompare(b.biomarkerName));
    else if (sortMode === "status") {
      const order: Record<string, number> = { critical: 0, high: 1, low: 2, normal: 3 };
      items.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
    }

    return items;
  }, [results, sortMode, filterStatus]);

  const grouped = useMemo(() => {
    if (sortMode !== "date") return null;
    const groups: Record<string, any[]> = {};
    for (const r of filtered) {
      const key = new Date(r.testDate).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      });
      if (!groups[key]) groups[key] = [];
      groups[key].push(r);
    }
    return groups;
  }, [filtered, sortMode]);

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
        <Text style={{ fontSize: 16, color: Colors.textSecondary, marginTop: 12 }}>Failed to load results</Text>
        <Pressable
          onPress={() => refetch()}
          style={{ marginTop: 16, paddingHorizontal: 24, paddingVertical: 12, backgroundColor: Colors.primary, borderRadius: 12 }}
        >
          <Text style={{ color: Colors.textInverse, fontWeight: "600" as const }}>Retry</Text>
        </Pressable>
      </View>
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
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={Colors.primary} />}
    >
      <View style={styles.header}>
        <Text style={styles.title}>Timeline</Text>
        <Text style={styles.subtitle}>{filtered.length} results</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersRow} contentContainerStyle={styles.filtersContent}>
        {(["all", "attention", "critical", "normal"] as FilterStatus[]).map((f) => (
          <Pressable
            key={f}
            style={[styles.filterChip, filterStatus === f && styles.filterChipActive]}
            onPress={() => setFilterStatus(f)}
          >
            <Text style={[styles.filterText, filterStatus === f && styles.filterTextActive]}>
              {f === "all" ? "All" : f === "attention" ? "Borderline" : f.charAt(0).toUpperCase() + f.slice(1)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.sortRow}>
        {(["date", "name", "status"] as SortMode[]).map((s) => (
          <Pressable
            key={s}
            style={[styles.sortChip, sortMode === s && styles.sortChipActive]}
            onPress={() => setSortMode(s)}
          >
            <Feather
              name={s === "date" ? "calendar" : s === "name" ? "type" : "bar-chart-2"}
              size={14}
              color={sortMode === s ? Colors.primary : Colors.textTertiary}
            />
            <Text style={[styles.sortText, sortMode === s && styles.sortTextActive]}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>

      {filtered.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="flask-outline" size={48} color={Colors.textTertiary} />
          <Text style={styles.emptyText}>No results found</Text>
        </View>
      ) : grouped ? (
        Object.entries(grouped).map(([date, items]) => (
          <View key={date} style={styles.section}>
            <View style={styles.dateHeaderRow}>
              <View style={styles.dateHeader}>
                <View style={styles.dateDot} />
                <Text style={styles.dateLabel}>{date}</Text>
              </View>
              {tagsByDate[date]?.length > 0 && (
                <View style={styles.sessionTagsRow}>
                  {tagsByDate[date].map((t: string) => (
                    <View key={t} style={styles.sessionTag}>
                      <Text style={styles.sessionTagText}>{t}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
            {items.map((r: any) => (
              <Pressable
                key={r.id}
                style={({ pressed }) => [styles.resultRow, pressed && { opacity: 0.7 }]}
                onPress={() => router.push({ pathname: "/biomarker/[name]", params: { name: r.biomarkerName } })}
              >
                <View style={[styles.statusDot, { backgroundColor: getStatusColor(r.status) }]} />
                <View style={styles.resultInfo}>
                  <Text style={styles.resultName}>{r.biomarkerName}</Text>
                  <Text style={styles.resultCategory}>{r.biomarkerCategory}</Text>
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
          </View>
        ))
      ) : (
        <View style={styles.flatList}>
          {filtered.map((r: any) => (
            <Pressable
              key={r.id}
              style={({ pressed }) => [styles.resultRow, pressed && { opacity: 0.7 }]}
              onPress={() => router.push({ pathname: "/biomarker/[name]", params: { name: r.biomarkerName } })}
            >
              <View style={[styles.statusDot, { backgroundColor: getStatusColor(r.status) }]} />
              <View style={styles.resultInfo}>
                <Text style={styles.resultName}>{r.biomarkerName}</Text>
                <Text style={styles.resultCategory}>{r.biomarkerCategory}</Text>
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
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: Colors.background },
  header: { paddingHorizontal: 20, marginBottom: 16 },
  title: { fontSize: 28, fontWeight: "700" as const, color: Colors.text },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginTop: 2 },
  filtersRow: { marginBottom: 12, maxHeight: 40 },
  filtersContent: { paddingHorizontal: 20, gap: 8 },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: Colors.surfaceElevated,
  },
  filterChipActive: { backgroundColor: Colors.primary },
  filterText: { fontSize: 13, fontWeight: "600" as const, color: Colors.textSecondary },
  filterTextActive: { color: Colors.textInverse },
  sortRow: {
    flexDirection: "row",
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 20,
  },
  sortChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Colors.surfaceElevated,
  },
  sortChipActive: { backgroundColor: Colors.secondary },
  sortText: { fontSize: 12, fontWeight: "500" as const, color: Colors.textTertiary },
  sortTextActive: { color: Colors.primary },
  emptyState: { alignItems: "center", paddingTop: 60, gap: 12 },
  emptyText: { fontSize: 16, color: Colors.textTertiary },
  section: { paddingHorizontal: 20, marginBottom: 16 },
  dateHeaderRow: { marginBottom: 10 },
  dateHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  dateDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.primary },
  dateLabel: { fontSize: 14, fontWeight: "600" as const, color: Colors.textSecondary },
  sessionTagsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6, paddingLeft: 16 },
  sessionTag: {
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10,
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.primary + "33",
  },
  sessionTagText: { fontSize: 11, fontWeight: "600" as const, color: Colors.primary },
  flatList: { paddingHorizontal: 20 },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.card,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginRight: 12 },
  resultInfo: { flex: 1 },
  resultName: { fontSize: 15, fontWeight: "600" as const, color: Colors.text },
  resultCategory: { fontSize: 12, color: Colors.textTertiary, marginTop: 2 },
  resultValueContainer: { alignItems: "flex-end", marginRight: 8 },
  resultValue: { fontSize: 16, fontWeight: "700" as const, color: Colors.text },
  resultUnit: { fontSize: 11, color: Colors.textTertiary },
});
