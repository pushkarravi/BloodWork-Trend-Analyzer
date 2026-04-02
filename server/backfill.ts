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
    .select({ id: bloodTestSessions.id, testDate: bloodTestSessions.testDate })
    .from(bloodTestSessions)
    .orderBy(asc(bloodTestSessions.testDate));

  console.log(`Found ${sessions.length} session(s) to process.\n`);

  for (const session of sessions) {
    const dateStr = session.testDate.toISOString().split("T")[0];
    process.stdout.write(`Session ${session.id} (${dateStr}): `);

    await computeDerivedMetrics(session.id);
    process.stdout.write("derived ✓  ");

    await calculateTrends(session.id);
    process.stdout.write("trends ✓  ");

    await computeBaselines(session.id);
    await detectOutliers(session.id);
    process.stdout.write("baselines ✓  ");

    await detectChangeEvents(session.id);
    process.stdout.write("change-events ✓\n");
  }

  console.log("\nRunning global passes...");
  await computeBaselines();
  console.log("  Global baselines ✓");
  await computeSystemScores();
  console.log("  System scores ✓");
  await computeRiskScores();
  console.log("  Risk scores ✓");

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
