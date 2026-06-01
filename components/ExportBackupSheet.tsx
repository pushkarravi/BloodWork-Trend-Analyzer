import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  Modal,
  Pressable,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import * as Print from "expo-print";
import * as Haptics from "expo-haptics";
import { Feather, Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { getApiUrl } from "@/lib/query-client";
import { getToken } from "@/lib/auth-token";
import { queryClient } from "@/lib/query-client";

interface ExportBackupSheetProps {
  visible: boolean;
  onClose: () => void;
}

type LoadingKey = "json" | "csv" | "pdf" | "import" | null;

async function authedFetch(path: string, options?: RequestInit): Promise<Response> {
  const token = getToken();
  const url = new URL(path, getApiUrl()).toString();
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options?.headers ?? {}),
      Authorization: token ? `Bearer ${token}` : "",
    },
  });
  return res;
}

export default function ExportBackupSheet({ visible, onClose }: ExportBackupSheetProps) {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState<LoadingKey>(null);

  const handleExportJSON = async () => {
    try {
      setLoading("json");
      const res = await authedFetch("/api/export/json");
      if (!res.ok) throw new Error("Export failed");
      const json = await res.text();
      let parsed: any;
      try { parsed = JSON.parse(json); } catch { parsed = null; }
      if (!parsed?.userId || !parsed?.sessions?.length) {
        Alert.alert("Nothing to Export", "Sign in and add blood work results before exporting a backup.");
        return;
      }
      const filename = `vitaltrack-backup-${new Date().toISOString().split("T")[0]}.json`;
      const fileUri = (FileSystem.cacheDirectory ?? FileSystem.documentDirectory) + filename;
      await FileSystem.writeAsStringAsync(fileUri, json, { encoding: FileSystem.EncodingType.UTF8 });
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await Sharing.shareAsync(fileUri, { mimeType: "application/json", dialogTitle: "Save JSON Backup" });
    } catch (err: any) {
      Alert.alert("Export Failed", err.message || "Could not export data");
    } finally {
      setLoading(null);
    }
  };

  const handleExportCSV = async () => {
    try {
      setLoading("csv");
      const res = await authedFetch("/api/export/csv");
      if (!res.ok) throw new Error("Export failed");
      const csv = await res.text();
      const lines = csv.trim().split("\n");
      if (lines.length <= 1) {
        Alert.alert("Nothing to Export", "Sign in and add blood work results before exporting a spreadsheet.");
        return;
      }
      const filename = `vitaltrack-results-${new Date().toISOString().split("T")[0]}.csv`;
      const fileUri = (FileSystem.cacheDirectory ?? FileSystem.documentDirectory) + filename;
      await FileSystem.writeAsStringAsync(fileUri, csv, { encoding: FileSystem.EncodingType.UTF8 });
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await Sharing.shareAsync(fileUri, { mimeType: "text/csv", dialogTitle: "Save CSV Export" });
    } catch (err: any) {
      Alert.alert("Export Failed", err.message || "Could not export CSV");
    } finally {
      setLoading(null);
    }
  };

  const handleExportPDF = async () => {
    try {
      setLoading("pdf");
      const res = await authedFetch("/api/export/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error("Export failed");
      const html = await res.text();
      if (html.includes("No data available")) {
        Alert.alert("Nothing to Export", "Sign in and add blood work results before generating a PDF report.");
        return;
      }
      const { uri } = await Print.printToFileAsync({ html });
      const filename = `vitaltrack-report-${new Date().toISOString().split("T")[0]}.pdf`;
      const destUri = (FileSystem.cacheDirectory ?? FileSystem.documentDirectory) + filename;
      await FileSystem.moveAsync({ from: uri, to: destUri });
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await Sharing.shareAsync(destUri, { mimeType: "application/pdf", dialogTitle: "Save Health Report" });
    } catch (err: any) {
      Alert.alert("Export Failed", err.message || "Could not generate PDF");
    } finally {
      setLoading(null);
    }
  };

  const handleImport = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/json",
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;

      setLoading("import");
      const asset = result.assets[0];
      const content = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      let parsed: any;
      try {
        parsed = JSON.parse(content);
      } catch {
        throw new Error("File is not valid JSON");
      }

      if (!parsed.sessions || !Array.isArray(parsed.sessions)) {
        throw new Error("This file doesn't appear to be a VitalTrack backup");
      }

      const token = getToken();
      const url = new URL("/api/import/json", getApiUrl()).toString();
      const importRes = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : "",
        },
        body: JSON.stringify(parsed),
      });

      if (!importRes.ok) {
        const err = await importRes.json();
        throw new Error(err.error || "Import failed");
      }

      const summary = await importRes.json();
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      queryClient.invalidateQueries({ queryKey: ["/api/sessions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/results"] });
      queryClient.invalidateQueries({ queryKey: ["/api/trends"] });

      onClose();
      Alert.alert("Import Complete", summary.message);
    } catch (err: any) {
      Alert.alert("Import Failed", err.message || "Could not import backup");
    } finally {
      setLoading(null);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.overlay} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 24) }]}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.title}>Export & Backup</Text>
          <Pressable
            style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.7 }]}
            onPress={onClose}
            hitSlop={12}
          >
            <Feather name="x" size={20} color={Colors.textSecondary} />
          </Pressable>
        </View>

        <Text style={styles.sectionLabel}>Export Data</Text>

        <ActionRow
          icon="download"
          color="#1B5E3F"
          title="Export JSON"
          subtitle="Full backup — all sessions, results, trends & goals"
          loading={loading === "json"}
          disabled={loading !== null}
          onPress={handleExportJSON}
        />

        <ActionRow
          icon="file-text"
          color="#1565C0"
          title="Export CSV"
          subtitle="Flat spreadsheet — open in Excel or Numbers"
          loading={loading === "csv"}
          disabled={loading !== null}
          onPress={handleExportCSV}
        />

        <ActionRow
          icon="printer"
          color="#6A1B9A"
          title="Share PDF Report"
          subtitle="Printable summary with system scores & latest results"
          loading={loading === "pdf"}
          disabled={loading !== null}
          onPress={handleExportPDF}
        />

        <View style={styles.divider} />
        <Text style={styles.sectionLabel}>Restore</Text>

        <ActionRow
          icon="upload"
          color="#E65100"
          title="Import from Backup"
          subtitle="Restore sessions from a VitalTrack JSON backup file"
          loading={loading === "import"}
          disabled={loading !== null}
          onPress={handleImport}
        />

        <Text style={styles.footnote}>
          Imports merge with existing data — no sessions will be overwritten.
        </Text>
      </View>
    </Modal>
  );
}

