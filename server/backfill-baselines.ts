import { db } from "./db";
import { bloodTestSessions } from "@shared/schema";
import { asc } from "drizzle-orm";
import { computeBaselines, detectOutliers } from "./baselines";
import { computeRiskScores } from "./risk-scores";

async function run() {
  const sessions = await db
    .select()
    .from(bloodTestSessions)
    .orderBy(asc(bloodTestSessions.testDate));

  console.log(`Found ${sessions.length} sessions`);

  await computeBaselines();
  console.log("Baselines computed");

  for (const session of sessions) {
    await detectOutliers(session.id);
    console.log(`Outliers detected for session ${session.id}`);
  }

  await computeRiskScores();
  console.log("Risk scores recomputed with baseline deviation");

  process.exit(0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
