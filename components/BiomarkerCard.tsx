import React from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { Feather } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { StatusBadge, getStatusColor } from "./StatusBadge";

interface BiomarkerCardProps {
  name: string;
  value: number;
  unit: string;
  status: string;
  referenceMin?: number | null;
  referenceMax?: number | null;
  testDate?: string;
  onPress?: () => void;
}

export function BiomarkerCard({
  name,
  value,
  unit,
  status,
  referenceMin,
  referenceMax,
  testDate,
  onPress,
}: BiomarkerCardProps) {
  const statusColor = getStatusColor(status);

  const rangeText =
    referenceMin != null && referenceMax != null
      ? `${referenceMin} - ${referenceMax} ${unit}`
      : referenceMin != null
        ? `> ${referenceMin} ${unit}`
        : referenceMax != null
          ? `< ${referenceMax} ${unit}`
          : "";

  let fillPercent = 50;
  if (referenceMin != null && referenceMax != null) {
    const range = referenceMax - referenceMin;
    fillPercent = Math.max(0, Math.min(100, ((value - referenceMin) / range) * 100));
  }

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={onPress}
      testID={`biomarker-card-${name}`}
    >
      <View style={styles.topRow}>
        <View style={styles.nameContainer}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          {testDate && (
            <Text style={styles.date}>
              {new Date(testDate).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
            </Text>
          )}
        </View>
        <StatusBadge status={status} size="small" />
      </View>

      <View style={styles.valueRow}>
        <Text style={[styles.value, { color: statusColor }]}>
          {value % 1 === 0 ? value.toString() : value.toFixed(1)}
        </Text>
        <Text style={styles.unit}>{unit}</Text>
      </View>

      {rangeText ? (
        <>
          <View style={styles.rangeBar}>
            <View style={styles.rangeTrack}>
              <View
                style={[
                  styles.rangeFill,
                  {
                    width: `${Math.max(2, Math.min(98, fillPercent))}%`,
                    backgroundColor: statusColor,
                  },
                ]}
              />
            </View>
          </View>
          <Text style={styles.rangeText}>Ref: {rangeText}</Text>
        </>
      ) : null}

      {onPress && (
        <View style={styles.chevron}>
          <Feather name="chevron-right" size={16} color={Colors.textTertiary} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  topRow: {
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    alignItems: "flex-start" as const,
    marginBottom: 8,
  },
  nameContainer: {
    flex: 1,
    marginRight: 8,
  },
  name: {
    fontSize: 15,
    fontWeight: "600" as const,
    color: Colors.text,
  },
  date: {
    fontSize: 12,
    color: Colors.textTertiary,
    marginTop: 2,
  },
  valueRow: {
    flexDirection: "row" as const,
    alignItems: "baseline" as const,
    gap: 4,
    marginBottom: 10,
  },
  value: {
    fontSize: 28,
    fontWeight: "700" as const,
  },
  unit: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: "500" as const,
  },
  rangeBar: {
    marginBottom: 6,
  },
  rangeTrack: {
    height: 4,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 2,
    overflow: "hidden" as const,
  },
  rangeFill: {
    height: 4,
    borderRadius: 2,
  },
  rangeText: {
    fontSize: 11,
    color: Colors.textTertiary,
  },
  chevron: {
    position: "absolute" as const,
    right: 16,
    top: "50%",
  },
});
