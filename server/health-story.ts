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

export interface HealthStoryOutput {
  narrative: string;
  confidence: "high" | "medium" | "low";
  confidenceReason: string;
}

function resolveConfidence(row: { narrative: string; confidence: string | null; confidenceReason: string | null }): HealthStoryOutput | null {
  // If dedicated columns are populated, use them directly
  if (row.confidence && ["high", "medium", "low"].includes(row.confidence)) {
    return {
      narrative: extractNarrative(row.narrative),
      confidence: row.confidence as "high" | "medium" | "low",
      confidenceReason: row.confidenceReason ?? "Based on available biomarker data.",
    };
  }

  // Legacy fallback: confidence was embedded as JSON in the narrative column
  try {
    const parsed = JSON.parse(row.narrative);
    if (parsed.narrative && typeof parsed.narrative === "string" && parsed.narrative.length > 0) {
      return {
        narrative: parsed.narrative,
        confidence: (["high", "medium", "low"].includes(parsed.confidence) ? parsed.confidence : "medium") as "high" | "medium" | "low",
        confidenceReason: parsed.confidenceReason ?? "Based on available biomarker data.",
      };
    }
  } catch {
    // Plain-text legacy narrative with no embedded confidence
    if (row.narrative && row.narrative.length > 0) {
      return { narrative: row.narrative, confidence: "medium", confidenceReason: "Generated from previously saved session data." };
    }
  }
  return null;
}

function extractNarrative(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    if (parsed.narrative && typeof parsed.narrative === "string") return parsed.narrative;
  } catch {
    // not JSON — plain text
  }
  return raw;
}

export async function generateHealthStory(sessionId: number): Promise<HealthStoryOutput | null> {
  try {
    const existing = await db
      .select()
      .from(healthStories)
      .where(eq(healthStories.sessionId, sessionId))
      .limit(1);

    if (existing.length > 0) {
      return resolveConfidence(existing[0]);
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

Respond ONLY with a JSON object in this exact format (no markdown, no extra text):
{
  "narrative": "2-3 plain sentences of observational health narrative",
  "confidence": "high" | "medium" | "low",
  "confidenceReason": "One sentence explaining the confidence level — e.g. how many biomarkers are available, data completeness, etc."
}

Confidence guidelines:
- "high": 3+ biomarkers with reference ranges, multiple system scores available
- "medium": 1-2 biomarkers available or limited system scores
- "low": No biomarkers with reference ranges, very limited data`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const raw = (response.text ?? "").trim();

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error("Health story did not return valid JSON");
      return null;
    }

    let parsed: { narrative: string; confidence: string; confidenceReason: string };
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      console.error("Health story JSON parse failed");
      return null;
    }

    const narrative = (parsed.narrative ?? "").trim();

    if (!narrative || narrative.length < 50) {
      console.error("Health story narrative too short:", narrative.length);
      return null;
    }

    const confidence = (["high", "medium", "low"].includes(parsed.confidence)
      ? parsed.confidence
      : "medium") as "high" | "medium" | "low";
    const confidenceReason = (parsed.confidenceReason ?? "").trim() || "Based on available biomarker data.";

    await db.insert(healthStories).values({
      sessionId,
      narrative,
      confidence,
      confidenceReason,
    }).onConflictDoUpdate({
      target: healthStories.sessionId,
      set: { narrative, confidence, confidenceReason },
    });

    return { narrative, confidence, confidenceReason };
  } catch (error) {
    console.error("Error generating health story:", error);
    return null;
  }
}

export async function getLatestHealthStory(userId: string): Promise<HealthStoryOutput | null> {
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

    if (story.length > 0) {
      return resolveConfidence(story[0]);
    }

    return generateHealthStory(latestSessionId);
  } catch (error) {
    console.error("Error fetching health story:", error);
    return null;
  }
}
