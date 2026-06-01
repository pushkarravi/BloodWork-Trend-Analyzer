import { db } from "./db";
import { bloodTestResults, bloodTestSessions, trendSnapshots } from "@shared/schema";
import { eq, asc, desc, sql, and } from "drizzle-orm";

function linearRegression(points: { x: number; y: number }[]): { slope: number } {
  const n = points.length;
  if (n < 2) return { slope: 0 };

  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
    sumXY += p.x * p.y;
    sumX2 += p.x * p.x;
  }

  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return { slope: 0 };

  const slope = (n * sumXY - sumX * sumY) / denom;
  return { slope };
}

function classifyTrend(
  slope: number,
  percentChange: number,
  latestValue: number,
  referenceMin: number | null,
  referenceMax: number | null,
): string {
  if (referenceMax != null && latestValue > referenceMax) {
    if (slope > 0.001) return "worsening";
    if (slope < -0.001) return "improving";
    return "stable";
  }

  if (referenceMin != null && latestValue < referenceMin) {
    if (slope < -0.001) return "worsening";
    if (slope > 0.001) return "improving";
    return "stable";
  }

  if (Math.abs(percentChange) < 5) return "stable";

  if (percentChange > 5) return "worsening";
  if (percentChange < -5) return "improving";

  return "stable";
}

export async function calculateTrends(sessionId: number, userId: string): Promise<void> {
  try {
    const sessionResults = await db
      .select()
      .from(bloodTestResults)
      .where(eq(bloodTestResults.sessionId, sessionId));

    const biomarkerNames = [...new Set(sessionResults.map((r) => r.biomarkerName))];

    for (const name of biomarkerNames) {
      const history = await db
        .select({
          value: bloodTestResults.value,
          normalizedValue: bloodTestResults.normalizedValue,
          referenceMin: bloodTestResults.referenceMin,
          referenceMax: bloodTestResults.referenceMax,
          testDate: bloodTestSessions.testDate,
        })
        .from(bloodTestResults)
        .innerJoin(bloodTestSessions, eq(bloodTestResults.sessionId, bloodTestSessions.id))
        .where(
          and(
            eq(bloodTestResults.biomarkerName, name),
            eq(bloodTestSessions.userId, userId),
          ),
        )
        .orderBy(desc(bloodTestSessions.testDate))
        .limit(5);

      if (history.length < 2) continue;

      const sorted = history.reverse();
      const earliest = sorted[0];
      const latest = sorted[sorted.length - 1];
      const earliestTime = earliest.testDate.getTime();

      const points = sorted.map((h) => ({
        x: (h.testDate.getTime() - earliestTime) / (1000 * 60 * 60 * 24),
        y: h.normalizedValue ?? h.value,
      }));

      const { slope } = linearRegression(points);

      const earliestVal = earliest.normalizedValue ?? earliest.value;
      const latestVal = latest.normalizedValue ?? latest.value;
      const percentChange = earliestVal !== 0
        ? ((latestVal - earliestVal) / Math.abs(earliestVal)) * 100
        : 0;

      const classification = classifyTrend(
        slope,
        percentChange,
        latestVal,
        latest.referenceMin,
        latest.referenceMax,
      );

      await db
        .insert(trendSnapshots)
        .values({
          userId,
          biomarkerName: name,
          slope: Math.round(slope * 10000) / 10000,
          percentChange: Math.round(percentChange * 100) / 100,
          trendClassification: classification,
        })
        .onConflictDoUpdate({
          target: [trendSnapshots.userId, trendSnapshots.biomarkerName],
          set: {
            slope: Math.round(slope * 10000) / 10000,
            percentChange: Math.round(percentChange * 100) / 100,
            trendClassification: classification,
            calculatedAt: sql`CURRENT_TIMESTAMP`,
          },
        });
    }
  } catch (error) {
    console.error("Error calculating trends:", error);
  }
}
