import { db } from "./db";
import { bloodTestResults, derivedMetrics, bloodTestSessions } from "@shared/schema";
import { eq, and } from "drizzle-orm";

type RiskThresholds = {
  optimal?: { min?: number; max?: number };
  borderline?: { min?: number; max?: number };
  high?: { min?: number; max?: number };
};

function classifyRisk(value: number, thresholds: RiskThresholds | null): string {
  if (!thresholds) return "normal";
  if (thresholds.optimal) {
    const { min, max } = thresholds.optimal;
    const aboveMin = min == null || value >= min;
    const belowMax = max == null || value <= max;
    if (aboveMin && belowMax) return "normal";
  }
  if (thresholds.high) {
    const { min, max } = thresholds.high;
    const aboveMin = min == null || value >= min;
    const belowMax = max == null || value <= max;
    if (aboveMin && belowMax) return "critical";
  }
  if (thresholds.borderline) {
    const { min, max } = thresholds.borderline;
    const aboveMin = min == null || value >= min;
    const belowMax = max == null || value <= max;
    if (aboveMin && belowMax) return "high";
  }
  return "high";
}

const FORMULAS: Record<string, (values: Record<string, number>) => number | null> = {
  tg_hdl_ratio: (v) => {
    const tg = v["Triglycerides"];
    const hdl = v["HDL Cholesterol"];
    if (tg == null || hdl == null || hdl === 0) return null;
    return Math.round((tg / hdl) * 100) / 100;
  },
  non_hdl: (v) => {
    const tc = v["Total Cholesterol"];
    const hdl = v["HDL Cholesterol"];
    if (tc == null || hdl == null) return null;
    return Math.round((tc - hdl) * 100) / 100;
  },
  eag: (v) => {
    const hba1c = v["Hemoglobin A1c"];
    if (hba1c == null) return null;
    return Math.round((28.7 * hba1c - 46.7) * 100) / 100;
  },
};

export async function computeDerivedMetrics(sessionId: number): Promise<void> {
  try {
    // Fetch existing derived rows for this session (keyed by biomarker name)
    // so we can skip metrics that are already present and insert only new ones.
    const existingDerived = await db
      .select({ biomarkerName: bloodTestResults.biomarkerName })
      .from(bloodTestResults)
      .where(
        and(
          eq(bloodTestResults.sessionId, sessionId),
          eq(bloodTestResults.isDerived, true),
        ),
      );
    const existingNames = new Set(existingDerived.map((r) => r.biomarkerName));

    const sessionResults = await db
      .select()
      .from(bloodTestResults)
      .where(
        and(
          eq(bloodTestResults.sessionId, sessionId),
          eq(bloodTestResults.isDerived, false),
        ),
      );

    if (sessionResults.length === 0) return;

    const valueMap: Record<string, number> = {};
    for (const r of sessionResults) {
      const val = r.normalizedValue ?? r.value;
      valueMap[r.biomarkerName] = val;
    }

    const metrics = await db.select().from(derivedMetrics);

    const derivedResults = [];
    for (const metric of metrics) {
      // Skip metrics already stored for this session (idempotent)
      if (existingNames.has(metric.name)) continue;

      const required = metric.requiredBiomarkers || [];
      const allPresent = required.every((name) => valueMap[name] != null);
      if (!allPresent) continue;

      const formula = FORMULAS[metric.formulaKey];
      if (!formula) continue;

      const computedValue = formula(valueMap);
      if (computedValue == null) continue;

      const thresholds = metric.riskThresholds as RiskThresholds | null;
      const status = classifyRisk(computedValue, thresholds);

      let refMin: number | null = null;
      let refMax: number | null = null;
      if (thresholds?.optimal) {
        refMin = thresholds.optimal.min ?? null;
        refMax = thresholds.optimal.max ?? null;
      }

      derivedResults.push({
        sessionId,
        biomarkerName: metric.name,
        biomarkerCategory: "Derived Metrics",
        value: computedValue,
        unit: metric.outputUnit,
        referenceMin: refMin,
        referenceMax: refMax,
        status,
        isDerived: true,
        rawValue: null,
        rawUnit: null,
        normalizedValue: computedValue,
        normalizedUnit: metric.outputUnit,
        canonicalBiomarkerId: null,
      });
    }

    if (derivedResults.length > 0) {
      await db.insert(bloodTestResults).values(derivedResults);
    }
  } catch (error) {
    console.error("Error computing derived metrics:", error);
  }
}
