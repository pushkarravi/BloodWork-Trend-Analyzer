import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";

type ConfidenceLevel = "high" | "medium" | "low";

interface ConfidenceBadgeProps {
  level: ConfidenceLevel;
  reason?: string;
}

const CONFIG: Record<ConfidenceLevel, { label: string; color: string; bg: string }> = {
  high: { label: "High Confidence", color: "#2E7D32", bg: "#E8F5E9" },
  medium: { label: "Medium Confidence", color: "#E65100", bg: "#FFF3E0" },
  low: { label: "Low Confidence", color: "#C62828", bg: "#FFEBEE" },
};

export function ConfidenceBadge({ level, reason }: ConfidenceBadgeProps) {
  const cfg = CONFIG[level] ?? CONFIG.medium;
  return (
    <View style={styles.wrapper}>
      <View style={[styles.pill, { backgroundColor: cfg.bg }]}>
        <Ionicons name="shield-checkmark-outline" size={12} color={cfg.color} />
        <Text style={[styles.label, { color: cfg.color }]}>{cfg.label}</Text>
      </View>
      {reason ? (
        <Text style={styles.reason}>{reason}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 8,
    gap: 4,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 4,
  },
  label: {
    fontSize: 11,
    fontWeight: "600" as const,
  },
  reason: {
    fontSize: 11,
    color: "#6B7280",
    fontStyle: "italic" as const,
    lineHeight: 15,
  },
});
