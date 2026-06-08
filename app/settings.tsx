import React, { useState, useEffect, useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { apiRequest } from "@/lib/query-client";
import {
  getAutoBackupSettings,
  saveAutoBackupSettings,
  registerBackgroundBackup,
  unregisterBackgroundBackup,
  formatLastBackupDate,
  type AutoBackupSettings,
} from "@/lib/auto-backup";

type ConditionDefinition = {
  slug: string;
  name: string;
  category: string;
  description: string;
};

type UserHealthConditionSummary = {
  conditionSlug: string;
  conditionName: string;
  category: string;
  description: string;
  status: "active" | "past" | "watching";
  notes: string | null;
  biomarkerCount: number;
};

type HealthConditionsResponse = {
  catalog: ConditionDefinition[];
  selected: UserHealthConditionSummary[];
};

type ConditionSelectionPayload = {
  conditionSlug: string;
  status: "active" | "past" | "watching";
  notes: string | null;
};

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { user, logout, deleteAccount } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const [backupSheetVisible, setBackupSheetVisible] = useState(false);
  const [backupSettings, setBackupSettings] = useState<AutoBackupSettings>({
    enabled: false,
    frequency: "weekly",
    lastBackupAt: null,
  });

  const { data: conditionsData, isLoading: conditionsLoading } = useQuery<HealthConditionsResponse>({
    queryKey: ["/api/health-conditions"],
  });

  const saveConditions = useMutation({
    mutationFn: async (selections: ConditionSelectionPayload[]) => {
      const res = await apiRequest("PUT", "/api/health-conditions", { selections });
      return await res.json() as HealthConditionsResponse;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/health-conditions"], data);
    },
    onError: (error: Error) => {
      Alert.alert("Unable to save conditions", error.message || "Please try again.");
    },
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

  const handleToggleCondition = useCallback(async (conditionSlug: string) => {
    if (!conditionsData || saveConditions.isPending) return;

    const existingSelections = new Map(
      conditionsData.selected.map((condition) => [condition.conditionSlug, condition]),
    );

    if (existingSelections.has(conditionSlug)) {
      existingSelections.delete(conditionSlug);
    } else {
      existingSelections.set(conditionSlug, {
        conditionSlug,
        conditionName: "",
        category: "",
        description: "",
        status: "active",
        notes: null,
        biomarkerCount: 0,
      });
    }

    const selections: ConditionSelectionPayload[] = Array.from(existingSelections.values()).map((condition) => ({
      conditionSlug: condition.conditionSlug,
      status: condition.status,
      notes: condition.notes,
    }));

    await saveConditions.mutateAsync(selections);
  }, [conditionsData, saveConditions]);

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

  const selectedConditionSlugs = new Set(conditionsData?.selected.map((condition) => condition.conditionSlug) ?? []);
  const selectedConditionCount = selectedConditionSlugs.size;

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
          <Text style={styles.sectionTitle}>Health Profile</Text>
          <View style={styles.card}>
            <View style={styles.conditionsHeader}>
              <View style={[styles.rowIcon, { backgroundColor: Colors.secondary }]}> 
                <Ionicons name="medical-outline" size={20} color={Colors.primary} />
              </View>
              <View style={styles.rowContent}>
                <Text style={[styles.rowLabel, { color: Colors.text, fontFamily: "Inter_500Medium" }]}>Known Conditions</Text>
                <Text style={styles.rowValue}>
                  {selectedConditionCount > 0
                    ? `${selectedConditionCount} selected · used for biomarker context`
                    : "Optional context for lab interpretation"}
                </Text>
              </View>
              {saveConditions.isPending && <ActivityIndicator size="small" color={Colors.primary} />}
            </View>

            <Text style={styles.conditionsIntro}>
              Select conditions you already know about. VitalTrack uses this only to highlight relevant biomarkers and doctor-report context; it does not diagnose conditions.
            </Text>

            {conditionsLoading ? (
              <View style={styles.conditionsLoading}>
                <ActivityIndicator size="small" color={Colors.primary} />
                <Text style={styles.rowValue}>Loading condition library…</Text>
              </View>
            ) : (
              <View style={styles.conditionList}>
                {(conditionsData?.catalog ?? []).map((condition) => {
                  const selected = selectedConditionSlugs.has(condition.slug);
                  return (
                    <Pressable
                      key={condition.slug}
                      style={({ pressed }) => [
                        styles.conditionChip,
                        selected && styles.conditionChipSelected,
                        pressed && { opacity: 0.75 },
                      ]}
                      onPress={() => handleToggleCondition(condition.slug)}
                      disabled={saveConditions.isPending}
                    >
                      <View style={styles.conditionChipText}>
                        <Text style={[styles.conditionName, selected && styles.conditionNameSelected]}>
                          {condition.name}
                        </Text>
                        <Text style={styles.conditionDescription}>{condition.description}</Text>
                      </View>
                      <Ionicons
                        name={selected ? "checkmark-circle" : "add-circle-outline"}
                        size={20}
                        color={selected ? Colors.primary : Colors.textTertiary}
                      />
                    </Pressable>
                  );
                })}
              </View>
            )}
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
  conditionsHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  conditionsIntro: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: Colors.textSecondary,
    lineHeight: 17,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  conditionsLoading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  conditionList: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 8,
  },
  conditionChip: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: Colors.surface,
    gap: 10,
  },
  conditionChipSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.secondary,
  },
  conditionChipText: {
    flex: 1,
  },
  conditionName: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    color: Colors.text,
    marginBottom: 2,
  },
  conditionNameSelected: {
    color: Colors.primary,
  },
  conditionDescription: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: Colors.textTertiary,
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
