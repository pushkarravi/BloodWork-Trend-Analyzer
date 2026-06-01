import { GoogleGenAI } from "@google/genai";
import { db } from "./db";
import {
  timelineNarratives,
  changeEvents,
  systemScores,
  bloodTestSessions,
} from "@shared/schema";
import { eq, desc } from "drizzle-orm";

const ai = new GoogleGenAI({
  apiKey: process.env.AI_INTEGRATIONS_GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "",
    baseUrl: process.env.AI_INTEGRATIONS_GEMINI_BASE_URL,
  },
});

export interface TimelineNarrativeEntry {
  sessionId: number;
  sessionDate: Date;
  narrativeText: string;
  sentiment: "improving" | "worsening" | "mixed" | "stable";
  generatedAt: Date;
}

export async function generateTimelineNarrative(sessionId: number): Promise<void> {
  try {
    const sessionRow = await db
      .select()
      .from(bloodTestSessions)
      .where(eq(bloodTestSessions.id, sessionId))
      .limit(1);

    if (sessionRow.length === 0) return;
    const session = sessionRow[0];
    const userId = session.userId;

    const existing = await db
      .select()
      .from(timelineNarratives)
      .where(eq(timelineNarratives.sessionId, sessionId))
      .limit(1);

    if (existing.length > 0) {
      const latestEvent = await db
        .select({ createdAt: changeEvents.createdAt })
        .from(changeEvents)
        .where(eq(changeEvents.sessionId, sessionId))
        .orderBy(desc(changeEvents.createdAt))
        .limit(1);

      const narrativeAge = existing[0].generatedAt;
      const latestEventTime = latestEvent[0]?.createdAt;

      if (!latestEventTime || latestEventTime <= narrativeAge) {
        return;
      }
    }

    const events = await db
      .select()
      .from(changeEvents)
      .where(eq(changeEvents.sessionId, sessionId));

    const scores = userId
      ? await db.select().from(systemScores).where(eq(systemScores.userId, userId))
      : [];

    const testDate = new Date(session.testDate).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
    });

    let sentimentLabel: "improving" | "worsening" | "mixed" | "stable" = "stable";

    if (events.length === 0) {
      const narrativeText = `Results were stable. No significant changes detected.`;
      await db
        .insert(timelineNarratives)
        .values({ sessionId, narrativeText, sentiment: "stable" })
        .onConflictDoUpdate({
          target: timelineNarratives.sessionId,
          set: { narrativeText, sentiment: "stable", generatedAt: new Date() },
        });
      return;
    }

    const positiveEvents = events.filter((e) =>
      e.eventType === "threshold_returned" || e.eventType === "significant_decrease"
    );
    const negativeEvents = events.filter((e) =>
      e.eventType === "threshold_crossed_high" ||
      e.eventType === "threshold_crossed_low" ||
      e.eventType === "significant_increase"
    );

    if (positiveEvents.length > 0 && negativeEvents.length === 0) {
      sentimentLabel = "improving";
    } else if (negativeEvents.length > 0 && positiveEvents.length === 0) {
      sentimentLabel = "worsening";
    } else if (positiveEvents.length > 0 && negativeEvents.length > 0) {
      sentimentLabel = "mixed";
    } else {
      sentimentLabel = "stable";
    }

    const eventLines = events
      .map((e) => `- ${e.description}`)
      .join("\n");

    const scoreLines = scores.length > 0
      ? scores.map((s) => `- ${s.category}: score ${(s.score * 100).toFixed(0)}`).join("\n")
      : "- No system scores available";

    const prompt = `You are a health education assistant. Write a 1-2 sentence plain-language summary of what changed in this blood test session compared to the previous one. Be factual, calm, and observational. Do not recommend supplements, treatments, or medications.

Session: ${testDate}

Change events detected:
${eventLines}

System health scores (current):
${scoreLines}

STRICT RULES:
1. Never recommend supplements, vitamins, or treatments
2. Use observational language: "improved", "decreased", "moved into optimal range", "returned to normal"
3. Do not say "you should" or use directive language
4. Do not mention specific medical conditions as diagnoses
5. Keep it to 1-2 sentences maximum

Respond with ONLY a JSON object in this exact format (no markdown):
{
  "narrativeText": "1-2 plain observational sentences",
  "sentiment": "improving" | "worsening" | "mixed" | "stable"
}`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const raw = (response.text ?? "").trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error("Timeline narrative did not return valid JSON for session", sessionId);
      return;
    }

    let parsed: { narrativeText: string; sentiment: string };
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      console.error("Timeline narrative JSON parse failed for session", sessionId);
      return;
    }

    const narrativeText = (parsed.narrativeText ?? "").trim();
    if (!narrativeText) return;

    const validSentiments = ["improving", "worsening", "mixed", "stable"] as const;
    const sentiment = (validSentiments.includes(parsed.sentiment as any)
      ? parsed.sentiment
      : sentimentLabel) as "improving" | "worsening" | "mixed" | "stable";

    await db
      .insert(timelineNarratives)
      .values({ sessionId, narrativeText, sentiment })
      .onConflictDoUpdate({
        target: timelineNarratives.sessionId,
        set: { narrativeText, sentiment, generatedAt: new Date() },
      });
  } catch (error) {
    console.error("Error generating timeline narrative for session", sessionId, error);
  }
}

export async function getAllTimelineNarratives(userId: string): Promise<TimelineNarrativeEntry[]> {
  try {
    const rows = await db
      .select({
        sessionId: timelineNarratives.sessionId,
        narrativeText: timelineNarratives.narrativeText,
        sentiment: timelineNarratives.sentiment,
        generatedAt: timelineNarratives.generatedAt,
        sessionDate: bloodTestSessions.testDate,
      })
      .from(timelineNarratives)
      .innerJoin(bloodTestSessions, eq(timelineNarratives.sessionId, bloodTestSessions.id))
      .where(eq(bloodTestSessions.userId, userId))
      .orderBy(desc(bloodTestSessions.testDate));

    return rows.map((r) => ({
      sessionId: r.sessionId,
      sessionDate: r.sessionDate,
      narrativeText: r.narrativeText,
      sentiment: r.sentiment as "improving" | "worsening" | "mixed" | "stable",
      generatedAt: r.generatedAt,
    }));
  } catch (error) {
    console.error("Error fetching timeline narratives:", error);
    return [];
  }
}
