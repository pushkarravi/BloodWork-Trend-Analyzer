import { db } from "./db";
import { bloodTestResults, systemScores } from "@shared/schema";
import { sql, eq } from "drizzle-orm";

const SYSTEM_CATEGORIES: Record<string, string[]> = {
  Cardiometabolic: [
    "Lipid Panel",
    "Cardiac",
  ],
  Glycemic: [
    "Metabolic Panel",
    "Diabetes",
  ],
  Inflammatory: [
    "Inflammation",
  ],
};

function deviationScore(value: number, refMin: number | null, refMax: number | null): number {
  if (refMin == null && refMax == null) return 0;
  if (refMax != null && value > refMax) {
    const range = refMax - (refMin ?? 0);
    return range > 0 ? Math.min((value - refMax) / range, 3) : 1;
  }
  if (refMin != null && value < refMin) {
    const range = (refMax ?? refMin * 2) - refMin;
    return range > 0 ? Math.min((refMin - value) / range, 3) : 1;
  }
  return 0;
}

export async function computeSystemScores(userId: string): Promise<void> {
  try {
    const latestSessionRow = await db.execute(
      sql`SELECT id FROM blood_test_sessions WHERE user_id = ${userId} ORDER BY test_date DESC LIMIT 1`
    );
    const rows = latestSessionRow.rows as { id: number }[];
    if (rows.length === 0) return;
    const latestSessionId = rows[0].id;

    const results = await db
      .select()
      .from(bloodTestResults)
      .where(sql`session_id = ${latestSessionId} AND is_derived = false`);

    for (const [category, dbCategories] of Object.entries(SYSTEM_CATEGORIES)) {
      const relevant = results.filter((r) =>
        dbCategories.includes(r.biomarkerCategory)
      );

      if (relevant.length === 0) {
        await db
          .insert(systemScores)
          .values({ userId, category, score: 0, biomarkerCount: 0 })
          .onConflictDoUpdate({
            target: [systemScores.userId, systemScores.category],
            set: { score: 0, biomarkerCount: 0, calculatedAt: sql`CURRENT_TIMESTAMP` },
          });
        continue;
      }

      const deviations = relevant.map((r) =>
        deviationScore(r.value, r.referenceMin, r.referenceMax)
      );
      const avg = deviations.reduce((a, b) => a + b, 0) / deviations.length;
      const score = Math.min(Math.round(avg * 100) / 100, 3);

      await db
        .insert(systemScores)
        .values({ userId, category, score, biomarkerCount: relevant.length })
        .onConflictDoUpdate({
          target: [systemScores.userId, systemScores.category],
          set: {
            score,
            biomarkerCount: relevant.length,
            calculatedAt: sql`CURRENT_TIMESTAMP`,
          },
        });
    }
  } catch (error) {
    console.error("Error computing system scores:", error);
  }
}
