import React, { useMemo } from "react";
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  ActivityIndicator,
  Pressable,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Ionicons, Feather } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { MedicalDisclaimer } from "@/components/MedicalDisclaimer";

type Sentiment = "improving" | "worsening" | "mixed" | "stable";

interface NarrativeEntry {
  sessionId: number;
  sessionDate: string;
  narrativeText: string;
  sentiment: Sentiment;
  generatedAt: string;
}

const SENTIMENT_COLORS: Record<Sentiment, string> = {
  improving: "#2E7D32",
  worsening: "#C62828",
  mixed: "#E65100",
  stable: "#6B7280",
};

const SENTIMENT_BG: Record<Sentiment, string> = {
  improving: "#E8F5E9",
  worsening: "#FFEBEE",
  mixed: "#FFF3E0",
  stable: "#F3F4F6",
};

const SENTIMENT_LABELS: Record<Sentiment, string> = {
  improving: "Improving",
  worsening: "Needs Attention",
  mixed: "Mixed",
  stable: "Stable",
};

function SkeletonEntry() {
  return (
    <View style={styles.entryRow}>
      <View style={styles.dotColumn}>
        <View style={[styles.dot, { backgroundColor: Colors.cardBorder }]} />
        <View style={styles.line} />
      </View>
      <View style={[styles.entryCard, { marginBottom: 12 }]}>
        <View style={styles.skeletonDate} />
        <View style={styles.skeletonText} />
        <View style={[styles.skeletonText, { width: "75%" }]} />
      </View>
    </View>
  );
}

function NarrativeRow({
  item,
  isLast,
}: {
  item: NarrativeEntry;
  isLast: boolean;
}) {
  const sentiment = item.sentiment;
  const dotColor = SENTIMENT_COLORS[sentiment] ?? Colors.textTertiary;
  const bgColor = SENTIMENT_BG[sentiment] ?? "#F3F4F6";
  const label = SENTIMENT_LABELS[sentiment] ?? "Stable";

  const dateLabel = new Date(item.sessionDate).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  return (
    <View style={styles.entryRow}>
      <View style={styles.dotColumn}>
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
        {!isLast && <View style={styles.line} />}
      </View>
      <View style={[styles.entryCard, { marginBottom: isLast ? 0 : 12 }]}>
        <View style={styles.entryHeader}>
          <Text style={styles.entryDate}>{dateLabel}</Text>
          <View style={[styles.sentimentPill, { backgroundColor: bgColor }]}>
            <Text style={[styles.sentimentLabel, { color: dotColor }]}>{label}</Text>
          </View>
        </View>
        <Text style={styles.entryText}>{item.narrativeText}</Text>
      </View>
    </View>
  );
}

export default function HealthTimelineScreen() {
  const insets = useSafeAreaInsets();
  const webTopInset = Platform.OS === "web" ? 67 : 0;

  const { data: entries, isLoading, isError, refetch } = useQuery<NarrativeEntry[]>({
    queryKey: ["/api/timeline-narrative"],
    retry: 1,
  });

  const hasData = entries && entries.length > 0;

  const renderItem = ({ item, index }: { item: NarrativeEntry; index: number }) => (
    <NarrativeRow item={item} isLast={index === (entries?.length ?? 1) - 1} />
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top + webTopInset }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backButton, pressed && { opacity: 0.7 }]}
          hitSlop={8}
        >
          <Feather name="arrow-left" size={22} color={Colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.title}>Health Timeline</Text>
          <Text style={styles.subtitle}>Your story, session by session</Text>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.listContent}>
          <View style={styles.aiHeader}>
            <Ionicons name="time-outline" size={14} color={Colors.primary} />
            <Text style={styles.aiHeaderText}>AI-generated summaries</Text>
            <View style={styles.aiBadge}>
              <Text style={styles.aiBadgeText}>AI</Text>
            </View>
          </View>
          <SkeletonEntry />
          <SkeletonEntry />
          <SkeletonEntry />
        </View>
      ) : isError ? (
        <View style={styles.centered}>
          <Ionicons name="cloud-offline-outline" size={40} color={Colors.textTertiary} />
          <Text style={styles.errorText}>Could not load timeline</Text>
          <Pressable
            onPress={() => refetch()}
            style={styles.retryButton}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : !hasData ? (
        <View style={styles.centered}>
          <Ionicons name="time-outline" size={48} color={Colors.textTertiary} />
          <Text style={styles.emptyTitle}>No timeline yet</Text>
          <Text style={styles.emptySubtitle}>
            Add more blood test sessions to see your health narrative build over time.
          </Text>
        </View>
      ) : (
        <FlatList
          data={entries}
          keyExtractor={(item) => String(item.sessionId)}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Platform.OS === "web" ? 34 + 84 : 100 },
          ]}
          ListHeaderComponent={
            <View style={styles.listHeader}>
              <View style={styles.aiHeader}>
                <Ionicons name="time-outline" size={14} color={Colors.primary} />
                <Text style={styles.aiHeaderText}>AI-generated summaries</Text>
                <View style={styles.aiBadge}>
                  <Text style={styles.aiBadgeText}>AI</Text>
                </View>
              </View>
              <ConfidenceBadge
                level="medium"
                reason="Summaries are generated from your change events and system scores."
              />
              <MedicalDisclaimer />
              <View style={styles.divider} />
            </View>
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
    backgroundColor: Colors.background,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 40,
    gap: 12,
  },
  errorText: {
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: "center",
  },
  retryButton: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    backgroundColor: Colors.primary,
    borderRadius: 10,
  },
  retryText: {
    color: Colors.textInverse,
    fontWeight: "600" as const,
    fontSize: 14,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "600" as const,
    color: Colors.text,
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: "center",
    lineHeight: 20,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  listHeader: {
    marginBottom: 20,
  },
  aiHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
  },
  aiHeaderText: {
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
  divider: {
    height: 1,
    backgroundColor: Colors.cardBorder,
    marginTop: 16,
  },
  entryRow: {
    flexDirection: "row",
    gap: 14,
    marginBottom: 0,
  },
  dotColumn: {
    alignItems: "center",
    width: 16,
    paddingTop: 4,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    flexShrink: 0,
  },
  line: {
    flex: 1,
    width: 2,
    backgroundColor: Colors.cardBorder,
    marginTop: 4,
    minHeight: 20,
  },
  entryCard: {
    flex: 1,
    backgroundColor: Colors.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    marginBottom: 12,
  },
  entryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  entryDate: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  sentimentPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  sentimentLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
  },
  entryText: {
    fontSize: 14,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  skeletonDate: {
    height: 12,
    width: "40%",
    borderRadius: 6,
    backgroundColor: Colors.cardBorder,
    marginBottom: 8,
  },
  skeletonText: {
    height: 10,
    width: "100%",
    borderRadius: 5,
    backgroundColor: Colors.cardBorder,
    marginBottom: 6,
  },
});
