import { db } from "./db";
import { bloodTestResults, trendSnapshots, biomarkerRelationships, insightScores, personalBaselines } from "@shared/schema";
import { sql, eq } from "drizzle-orm";

function absoluteDeviation(value: number, refMin: number | null, refMax: number | null): number {
  if (refMin == null && refMax == null) return 0;
  if (refMax != null && value > refMax) return value - refMax;
  if (refMin != null && value < refMin) return refMin - value;
  return 0;
}

function baselineDeviation(value: number, baseline: { baselineValue: number; stdDeviation: number } | undefined): number {
  if (!baseline || baseline.stdDeviation === 0) return 0;
  return Math.min(Math.abs(value - baseline.baselineValue) / (baseline.stdDeviation * 3), 1);
}

export async function computeRiskScores(userId: string): Promise<void> {
  try {
    const latestSessionRow = await db.execute(
      sql`SELECT id FROM blood_test_sessions WHERE user_id = ${userId} ORDER BY test_date DESC LIMIT 1`
    );
    const sessionRows = latestSessionRow.rows as { id: number }[];
    if (sessionRows.length === 0) return;
    const latestSessionId = sessionRows[0].id;

    const results = await db
      .select()
      .from(bloodTestResults)
      .where(sql`session_id = ${latestSessionId} AND is_derived = false`);

    const trends = await db
      .select()
      .from(trendSnapshots)
      .where(eq(trendSnapshots.userId, userId));
    const trendMap = new Map(trends.map((t) => [t.biomarkerName, t]));

    const relationships = await db.select().from(biomarkerRelationships);
    const baselines = await db
      .select()
      .from(personalBaselines)
      .where(eq(personalBaselines.userId, userId));
    const baselineMap = new Map(baselines.map((b) => [b.biomarkerName, b]));

    const countRows = await db.execute(
      sql`SELECT btr.biomarker_name, COUNT(*) as cnt
          FROM blood_test_results btr
          INNER JOIN blood_test_sessions bts ON btr.session_id = bts.id
          WHERE btr.is_derived = false AND bts.user_id = ${userId}
          GROUP BY btr.biomarker_name`
    );
    const countMap = new Map(
      (countRows.rows as { biomarker_name: string; cnt: string }[]).map((r) => [
        r.biomarker_name,
        parseInt(r.cnt),
      ])
    );

    const scored: { biomarkerName: string; riskScore: number; confidenceScore: number }[] = [];

    for (const result of results) {
      const dev = absoluteDeviation(result.value, result.referenceMin, result.referenceMax);
      const refRange = (result.referenceMax ?? result.value) - (result.referenceMin ?? 0);
      const normalizedDev = refRange > 0 ? dev / refRange : 0;

      const trend = trendMap.get(result.biomarkerName);
      const slope = trend ? Math.abs(trend.slope ?? 0) : 0;

      const relWeights = relationships
        .filter((r) => r.sourceBiomarker === result.biomarkerName)
        .map((r) => r.weight);
      const relAvg = relWeights.length > 0
        ? relWeights.reduce((a, b) => a + b, 0) / relWeights.length
        : 0;

      const baseDev = baselineDeviation(
        result.normalizedValue ?? result.value,
        baselineMap.get(result.biomarkerName)
      );

      const riskScore =
        normalizedDev * 0.4 +
        slope * 0.24 +
        relAvg * 0.16 +
        baseDev * 0.2;

      const numDataPoints = countMap.get(result.biomarkerName) ?? 1;
      const numDataPointsWeight = Math.min(numDataPoints / 5, 1);

      const trendConsistency =
        !trend ? 0.5
        : trend.trendClassification === "stable" ? 1.0
        : 0.7;

      const hasRefRange = result.referenceMin != null && result.referenceMax != null;
      const hasOneRef = result.referenceMin != null || result.referenceMax != null;
      const dataCompleteness = hasRefRange ? 1.0 : hasOneRef ? 0.5 : 0;

      const confidenceScore =
        numDataPointsWeight * 0.4 +
        trendConsistency * 0.3 +
        dataCompleteness * 0.3;

      scored.push({
        biomarkerName: result.biomarkerName,
        riskScore: Math.round(riskScore * 1000) / 1000,
        confidenceScore: Math.round(confidenceScore * 1000) / 1000,
      });
    }

    scored.sort((a, b) => b.riskScore - a.riskScore);

    await db.delete(insightScores).where(eq(insightScores.userId, userId));

    const top5 = scored.slice(0, 5);
    if (top5.length === 0) return;

    await db.insert(insightScores).values(
      top5.map((s, idx) => ({
        userId,
        biomarkerName: s.biomarkerName,
        riskScore: s.riskScore,
        confidenceScore: s.confidenceScore,
        rank: idx + 1,
      }))
    );
  } catch (error) {
    console.error("Error computing risk scores:", error);
  }
}
