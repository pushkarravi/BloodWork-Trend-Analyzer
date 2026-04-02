import { db } from "./db";
import { bloodTestResults, trendSnapshots, biomarkerRelationships, insightScores } from "@shared/schema";
import { eq, sql } from "drizzle-orm";

function absoluteDeviation(value: number, refMin: number | null, refMax: number | null): number {
  if (refMin == null && refMax == null) return 0;
  if (refMax != null && value > refMax) return value - refMax;
  if (refMin != null && value < refMin) return refMin - value;
  return 0;
}

export async function computeRiskScores(): Promise<void> {
  try {
    const latestSessionRow = await db.execute(
      sql`SELECT id FROM blood_test_sessions ORDER BY test_date DESC LIMIT 1`
    );
    const sessionRows = latestSessionRow.rows as { id: number }[];
    if (sessionRows.length === 0) return;
    const latestSessionId = sessionRows[0].id;

    const results = await db
      .select()
      .from(bloodTestResults)
      .where(sql`session_id = ${latestSessionId} AND is_derived = false`);

    const trends = await db.select().from(trendSnapshots);
    const trendMap = new Map(trends.map((t) => [t.biomarkerName, t]));

    const relationships = await db.select().from(biomarkerRelationships);

    const scored: { biomarkerName: string; riskScore: number }[] = [];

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

      const riskScore =
        normalizedDev * 0.5 + slope * 0.3 + relAvg * 0.2;

      scored.push({ biomarkerName: result.biomarkerName, riskScore });
    }

    scored.sort((a, b) => b.riskScore - a.riskScore);

    await db.delete(insightScores);

    const top5 = scored.slice(0, 5);
    if (top5.length === 0) return;

    await db.insert(insightScores).values(
      top5.map((s, idx) => ({
        biomarkerName: s.biomarkerName,
        riskScore: Math.round(s.riskScore * 1000) / 1000,
        rank: idx + 1,
      }))
    );
  } catch (error) {
    console.error("Error computing risk scores:", error);
  }
}
