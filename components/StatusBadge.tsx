import React from "react";
import { View, Text, StyleSheet } from "react-native";
import Colors from "@/constants/colors";

interface StatusBadgeProps {
  status: string;
  size?: "small" | "medium" | "large";
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string; dot: string }> = {
  normal: { label: "Optimal", bg: Colors.successBg, text: "#2E7D32", dot: Colors.statusGreen },
  high: { label: "High", bg: Colors.warningBg, text: "#E65100", dot: Colors.statusYellow },
  low: { label: "Low", bg: Colors.warningBg, text: "#E65100", dot: Colors.statusYellow },
  critical: { label: "Critical", bg: Colors.criticalBg, text: "#C62828", dot: Colors.statusRed },
};

export function StatusBadge({ status, size = "medium" }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.normal;
  const isSmall = size === "small";

  return (
    <View style={[styles.badge, { backgroundColor: config.bg }, isSmall && styles.badgeSmall]}>
      <View style={[styles.dot, { backgroundColor: config.dot }, isSmall && styles.dotSmall]} />
      <Text style={[styles.label, { color: config.text }, isSmall && styles.labelSmall]}>
        {config.label}
      </Text>
    </View>
  );
}

export function getStatusColor(status: string): string {
  switch (status) {
    case "normal": return Colors.statusGreen;
    case "high":
    case "low": return Colors.statusYellow;
    case "critical": return Colors.statusRed;
    default: return Colors.statusGreen;
  }
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    gap: 5,
  },
  badgeSmall: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  dotSmall: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  label: {
    fontSize: 12,
    fontWeight: "600" as const,
  },
  labelSmall: {
    fontSize: 10,
  },
});
