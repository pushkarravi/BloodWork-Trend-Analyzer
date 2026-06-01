import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Alert,
  ActivityIndicator,
  ScrollView,
  Switch,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import ExportBackupSheet from "@/components/ExportBackupSheet";
import {
  getAutoBackupSettings,
  saveAutoBackupSettings,
  registerBackgroundBackup,
  unregisterBackgroundBackup,
  formatLastBackupDate,
  type AutoBackupSettings,
} from "@/lib/auto-backup";

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { user, logout, deleteAccount } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const [backupSheetVisible, setBackupSheetVisible] = useState(false);
  const [backupSettings, setBackupSettings] = useState<AutoBackupSettings>({
    enabled: false,
    frequency: "weekly",
    lastBackupAt: null,
  });

  useEffect(() => {
    getAutoBackupSettings().then(setBackupSettings);
  }, []);

  const refreshBackupSettings = useCallback(async () => {
    const s = await getAutoBackupSettings();
    setBackupSettings(s);
  }, []);

  const handleToggleAutoBackup = useCallback(async (value: boolean) => {
    const next = { ...backupSettings, enabled: value };
    setBackupSettings(next);
    await saveAutoBackupSettings(next);
    if (value) {
      await registerBackgroundBackup();
    } else {
      await unregisterBackgroundBackup();
    }
  }, [backupSettings]);

  const handleOpenBackupSheet = useCallback(() => {
    setBackupSheetVisible(true);
  }, []);

  const handleCloseBackupSheet = useCallback(async () => {
    setBackupSheetVisible(false);
    await refreshBackupSettings();
  }, [refreshBackupSettings]);

  const handleLogout = () => {
    Alert.alert(
      "Sign Out",
      "Are you sure you want to sign out?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sign Out", style: "destructive", onPress: logout },
      ],
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account",
      "This will permanently delete your account and all your health data. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Permanently",
          style: "destructive",
          onPress: async () => {
            try {
              setDeleting(true);
              await deleteAccount();
            } catch (err: any) {
              Alert.alert("Error", err.message || "Failed to delete account. Please try again.");
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  const backupSubtitle = backupSettings.enabled
    ? `${backupSettings.frequency === "weekly" ? "Weekly" : "Monthly"} · Last: ${formatLastBackupDate(backupSettings.lastBackupAt)}`
    : "Off";

  return (
    <>
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
      >
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <View style={styles.rowIcon}>
                <Ionicons name="person-circle-outline" size={22} color={Colors.primary} />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.rowLabel}>Email</Text>
                <Text style={styles.rowValue}>{user?.email ?? "—"}</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Backup</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <View style={[styles.rowIcon, { backgroundColor: Colors.secondary }]}>
                <Ionicons name="cloud-upload-outline" size={20} color={Colors.primary} />
              </View>
              <View style={styles.rowContent}>
                <Text style={[styles.rowLabel, { color: Colors.text, fontFamily: "Inter_500Medium" }]}>
                  Auto-Backup
                </Text>
                <Text style={styles.rowValue}>{backupSubtitle}</Text>
              </View>
              <Switch
                value={backupSettings.enabled}
                onValueChange={handleToggleAutoBackup}
                trackColor={{ false: Colors.border, true: Colors.primary }}
                thumbColor={Colors.surface}
                testID="settings-auto-backup-toggle"
              />
            </View>
            <View style={styles.separator} />
            <Pressable
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
              onPress={handleOpenBackupSheet}
              testID="open-backup-sheet-btn"
            >
              <View style={[styles.rowIcon, { backgroundColor: "#1B5E3F18" }]}>
                <Ionicons name="archive-outline" size={20} color={Colors.primary} />
              </View>
              <View style={styles.rowContent}>
                <Text style={[styles.rowLabel, { color: Colors.text, fontFamily: "Inter_500Medium" }]}>
                  Export & Restore
                </Text>
                <Text style={styles.rowValue}>JSON, CSV, PDF · Import backup</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
            </Pressable>
          </View>
          {backupSettings.enabled && (
            <Text style={styles.hint}>
              Backups are saved to your iPhone and visible in the Files app. When you open VitalTrack and a backup is due, you'll be prompted to also save to iCloud Drive.
            </Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Session</Text>
          <View style={styles.card}>
            <Pressable style={styles.row} onPress={handleLogout}>
              <View style={[styles.rowIcon, { backgroundColor: Colors.warningLight }]}>
                <Ionicons name="log-out-outline" size={20} color={Colors.warning} />
              </View>
              <View style={styles.rowContent}>
                <Text style={[styles.rowLabel, { color: Colors.text, fontFamily: "Inter_500Medium" }]}>
                  Sign Out
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
            </Pressable>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: Colors.critical }]}>Danger Zone</Text>
          <View style={[styles.card, { borderColor: Colors.criticalLight, borderWidth: 1 }]}>
            <Pressable
              style={styles.row}
              onPress={handleDeleteAccount}
              disabled={deleting}
            >
              <View style={[styles.rowIcon, { backgroundColor: Colors.criticalBg }]}>
                {deleting ? (
                  <ActivityIndicator size="small" color={Colors.critical} />
                ) : (
                  <Ionicons name="trash-outline" size={20} color={Colors.critical} />
                )}
              </View>
              <View style={styles.rowContent}>
                <Text style={[styles.rowLabel, { color: Colors.critical, fontFamily: "Inter_500Medium" }]}>
                  Delete Account
                </Text>
                <Text style={styles.rowValue}>Permanently removes all your data</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={Colors.critical} />
            </Pressable>
          </View>
          <Text style={styles.dangerNote}>
            Account deletion is immediate and irreversible. All sessions, results, and personal data will be permanently erased.
          </Text>
        </View>
      </ScrollView>

      <ExportBackupSheet
        visible={backupSheetVisible}
        onClose={handleCloseBackupSheet}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  section: {
    marginTop: 28,
    paddingHorizontal: 20,
  },
  sectionTitle: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    color: Colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  separator: {
    height: 1,
    backgroundColor: Colors.divider,
    marginLeft: 66,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: Colors.secondary,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  rowContent: {
    flex: 1,
  },
  rowLabel: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: Colors.textSecondary,
    marginBottom: 1,
  },
  rowValue: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: Colors.textTertiary,
  },
  hint: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: Colors.textTertiary,
    marginTop: 8,
    lineHeight: 16,
  },
  dangerNote: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: Colors.textTertiary,
    marginTop: 8,
    lineHeight: 16,
  },
});