function ActionRow({
  icon,
  color,
  title,
  subtitle,
  loading,
  disabled,
  onPress,
}: {
  icon: keyof typeof Feather.glyphMap;
  color: string;
  title: string;
  subtitle: string;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.actionRow,
        pressed && !disabled && { opacity: 0.75 },
        disabled && !loading && { opacity: 0.45 },
      ]}
      onPress={onPress}
      disabled={disabled}
    >
      <View style={[styles.actionIcon, { backgroundColor: color + "18" }]}>
        {loading ? (
          <ActivityIndicator size="small" color={color} />
        ) : (
          <Feather name={icon} size={20} color={color} />
        )}
      </View>
      <View style={styles.actionInfo}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionSubtitle}>{subtitle}</Text>
      </View>
      {!loading && (
        <Feather name="chevron-right" size={16} color={Colors.textTertiary} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 20,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.cardBorder,
    alignSelf: "center",
    marginBottom: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: "700" as const,
    color: Colors.text,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: Colors.textTertiary,
    textTransform: "uppercase" as const,
    letterSpacing: 0.8,
    marginBottom: 10,
    marginLeft: 4,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    gap: 14,
  },
  actionIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  actionInfo: {
    flex: 1,
  },
  actionTitle: {
    fontSize: 15,
    fontWeight: "600" as const,
    color: Colors.text,
    marginBottom: 2,
  },
  actionSubtitle: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.divider,
    marginVertical: 14,
  },
  footnote: {
    fontSize: 12,
    color: Colors.textTertiary,
    textAlign: "center" as const,
    marginTop: 12,
    lineHeight: 17,
  },
});
