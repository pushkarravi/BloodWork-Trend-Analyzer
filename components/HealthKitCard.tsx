import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Modal,
  ActivityIndicator,
  Platform,
  ScrollView,
  Alert,
  Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import Colors from "@/constants/colors";
import { TrendChart } from "@/components/TrendChart";
import {
  requestHealthKitPermissions,
  isModuleAvailable,
  isHealthKitReady,
  getLatestWeight,
  getLatestRestingHR,
  getLastNightSleep,
  getTodayWalkingDistance,
  getMetricHistory,
  HKMetric,
  HKLatestValue,
  HKDataPoint,
} from "@/lib/healthkit";

interface TileData {
  metric: HKMetric;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  latest: HKLatestValue | null;
  loading: boolean;
}

interface SparklineModal {
  metric: HKMetric;
  label: string;
  unit: string;
  data: HKDataPoint[];
  loading: boolean;
}

export function HealthKitCard() {
  if (Platform.OS !== "ios") return null;
  return <HealthKitCardInner />;
}

const INITIAL_TILES: TileData[] = [
  { metric: "weight", label: "Weight", icon: "barbell-outline", iconColor: "#1B5E3F", latest: null, loading: true },
  { metric: "restingHR", label: "Resting HR", icon: "heart-outline", iconColor: "#EF5350", latest: null, loading: true },
  { metric: "sleep", label: "Sleep", icon: "moon-outline", iconColor: "#5C6BC0", latest: null, loading: true },
  { metric: "walkingDistance", label: "Walking", icon: "walk-outline", iconColor: "#FF9800", latest: null, loading: true },
];

const DEFAULT_UNITS: Record<HKMetric, string> = {
  weight: "lb",
  restingHR: "bpm",
  sleep: "hrs",
  walkingDistance: "mi",
};

