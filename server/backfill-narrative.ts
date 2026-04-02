import { db } from "./db";
import { bloodTestSessions } from "@shared/schema";
import { asc } from "drizzle-orm";
import { detectChangeEvents } from "./change-events";
import { generateHealthStory } from "./health-story";

async function run() {
  const sessions = await db
    .select()
    .from(bloodTestSessions)
    .orderBy(asc(bloodTestSessions.testDate));

  console.log(`Found ${sessions.length} sessions`);

  for (const session of sessions) {
    await detectChangeEvents(session.id);
    console.log(`Change events detected for session ${session.id}`);
  }

  const latestSession = sessions[sessions.length - 1];
  if (latestSession) {
    const narrative = await generateHealthStory(latestSession.id);
    console.log("Health story generated:", narrative ? narrative.slice(0, 80) + "..." : "null");
  }

  process.exit(0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
