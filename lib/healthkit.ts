import { Platform } from "react-native";

export type HKMetric = "weight" | "restingHR" | "sleep" | "walkingDistance";

export interface HKDataPoint {
  date: string;
  value: number;
}

export interface HKLatestValue {
  value: number | null;
  unit: string;
  date: string | null;
  available: boolean;
}

let AppleHealthKit: any = null;
let moduleLoadAttempted = false;
let initialized = false;
let initError = false;

const PERMISSIONS = {
  permissions: {
    read: [
      "Weight",
      "RestingHeartRate",
      "SleepAnalysis",
      "DistanceWalkingRunning",
    ],
    write: [] as string[],
  },
};

function getHKModule(): any | null {
  if (Platform.OS !== "ios") return null;
  if (AppleHealthKit) return AppleHealthKit;
  if (moduleLoadAttempted) return null;
  moduleLoadAttempted = true;
  try {
    AppleHealthKit = require("react-native-health").default;
    return AppleHealthKit;
  } catch {
    return null;
  }
}

export function isModuleAvailable(): boolean {
  return getHKModule() !== null;
}

export function isHealthKitReady(): boolean {
  return !!getHKModule() && initialized && !initError;
}

export async function requestHealthKitPermissions(): Promise<boolean> {
  const hk = getHKModule();
  if (!hk) return false;
  return new Promise((resolve) => {
    hk.initHealthKit(PERMISSIONS, (err: string | null) => {
      if (err) {
        initError = true;
        initialized = false;
        resolve(false);
      } else {
        initialized = true;
        initError = false;
        resolve(true);
      }
    });
  });
}

function isReady(): boolean {
  return !!getHKModule() && initialized && !initError;
}

export async function getLatestWeight(): Promise<HKLatestValue> {
  if (!isReady()) return { value: null, unit: "lb", date: null, available: false };
  const hk = getHKModule()!;
  return new Promise((resolve) => {
    const opts = { unit: "pound" };
    hk.getLatestWeight(opts, (err: string | null, results: any) => {
      if (err || !results?.value) {
        resolve({ value: null, unit: "lb", date: null, available: false });
      } else {
        resolve({
          value: Math.round(results.value * 10) / 10,
          unit: "lb",
          date: results.startDate ?? null,
          available: true,
        });
      }
    });
  });
}

export async function getLatestRestingHR(): Promise<HKLatestValue> {
  if (!isReady()) return { value: null, unit: "bpm", date: null, available: false };
  const hk = getHKModule()!;
  return new Promise((resolve) => {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 7);
    const opts = {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      ascending: false,
      limit: 1,
    };
    hk.getRestingHeartRateSamples(opts, (err: string | null, results: any[]) => {
      if (err || !results?.length) {
        resolve({ value: null, unit: "bpm", date: null, available: false });
      } else {
        const latest = results[0];
        resolve({
          value: Math.round(latest.value),
          unit: "bpm",
          date: latest.startDate ?? null,
          available: true,
        });
      }
    });
  });
}

export async function getLastNightSleep(): Promise<HKLatestValue> {
  if (!isReady()) return { value: null, unit: "hrs", date: null, available: false };
  const hk = getHKModule()!;
  return new Promise((resolve) => {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 2);
    const opts = {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      ascending: false,
      limit: 20,
    };
    hk.getSleepSamples(opts, (err: string | null, results: any[]) => {
      if (err || !results?.length) {
        resolve({ value: null, unit: "hrs", date: null, available: false });
        return;
      }
      const inBed = results.filter(
        (s: any) =>
          s.value === "INBED" || s.value === "ASLEEP" || s.value === "ASLEEPCORE" || s.value === "ASLEEPDEEP" || s.value === "ASLEEPREM"
      );
      if (!inBed.length) {
        resolve({ value: null, unit: "hrs", date: null, available: false });
        return;
      }
      const byNight = new Map<string, number>();
      for (const s of inBed) {
        const night = s.startDate?.slice(0, 10) ?? "";
        const duration =
          (new Date(s.endDate).getTime() - new Date(s.startDate).getTime()) / 3600000;
        byNight.set(night, (byNight.get(night) ?? 0) + duration);
      }
      const [night, hours] = Array.from(byNight.entries()).sort((a, b) =>
        b[0].localeCompare(a[0])
      )[0];
      const rounded = Math.round(hours * 10) / 10;
      resolve({ value: rounded, unit: "hrs", date: night, available: true });
    });
  });
}

