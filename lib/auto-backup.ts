import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as TaskManager from "expo-task-manager";
import * as BackgroundFetch from "expo-background-fetch";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { getApiUrl } from "@/lib/query-client";
import { loadToken } from "@/lib/auth-token";

const PREFS_KEY = "vitaltrack_auto_backup_prefs";
export const AUTO_BACKUP_TASK = "vitaltrack-auto-backup";

export type BackupFrequency = "weekly" | "monthly";

export interface AutoBackupSettings {
  enabled: boolean;
  frequency: BackupFrequency;
  lastBackupAt: string | null;
}

const DEFAULT_SETTINGS: AutoBackupSettings = {
  enabled: false,
  frequency: "weekly",
  lastBackupAt: null,
};

export async function getAutoBackupSettings(): Promise<AutoBackupSettings> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveAutoBackupSettings(
  settings: AutoBackupSettings,
): Promise<void> {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(settings));
}

function isDue(lastBackupAt: string | null, frequency: BackupFrequency): boolean {
  if (!lastBackupAt) return true;
  const last = new Date(lastBackupAt).getTime();
  const now = Date.now();
  const intervalMs =
    frequency === "weekly"
      ? 7 * 24 * 60 * 60 * 1000
      : 30 * 24 * 60 * 60 * 1000;
  return now - last >= intervalMs;
}

async function fetchAndWriteBackup(): Promise<string | null> {
  const token = await loadToken();
  if (!token) return null;

  const url = new URL("/api/export/json", getApiUrl()).toString();
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;

  const json = await res.text();
  let parsed: any;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }

  if (!parsed?.userId || !parsed?.sessions?.length) return null;

  const dateStr = new Date().toISOString().split("T")[0];
  const filename = `vitaltrack-backup-${dateStr}.json`;
  const dir = FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? "";
  const fileUri = dir + filename;

  await FileSystem.writeAsStringAsync(fileUri, json, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  return fileUri;
}

export async function performBackup(share = true): Promise<boolean> {
  try {
    const fileUri = await fetchAndWriteBackup();
    if (!fileUri) return false;

    const settings = await getAutoBackupSettings();
    await saveAutoBackupSettings({
      ...settings,
      lastBackupAt: new Date().toISOString(),
    });

    if (Platform.OS !== "web") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }

    if (share) {
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, {
          mimeType: "application/json",
          dialogTitle: "Save Backup",
        });
      }
    }

    return true;
  } catch {
    return false;
  }
}

async function runBackgroundBackup(): Promise<BackgroundFetch.BackgroundFetchResult> {
  try {
    const settings = await getAutoBackupSettings();
    if (!settings.enabled) return BackgroundFetch.BackgroundFetchResult.NoData;
    if (!isDue(settings.lastBackupAt, settings.frequency)) {
      return BackgroundFetch.BackgroundFetchResult.NoData;
    }

    const fileUri = await fetchAndWriteBackup();
    if (!fileUri) return BackgroundFetch.BackgroundFetchResult.Failed;

    await saveAutoBackupSettings({
      ...settings,
      lastBackupAt: new Date().toISOString(),
    });

    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
}

try {
  TaskManager.defineTask(AUTO_BACKUP_TASK, runBackgroundBackup);
} catch {
}

const BACKGROUND_FETCH_INTERVAL_SECONDS = 60 * 60 * 6;

export async function registerBackgroundBackup(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const status = await BackgroundFetch.getStatusAsync();
    if (
      status === BackgroundFetch.BackgroundFetchStatus.Restricted ||
      status === BackgroundFetch.BackgroundFetchStatus.Denied
    ) {
      return;
    }

    const isRegistered = await TaskManager.isTaskRegisteredAsync(AUTO_BACKUP_TASK);
    if (!isRegistered) {
      await BackgroundFetch.registerTaskAsync(AUTO_BACKUP_TASK, {
        minimumInterval: BACKGROUND_FETCH_INTERVAL_SECONDS,
        stopOnTerminate: false,
        startOnBoot: true,
      });
    }
  } catch {}
}

export async function unregisterBackgroundBackup(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(AUTO_BACKUP_TASK);
    if (isRegistered) {
      await BackgroundFetch.unregisterTaskAsync(AUTO_BACKUP_TASK);
    }
  } catch {}
}

export async function checkAndRunAutoBackup(): Promise<void> {
  try {
    const settings = await getAutoBackupSettings();
    if (!settings.enabled) return;
    if (!isDue(settings.lastBackupAt, settings.frequency)) return;
    await performBackup(true);
  } catch {}
}

export function formatLastBackupDate(isoString: string | null): string {
  if (!isoString) return "Never";
  const d = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffDays = Math.floor(diffMs / (24 * 60 * 60 * 1000));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;

  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}
