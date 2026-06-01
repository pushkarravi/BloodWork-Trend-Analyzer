import { db } from "./db";
import { bloodTestResults, bloodTestSessions, personalBaselines } from "@shared/schema";
import { eq, sql, asc, inArray, and, isNull, or } from "drizzle-orm";

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function stdDev(values: number[], avg: number): number {
  if (values.length < 2) return 0;
  const variance = values.reduce((sum, v) => sum + Math.pow(v - avg, 2), 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export async function computeBaselines(userId: string, excludeSessionId?: number): Promise<void> {
  try {
    const allSessions = await db
      .select({ id: bloodTestSessions.id })
      .from(bloodTestSessions)
      .where(eq(bloodTestSessions.userId, userId))
      .orderBy(asc(bloodTestSessions.testDate));

    const priorSessions = excludeSessionId
      ? allSessions.filter((s) => s.id !== excludeSessionId)
      : allSessions;

    const sessions = priorSessions.slice(0, 3);

    if (sessions.length === 0) return;
    const sessionIds = sessions.map((s) => s.id);

    const results = await db
      .select()
      .from(bloodTestResults)
      .where(
        and(
          inArray(bloodTestResults.sessionId, sessionIds),
          eq(bloodTestResults.isDerived, false),
          or(
            isNull(bloodTestResults.outlierConfirmed),
            eq(bloodTestResults.outlierConfirmed, false)
          )
        )
      );

    const byBiomarker = new Map<string, number[]>();
    for (const r of results) {
      const v = r.normalizedValue ?? r.value;
      if (!byBiomarker.has(r.biomarkerName)) byBiomarker.set(r.biomarkerName, []);
      byBiomarker.get(r.biomarkerName)!.push(v);
    }

    for (const [biomarkerName, values] of byBiomarker) {
      if (values.length === 0) continue;
      const avg = mean(values);
      const sd = stdDev(values, avg);

      await db
        .insert(personalBaselines)
        .values({
          userId,
          biomarkerName,
          baselineValue: Math.round(avg * 1000) / 1000,
          stdDeviation: Math.round(sd * 1000) / 1000,
          numSamples: values.length,
        })
        .onConflictDoUpdate({
          target: [personalBaselines.userId, personalBaselines.biomarkerName],
          set: {
            baselineValue: Math.round(avg * 1000) / 1000,
            stdDeviation: Math.round(sd * 1000) / 1000,
            numSamples: values.length,
            updatedAt: sql`CURRENT_TIMESTAMP`,
          },
        });
    }
  } catch (error) {
    console.error("Error computing baselines:", error);
  }
}

export async function detectOutliers(sessionId: number, userId: string): Promise<void> {
  try {
    const results = await db
      .select()
      .from(bloodTestResults)
      .where(
        and(
          eq(bloodTestResults.sessionId, sessionId),
          eq(bloodTestResults.isDerived, false)
        )
      );

    const baselines = await db
      .select()
      .from(personalBaselines)
      .where(eq(personalBaselines.userId, userId));
    const baselineMap = new Map(baselines.map((b) => [b.biomarkerName, b]));

    for (const result of results) {
      const baseline = baselineMap.get(result.biomarkerName);
      if (!baseline || baseline.stdDeviation === 0 || baseline.numSamples < 2) continue;

      const value = result.normalizedValue ?? result.value;
      const deviation = Math.abs(value - baseline.baselineValue) / baseline.stdDeviation;

      if (deviation > 2.5) {
        await db
          .update(bloodTestResults)
          .set({ outlierFlag: true })
          .where(eq(bloodTestResults.id, result.id));
      }
    }
  } catch (error) {
    console.error("Error detecting outliers:", error);
  }
}
