import { db } from "./db";
import { bloodTestSessions, bloodTestResults, trendSnapshots } from "@shared/schema";
import { asc, eq, sql } from "drizzle-orm";
import { computeDerivedMetrics } from "./derived-metrics";
import { calculateTrends } from "./trend-engine";

async function backfill() {
  console.log("Starting backfill of derived metrics and trends...\n");

  const sessions = await db
    .select({ id: bloodTestSessions.id, testDate: bloodTestSessions.testDate })
    .from(bloodTestSessions)
    .orderBy(asc(bloodTestSessions.testDate));

  console.log(`Found ${sessions.length} session(s) to process.\n`);

  for (const session of sessions) {
    const dateStr = session.testDate.toISOString().split("T")[0];
    process.stdout.write(`Session ${session.id} (${dateStr}): `);

    await computeDerivedMetrics(session.id);
    process.stdout.write("derived metrics ✓  ");

    await calculateTrends(session.id);
    process.stdout.write("trends ✓\n");
  }

  const [derivedCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(bloodTestResults)
    .where(eq(bloodTestResults.isDerived, true));

  const [trendCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(trendSnapshots);

  console.log("\n--- Backfill complete ---");
  console.log(`Derived metric rows: ${derivedCount.count}`);
  console.log(`Trend snapshot rows: ${trendCount.count}`);
  process.exit(0);
}

backfill().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
