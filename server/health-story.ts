import { GoogleGenAI } from "@google/genai";
import { db } from "./db";
import { healthStories, insightScores, systemScores, bloodTestResults, bloodTestSessions } from "@shared/schema";
import { eq, sql, desc } from "drizzle-orm";

const ai = new GoogleGenAI({
  apiKey: process.env.AI_INTEGRATIONS_GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "",
    baseUrl: process.env.AI_INTEGRATIONS_GEMINI_BASE_URL,
  },
});

export async function generateHealthStory(sessionId: number): Promise<string | null> {
  try {
    const existing = await db
      .select()
      .from(healthStories)
      .where(eq(healthStories.sessionId, sessionId))
      .limit(1);

    if (existing.length > 0) {
      return existing[0].narrative;
    }

    const sessionRow = await db
      .select()
      .from(bloodTestSessions)
      .where(eq(bloodTestSessions.id, sessionId))
      .limit(1);

    if (sessionRow.length === 0) return null;
    const session = sessionRow[0];
    const userId = session.userId;

    const topInsights = await db
      .select()
      .from(insightScores)
      .where(eq(insightScores.userId, userId))
      .orderBy(insightScores.rank)
      .limit(3);

    const scores = await db
      .select()
      .from(systemScores)
      .where(eq(systemScores.userId, userId));

    const biomarkerDetails: string[] = [];
    for (const insight of topInsights) {
      const resultRows = await db
        .select()
        .from(bloodTestResults)
        .where(sql`session_id = ${sessionId} AND biomarker_name = ${insight.biomarkerName}`)
        .limit(1);
      const r = resultRows[0];
      if (r) {
        biomarkerDetails.push(
          `- ${insight.biomarkerName}: ${r.value} ${r.unit} (status: ${r.status}, risk score: ${insight.riskScore.toFixed(2)})`
        );
      }
    }

    const systemLines = scores.map(
      (s) => `- ${s.category}: ${(s.score * 100).toFixed(0)}% health score`
    );

    const testDate = new Date(session.testDate).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    const prompt = `You are a health education assistant providing an observational summary of blood test results. Write a 2-3 sentence health narrative for these results. Be factual, calm, and use non-medical educational language.

Test date: ${testDate}

Priority biomarkers requiring attention:
${biomarkerDetails.join("\n") || "- All biomarkers within normal ranges"}

System health scores:
${systemLines.join("\n") || "- No system scores available"}

STRICT RULES — you MUST follow these without exception:
1. Never recommend supplements, vitamins, or specific nutritional products
2. Never provide dosage, dose, or treatment recommendations of any kind
3. Never use the words "diagnose", "diagnosis", "treat", "treatment", "medication", "prescription", "supplement"
4. Never say "you should take", "recommended dose", "take X mg", or similar directive language
5. Use phrases like "may be associated with", "may indicate", "could suggest", "is often related to"
6. Keep language observational and educational — describe what the data shows, not what to do
7. Do not mention specific medical conditions as diagnoses — only as educational context

Respond ONLY with the narrative text. No JSON, no lists, no headers — just 2-3 plain sentences.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const raw = (response.text ?? "").trim();

    if (!raw || raw.length < 50) {
      console.error("Health story too short or empty:", raw.length);
      return null;
    }
    if (raw.startsWith("{") || raw.startsWith("[")) {
      console.error("Health story returned unexpected JSON shape — rejecting");
      return null;
    }
    if (raw.startsWith("-") || raw.startsWith("*") || raw.startsWith("#")) {
      console.error("Health story returned list/markdown format — rejecting");
      return null;
    }
    if (!raw.includes(".")) {
      console.error("Health story contains no complete sentences — rejecting");
      return null;
    }

    const narrative = raw
      .replace(/^```[a-z]*\n?/i, "")
      .replace(/\n?```$/i, "")
      .trim();

    await db.insert(healthStories).values({
      sessionId,
      narrative,
    }).onConflictDoUpdate({
      target: healthStories.sessionId,
      set: { narrative },
    });

    return narrative;
  } catch (error) {
    console.error("Error generating health story:", error);
    return null;
  }
}

export async function getLatestHealthStory(userId: string): Promise<string | null> {
  try {
    const latestSessionRow = await db
      .select({ id: bloodTestSessions.id })
      .from(bloodTestSessions)
      .where(eq(bloodTestSessions.userId, userId))
      .orderBy(desc(bloodTestSessions.testDate))
      .limit(1);

    if (latestSessionRow.length === 0) return null;
    const latestSessionId = latestSessionRow[0].id;

    const story = await db
      .select()
      .from(healthStories)
      .where(eq(healthStories.sessionId, latestSessionId))
      .limit(1);

    if (story.length > 0) return story[0].narrative;

    return generateHealthStory(latestSessionId);
  } catch (error) {
    console.error("Error fetching health story:", error);
    return null;
  }
}