function HealthKitCardInner() {
  const insets = useSafeAreaInsets();
  const [permitted, setPermitted] = useState<boolean | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [sparkline, setSparkline] = useState<SparklineModal | null>(null);
  const [tiles, setTiles] = useState<TileData[]>(INITIAL_TILES);

  const moduleAvailable = isModuleAvailable();

  const setNotConnectedTiles = useCallback(() => {
    setTiles((prev) =>
      prev.map((t) => ({
        ...t,
        loading: false,
        latest: {
          value: null,
          unit: t.latest?.unit ?? DEFAULT_UNITS[t.metric],
          date: null,
          available: false,
        },
      }))
    );
  }, []);

  const loadAll = useCallback(async () => {
    const [w, hr, sl, wd] = await Promise.all([
      getLatestWeight(),
      getLatestRestingHR(),
      getLastNightSleep(),
      getTodayWalkingDistance(),
    ]);
    setTiles((prev) =>
      prev.map((t) => {
        if (t.metric === "weight") return { ...t, latest: w, loading: false };
        if (t.metric === "restingHR") return { ...t, latest: hr, loading: false };
        if (t.metric === "sleep") return { ...t, latest: sl, loading: false };
        if (t.metric === "walkingDistance") return { ...t, latest: wd, loading: false };
        return t;
      })
    );
  }, []);

  const reconnect = useCallback(async () => {
    setConnecting(true);
    setTiles((prev) => prev.map((t) => ({ ...t, loading: true })));
    const granted = await requestHealthKitPermissions();
    setPermitted(granted);
    setConnecting(false);
    if (granted) {
      await loadAll();
    } else {
      setNotConnectedTiles();
      Alert.alert(
        "Health Access Required",
        "To connect Apple Health, go to Settings → Privacy & Security → Health → VitalTrack and enable Read access.",
        [
          {
            text: "Open Settings",
            onPress: () => Linking.openURL("app-settings:"),
          },
          { text: "Cancel", style: "cancel" },
        ]
      );
    }
  }, [loadAll, setNotConnectedTiles]);

  useFocusEffect(
    useCallback(() => {
      if (!moduleAvailable) return;
      let active = true;
      (async () => {
        if (isHealthKitReady()) {
          // Already granted — just refresh data, no need to re-request permissions
          setTiles((prev) => prev.map((t) => ({ ...t, loading: true })));
          if (active) await loadAll();
        } else {
          // Not yet connected — show Connect button, don't auto-prompt
          setNotConnectedTiles();
          setPermitted(false);
        }
      })();
      return () => { active = false; };
    }, [moduleAvailable, loadAll, setNotConnectedTiles])
  );

  const openSparkline = useCallback(async (tile: TileData) => {
    if (!tile.latest?.available) return;
    const label = tile.label;
    const unit = tile.latest.unit;
    setSparkline({ metric: tile.metric, label, unit, data: [], loading: true });
    const data = await getMetricHistory(tile.metric, 30);
    setSparkline({ metric: tile.metric, label, unit, data, loading: false });
  }, []);

  const formatValue = (tile: TileData): string => {
    if (!tile.latest || tile.latest.value === null) return "—";
    if (tile.metric === "sleep") {
      const h = Math.floor(tile.latest.value);
      const m = Math.round((tile.latest.value - h) * 60);
      return `${h}h ${m}m`;
    }
    return String(tile.latest.value);
  };

  const formatDate = (dateStr: string | null): string => {
    if (!dateStr) return "";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    } catch {
      return dateStr.slice(0, 10);
    }
  };

  // Expo Go / simulator: native module not available
  if (!moduleAvailable) {
    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderLeft}>
            <Ionicons name="heart-circle-outline" size={16} color={Colors.primary} />
            <Text style={styles.cardHeaderText}>Apple Health</Text>
          </View>
        </View>
        <View style={styles.unavailableRow}>
          <Ionicons name="phone-portrait-outline" size={15} color={Colors.textTertiary} />
          <Text style={styles.unavailableText}>Open on your iPhone to connect Apple Health</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardHeaderLeft}>
          <Ionicons name="heart-circle-outline" size={16} color={Colors.primary} />
          <Text style={styles.cardHeaderText}>Apple Health</Text>
        </View>
        {permitted === false && !connecting && (
          <Pressable
            style={({ pressed }) => [styles.headerConnectBtn, pressed && { opacity: 0.75 }]}
            onPress={reconnect}
          >
            <Text style={styles.headerConnectBtnText}>Connect</Text>
          </Pressable>
        )}
        {connecting && (
          <ActivityIndicator size="small" color={Colors.primary} />
        )}
      </View>

      <View style={styles.tilesGrid}>
        {tiles.map((tile) => {
          const hasData = tile.latest?.available && tile.latest.value !== null;

          return (
            <Pressable
              key={tile.metric}
              style={({ pressed }) => [
                styles.tile,
                pressed && hasData && { opacity: 0.75 },
              ]}
              onPress={hasData ? () => openSparkline(tile) : undefined}
              disabled={!hasData}
            >
              <View style={[styles.tileIconWrap, { backgroundColor: tile.iconColor + "18" }]}>
                <Ionicons name={tile.icon} size={18} color={tile.iconColor} />
              </View>
              <Text style={styles.tileLabel}>{tile.label}</Text>
              {tile.loading ? (
                <ActivityIndicator size="small" color={Colors.textTertiary} style={{ marginTop: 6 }} />
              ) : hasData ? (
                <>
                  <Text style={styles.tileValue}>{formatValue(tile)}</Text>
                  <Text style={styles.tileUnit}>{tile.metric !== "sleep" ? tile.latest!.unit : ""}</Text>
                  {tile.latest?.date && (
                    <Text style={styles.tileDate}>{formatDate(tile.latest.date)}</Text>
                  )}
                  <Ionicons name="chevron-forward" size={10} color={Colors.textTertiary} style={{ marginTop: 2 }} />
                </>
              ) : (
                <Text style={styles.tileNA}>—</Text>
              )}
            </Pressable>
          );
        })}
      </View>

      <Modal
        visible={!!sparkline}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSparkline(null)}
      >
        <View style={[styles.modalContainer, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {sparkline?.label} — Last 30 Days
            </Text>
            <Pressable onPress={() => setSparkline(null)} style={styles.modalClose}>
              <Ionicons name="close" size={22} color={Colors.text} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 20 }}>
            {sparkline?.loading ? (
              <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 60 }} />
            ) : sparkline?.data && sparkline.data.length > 0 ? (
              <>
                <TrendChart
                  data={sparkline.data}
                  unit={sparkline.unit}
                  height={220}
                />
                <Text style={styles.modalUnit}>Unit: {sparkline.unit}</Text>
              </>
            ) : (
              <View style={styles.modalEmpty}>
                <Ionicons name="bar-chart-outline" size={40} color={Colors.textTertiary} />
                <Text style={styles.modalEmptyText}>No data for the last 30 days</Text>
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    marginHorizontal: 20,
    marginBottom: 16,
    overflow: "hidden",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  cardHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  cardHeaderText: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: Colors.primary,
    textTransform: "uppercase" as const,
    letterSpacing: 0.5,
  },
  headerConnectBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  headerConnectBtnText: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: Colors.textInverse,
  },
  tilesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 12,
    paddingBottom: 14,
    gap: 8,
  },
  tile: {
    width: "47%",
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 12,
    padding: 12,
    alignItems: "flex-start",
  },
  tileIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  tileLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
    color: Colors.textSecondary,
    textTransform: "uppercase" as const,
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  tileValue: {
    fontSize: 22,
    fontWeight: "700" as const,
    color: Colors.text,
    marginTop: 2,
  },
  tileUnit: {
    fontSize: 11,
    color: Colors.textTertiary,
    marginTop: 1,
  },
  tileDate: {
    fontSize: 10,
    color: Colors.textTertiary,
    marginTop: 2,
  },
  tileNA: {
    fontSize: 18,
    color: Colors.textTertiary,
    marginTop: 6,
    fontWeight: "300" as const,
  },
  unavailableRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  unavailableText: {
    fontSize: 13,
    color: Colors.textTertiary,
    flex: 1,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700" as const,
    color: Colors.text,
    flex: 1,
  },
  modalClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 12,
  },
  modalUnit: {
    fontSize: 12,
    color: Colors.textTertiary,
    marginTop: 8,
    paddingHorizontal: 4,
  },
  modalEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 80,
    gap: 12,
  },
  modalEmptyText: {
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: "center",
  },
});
