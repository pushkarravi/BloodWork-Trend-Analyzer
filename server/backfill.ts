import { db } from "./db";
import { bloodTestSessions, bloodTestResults, trendSnapshots, changeEvents } from "@shared/schema";
import { asc, eq, sql } from "drizzle-orm";
import { computeDerivedMetrics } from "./derived-metrics";
import { calculateTrends } from "./trend-engine";
import { computeBaselines, detectOutliers } from "./baselines";
import { detectChangeEvents } from "./change-events";
import { computeSystemScores } from "./system-scores";
import { computeRiskScores } from "./risk-scores";

async function backfill() {
  console.log("Starting full backfill of derived metrics, trends, baselines, and change events...\n");

  const sessions = await db
    .select({
      id: bloodTestSessions.id,
      testDate: bloodTestSessions.testDate,
      userId: bloodTestSessions.userId,
    })
    .from(bloodTestSessions)
    .orderBy(asc(bloodTestSessions.testDate));

  console.log(`Found ${sessions.length} session(s) to process.\n`);

  for (const session of sessions) {
    const userId = session.userId;
    if (!userId) {
      console.log(`Session ${session.id}: no userId, skipping`);
      continue;
    }
    const dateStr = session.testDate.toISOString().split("T")[0];
    process.stdout.write(`Session ${session.id} (${dateStr}): `);

    await computeDerivedMetrics(session.id);
    process.stdout.write("derived ✓  ");

    await calculateTrends(session.id, userId);
    process.stdout.write("trends ✓  ");

    await computeBaselines(userId, session.id);
    await detectOutliers(session.id, userId);
    process.stdout.write("baselines ✓  ");

    await detectChangeEvents(session.id, userId);
    process.stdout.write("change-events ✓\n");
  }

  // Global passes per distinct user
  const distinctUserIds = [...new Set(sessions.map((s) => s.userId).filter(Boolean))] as string[];

  console.log(`\nRunning global passes for ${distinctUserIds.length} user(s)...`);
  for (const userId of distinctUserIds) {
    await computeBaselines(userId);
    await computeSystemScores(userId);
    await computeRiskScores(userId);
    console.log(`  User ${userId.slice(0, 8)}…: baselines ✓  system scores ✓  risk scores ✓`);
  }

  const [derivedCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(bloodTestResults)
    .where(eq(bloodTestResults.isDerived, true));

  const [trendCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(trendSnapshots);

  const [ceCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(changeEvents);

  console.log("\n--- Backfill complete ---");
  console.log(`Derived metric rows : ${derivedCount.count}`);
  console.log(`Trend snapshot rows : ${trendCount.count}`);
  console.log(`Change event rows   : ${ceCount.count}`);
  process.exit(0);
}

backfill().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