export async function getTodayWalkingDistance(): Promise<HKLatestValue> {
  if (!isReady()) return { value: null, unit: "mi", date: null, available: false };
  const hk = getHKModule()!;
  return new Promise((resolve) => {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setHours(0, 0, 0, 0);
    const opts = {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      unit: "mile",
    };
    hk.getDailyDistanceWalkingRunningSamples(opts, (err: string | null, results: any[]) => {
      if (err || !results?.length) {
        resolve({ value: null, unit: "mi", date: null, available: false });
        return;
      }
      const total = results.reduce((sum: number, r: any) => sum + (r.value ?? 0), 0);
      resolve({
        value: Math.round(total * 100) / 100,
        unit: "mi",
        date: new Date().toISOString().slice(0, 10),
        available: true,
      });
    });
  });
}

export async function getMetricHistory(
  metric: HKMetric,
  days: number
): Promise<HKDataPoint[]> {
  if (!isReady()) return [];
  const hk = getHKModule()!;
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const opts = {
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
    ascending: true,
  };

  if (metric === "weight") {
    return new Promise((resolve) => {
      hk.getWeightSamples({ ...opts, unit: "pound" }, (err: string | null, results: any[]) => {
        if (err || !results?.length) { resolve([]); return; }
        resolve(
          results.map((r: any) => ({
            date: r.startDate?.slice(0, 10) ?? "",
            value: Math.round(r.value * 10) / 10,
          }))
        );
      });
    });
  }

  if (metric === "restingHR") {
    return new Promise((resolve) => {
      hk.getRestingHeartRateSamples(opts, (err: string | null, results: any[]) => {
        if (err || !results?.length) { resolve([]); return; }
        resolve(
          results.map((r: any) => ({
            date: r.startDate?.slice(0, 10) ?? "",
            value: Math.round(r.value),
          }))
        );
      });
    });
  }

  if (metric === "walkingDistance") {
    return new Promise((resolve) => {
      hk.getDailyDistanceWalkingRunningSamples(
        { ...opts, unit: "mile" },
        (err: string | null, results: any[]) => {
          if (err || !results?.length) { resolve([]); return; }
          resolve(
            results.map((r: any) => ({
              date: r.startDate?.slice(0, 10) ?? "",
              value: Math.round(r.value * 100) / 100,
            }))
          );
        }
      );
    });
  }

  if (metric === "sleep") {
    return new Promise((resolve) => {
      hk.getSleepSamples(opts, (err: string | null, results: any[]) => {
        if (err || !results?.length) { resolve([]); return; }
        const inBed = results.filter(
          (s: any) =>
            s.value === "INBED" || s.value === "ASLEEP" || s.value === "ASLEEPCORE" || s.value === "ASLEEPDEEP" || s.value === "ASLEEPREM"
        );
        const byNight = new Map<string, number>();
        for (const s of inBed) {
          const night = s.startDate?.slice(0, 10) ?? "";
          const duration =
            (new Date(s.endDate).getTime() - new Date(s.startDate).getTime()) / 3600000;
          byNight.set(night, (byNight.get(night) ?? 0) + duration);
        }
        resolve(
          Array.from(byNight.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([date, value]) => ({ date, value: Math.round(value * 10) / 10 }))
        );
      });
    });
  }

  return [];
}
