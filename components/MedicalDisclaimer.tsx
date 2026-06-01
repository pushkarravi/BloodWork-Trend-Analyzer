import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export function MedicalDisclaimer() {
  return (
    <View style={styles.row}>
      <Ionicons name="information-circle-outline" size={12} color="#9CA3AF" />
      <Text style={styles.text}>
        Not medical advice. Always consult a licensed healthcare provider.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
    marginTop: 8,
  },
  text: {
    flex: 1,
    fontSize: 11,
    color: "#9CA3AF",
    fontStyle: "italic" as const,
    lineHeight: 15,
  },
});
