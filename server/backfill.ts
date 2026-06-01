import { db } from "./db";
import { bloodTestSessions, bloodTestResults, trendSnapshots, changeEvents } from "@shared/schema";
import { asc, eq, sql } from "drizzle-orm";
import { computeDerivedMetrics } from "./derived-metrics";
import { calculateTrends } from "./trend-engine";
import { computeBaselines, detectOutliers } from "./baselines";
import { detectChangeEvents } from "./change-events";
import { computeSystemScores } from "./system-scores";
import { computeRiskScores } from "./risk-scores";

export async function runBackfill(options: { silent?: boolean } = {}): Promise<void> {
  const log = options.silent ? () => {} : console.log;
  const write = options.silent ? () => {} : (s: string) => process.stdout.write(s);

  log("Starting full backfill of derived metrics, trends, baselines, and change events...\n");

  const sessions = await db
    .select({
      id: bloodTestSessions.id,
      testDate: bloodTestSessions.testDate,
      userId: bloodTestSessions.userId,
    })
    .from(bloodTestSessions)
    .orderBy(asc(bloodTestSessions.testDate));

  log(`Found ${sessions.length} session(s) to process.\n`);

  for (const session of sessions) {
    const userId = session.userId;
    if (!userId) {
      log(`Session ${session.id}: no userId, skipping`);
      continue;
    }
    const dateStr = session.testDate.toISOString().split("T")[0];
    write(`Session ${session.id} (${dateStr}): `);

    await computeDerivedMetrics(session.id);
    write("derived ✓  ");

    await calculateTrends(session.id, userId);
    write("trends ✓  ");

    await computeBaselines(userId, session.id);
    await detectOutliers(session.id, userId);
    write("baselines ✓  ");

    await detectChangeEvents(session.id, userId);
    write("change-events ✓\n");
  }

  const distinctUserIds = [...new Set(sessions.map((s) => s.userId).filter(Boolean))] as string[];

  log(`\nRunning global passes for ${distinctUserIds.length} user(s)...`);
  for (const userId of distinctUserIds) {
    await computeBaselines(userId);
    await computeSystemScores(userId);
    await computeRiskScores(userId);
    log(`  User ${userId.slice(0, 8)}…: baselines ✓  system scores ✓  risk scores ✓`);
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

  log("\n--- Backfill complete ---");
  log(`Derived metric rows : ${derivedCount.count}`);
  log(`Trend snapshot rows : ${trendCount.count}`);
  log(`Change event rows   : ${ceCount.count}`);
}

if (require.main === module) {
  runBackfill()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Backfill failed:", err);
      process.exit(1);
    });
}
