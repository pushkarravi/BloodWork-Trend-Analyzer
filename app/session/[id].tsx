import React from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Colors from "@/constants/colors";
import { StatusBadge, getStatusColor } from "@/components/StatusBadge";
import { apiRequest, queryClient } from "@/lib/query-client";

export default function SessionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();

  const { data: session, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ["/api/sessions", id],
    enabled: !!id,
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/sessions/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/results"] });
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    },
  });

  const handleDelete = () => {
    Alert.alert(
      "Delete Test Session",
      "This will permanently remove all results from this test. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => deleteMutation.mutate() },
      ],
    );
  };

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
        <Text style={{ fontSize: 16, color: Colors.textSecondary, marginTop: 12 }}>Failed to load session</Text>
        <Pressable
          onPress={() => refetch()}
          style={{ marginTop: 16, paddingHorizontal: 24, paddingVertical: 12, backgroundColor: Colors.primary, borderRadius: 12 }}
        >
          <Text style={{ color: Colors.textInverse, fontWeight: "600" as const }}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (!session) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.errorText}>Session not found</Text>
      </View>
    );
  }

  const results = session.results || [];
  const grouped = results.reduce((acc: Record<string, any[]>, r: any) => {
    if (!acc[r.biomarkerCategory]) acc[r.biomarkerCategory] = [];
    acc[r.biomarkerCategory].push(r);
    return acc;
  }, {});

  const statusCounts = {
    normal: results.filter((r: any) => r.status === "normal").length,
    borderline: results.filter((r: any) => r.status === "high" || r.status === "low").length,
    critical: results.filter((r: any) => r.status === "critical").length,
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 20,
      }}
    >
      <View style={styles.sessionHeader}>
        <Text style={styles.dateText}>
          {new Date(session.testDate).toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          })}
        </Text>
        {session.labName && <Text style={styles.labText}>{session.labName}</Text>}
        <Text style={styles.countText}>{results.length} biomarkers tested</Text>
      </View>

      <View style={styles.statusSummary}>
        <View style={[styles.statusCard, { backgroundColor: Colors.successBg }]}>
          <Text style={[styles.statusNumber, { color: "#2E7D32" }]}>{statusCounts.normal}</Text>
          <Text style={[styles.statusLabel, { color: "#4CAF50" }]}>Optimal</Text>
        </View>
        <View style={[styles.statusCard, { backgroundColor: Colors.warningBg }]}>
          <Text style={[styles.statusNumber, { color: "#E65100" }]}>{statusCounts.borderline}</Text>
          <Text style={[styles.statusLabel, { color: "#FF9800" }]}>Borderline</Text>
        </View>
        <View style={[styles.statusCard, { backgroundColor: Colors.criticalBg }]}>
          <Text style={[styles.statusNumber, { color: "#C62828" }]}>{statusCounts.critical}</Text>
          <Text style={[styles.statusLabel, { color: "#EF5350" }]}>Critical</Text>
        </View>
      </View>

      {Object.entries(grouped).map(([category, items]) => (
        <View key={category} style={styles.categorySection}>
          <Text style={styles.categoryTitle}>{category}</Text>
          {(items as any[]).map((r: any) => (
            <Pressable
              key={r.id}
              style={({ pressed }) => [styles.resultRow, pressed && { opacity: 0.7 }]}
              onPress={() => router.push({ pathname: "/biomarker/[name]", params: { name: r.biomarkerName } })}
            >
              <View style={[styles.statusDot, { backgroundColor: getStatusColor(r.status) }]} />
              <View style={styles.resultInfo}>
                <Text style={styles.resultName}>{r.biomarkerName}</Text>
                <Text style={styles.refRange}>
                  {r.referenceMin != null && r.referenceMax != null
                    ? `Ref: ${r.referenceMin} - ${r.referenceMax} ${r.unit}`
                    : r.referenceMax != null
                      ? `Ref: < ${r.referenceMax} ${r.unit}`
                      : r.referenceMin != null
                        ? `Ref: > ${r.referenceMin} ${r.unit}`
                        : ""}
                </Text>
              </View>
              <View style={styles.valueContainer}>
                <Text style={[styles.valueText, { color: getStatusColor(r.status) }]}>
                  {r.value % 1 === 0 ? r.value : r.value.toFixed(1)}
                </Text>
                <Text style={styles.unitText}>{r.unit}</Text>
              </View>
              <StatusBadge status={r.status} size="small" />
            </Pressable>
          ))}
        </View>
      ))}

      <Pressable
        style={({ pressed }) => [styles.deleteButton, pressed && { opacity: 0.7 }]}
        onPress={handleDelete}
      >
        <Feather name="trash-2" size={16} color={Colors.statusRed} />
        <Text style={styles.deleteText}>Delete Test Session</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: Colors.background },
  errorText: { fontSize: 16, color: Colors.textTertiary },
  sessionHeader: {
    backgroundColor: Colors.card, padding: 20,
    borderBottomWidth: 1, borderBottomColor: Colors.cardBorder,
  },
  dateText: { fontSize: 20, fontWeight: "700" as const, color: Colors.text },
  labText: { fontSize: 14, color: Colors.textSecondary, marginTop: 4 },
  countText: { fontSize: 13, color: Colors.textTertiary, marginTop: 4 },
  statusSummary: { flexDirection: "row", paddingHorizontal: 20, gap: 10, marginVertical: 20 },
  statusCard: { flex: 1, borderRadius: 14, padding: 14, alignItems: "center" },
  statusNumber: { fontSize: 24, fontWeight: "700" as const },
  statusLabel: { fontSize: 11, fontWeight: "600" as const, marginTop: 2 },
  categorySection: { paddingHorizontal: 20, marginBottom: 20 },
  categoryTitle: { fontSize: 16, fontWeight: "700" as const, color: Colors.textSecondary, marginBottom: 10 },
  resultRow: {
    flexDirection: "row", alignItems: "center", backgroundColor: Colors.card,
    borderRadius: 14, padding: 12, marginBottom: 8,
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 10 },
  resultInfo: { flex: 1 },
  resultName: { fontSize: 14, fontWeight: "600" as const, color: Colors.text },
  refRange: { fontSize: 11, color: Colors.textTertiary, marginTop: 2 },
  valueContainer: { alignItems: "flex-end", marginRight: 8 },
  valueText: { fontSize: 15, fontWeight: "700" as const },
  unitText: { fontSize: 10, color: Colors.textTertiary },
  deleteButton: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    paddingVertical: 14, marginHorizontal: 20, marginTop: 12, marginBottom: 20,
    gap: 6, borderRadius: 14, backgroundColor: Colors.criticalBg,
  },
  deleteText: { fontSize: 14, fontWeight: "600" as const, color: Colors.statusRed },
});
