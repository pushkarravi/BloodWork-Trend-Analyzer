import { GoogleGenAI } from "@google/genai";
import { db } from "./db";
import { biomarkerExplanations, bloodTestResults, bloodTestSessions, trendSnapshots } from "@shared/schema";
import { eq, sql, and } from "drizzle-orm";

const ai = new GoogleGenAI({
  apiKey: process.env.AI_INTEGRATIONS_GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "",
    baseUrl: process.env.AI_INTEGRATIONS_GEMINI_BASE_URL,
  },
});

export interface BiomarkerExplanationOutput {
  summary: string;
  contributing_factors: string[];
  lifestyle_considerations: string[];
  monitoring_note: string;
  confidence: "high" | "medium" | "low";
  confidenceReason: string;
}

const SYSTEM_CATEGORY_MAP: Record<string, string> = {
  "Lipid Panel": "Cardiometabolic",
  "Cardiac": "Cardiometabolic",
  "Metabolic Panel": "Glycemic",
  "Diabetes": "Glycemic",
  "Inflammation": "Inflammatory",
  "Complete Blood Count": "Hematologic",
  "Liver Panel": "Hepatic",
  "Kidney Panel": "Renal",
  "Thyroid Panel": "Endocrine",
  "Hormone Panel": "Endocrine",
  "Vitamin & Mineral": "Nutritional",
  "Iron Studies": "Hematologic",
  "Derived Metrics": "Derived",
  "Other": "General",
};

export function getSystemCategory(biomarkerCategory: string): string {
  return SYSTEM_CATEGORY_MAP[biomarkerCategory] ?? "General";
}

export async function getOrCreateExplanation(
  biomarkerName: string,
  userId: string,
): Promise<BiomarkerExplanationOutput | null> {
  try {
    const latestSessionRow = await db.execute(
      sql`SELECT id FROM blood_test_sessions WHERE user_id = ${userId} ORDER BY test_date DESC LIMIT 1`
    );
    const sessionRows = latestSessionRow.rows as { id: number }[];
    if (sessionRows.length === 0) return null;
    const latestSessionId = sessionRows[0].id;

    const existing = await db
      .select()
      .from(biomarkerExplanations)
      .where(
        sql`biomarker_name = ${biomarkerName} AND session_id = ${latestSessionId}`
      )
      .limit(1);

    if (existing.length > 0) {
      const cached = existing[0].jsonOutput as any;
      return {
        summary: cached.summary,
        contributing_factors: cached.contributing_factors,
        lifestyle_considerations: cached.lifestyle_considerations,
        monitoring_note: cached.monitoring_note,
        confidence: (["high", "medium", "low"].includes(cached.confidence) ? cached.confidence : "medium") as "high" | "medium" | "low",
        confidenceReason: cached.confidenceReason ?? "Based on available biomarker data.",
      };
    }

    const resultRows = await db
      .select()
      .from(bloodTestResults)
      .where(
        sql`session_id = ${latestSessionId} AND biomarker_name = ${biomarkerName}`
      )
      .limit(1);

    if (resultRows.length === 0) return null;
    const result = resultRows[0];

    const trendRows = await db
      .select()
      .from(trendSnapshots)
      .where(
        and(
          eq(trendSnapshots.biomarkerName, biomarkerName),
          eq(trendSnapshots.userId, userId),
        )
      )
      .limit(1);

    const trend = trendRows[0];
    const trendClassification = trend?.trendClassification ?? "stable";
    const systemCategory = getSystemCategory(result.biomarkerCategory);

    const refRange =
      result.referenceMin != null && result.referenceMax != null
        ? `${result.referenceMin}–${result.referenceMax} ${result.unit}`
        : result.referenceMax != null
        ? `< ${result.referenceMax} ${result.unit}`
        : result.referenceMin != null
        ? `> ${result.referenceMin} ${result.unit}`
        : "not specified";

    const prompt = `You are a health education assistant. Explain this biomarker result to a health-conscious adult using strictly observational, educational language.

Biomarker: ${biomarkerName}
Current value: ${result.value} ${result.unit}
Reference range: ${refRange}
Status: ${result.status}
Trend: ${trendClassification}
Health system: ${systemCategory}

Respond ONLY with a JSON object in this exact format (no markdown, no extra text):
{
  "summary": "2-3 sentence plain-language explanation of what this biomarker measures and what this value may indicate. Use 'may be associated with' or 'may indicate' framing.",
  "contributing_factors": ["factor 1 using 'is associated with' or 'may relate to' phrasing", "factor 2", "factor 3"],
  "lifestyle_considerations": ["general lifestyle factor 1 (not a specific supplement or dose)", "factor 2", "factor 3"],
  "monitoring_note": "1 sentence about monitoring frequency using 'may be worth' or 'could be helpful' phrasing",
  "confidence": "high" | "medium" | "low",
  "confidenceReason": "One sentence explaining confidence — e.g. whether a reference range is available, how well-studied this biomarker is, data completeness."
}

STRICT LANGUAGE RULES — every field MUST follow these:
1. NEVER mention supplements, vitamins, herbs, or specific nutritional products by name
2. NEVER provide dosage, dose amounts, or treatment recommendations
3. NEVER use the words: diagnose, diagnosis, treat, treatment, medication, prescription, supplement, dose, mg, IU, mcg
4. NEVER use directive phrases: "you should take", "recommended dose", "take X", "start taking", "stop taking"
5. USE phrases like: "may be associated with", "may indicate", "could suggest", "is often related to", "may be worth discussing with a healthcare provider"
6. KEEP language educational and observational — describe patterns, not prescriptions
7. Do NOT name specific medical conditions as personal diagnoses — only as educational population-level context

Confidence guidelines:
- "high": well-established biomarker with a reference range, extensive research base
- "medium": reference range available but limited trend data, or moderately studied biomarker
- "low": no reference range available, rare biomarker, or highly context-dependent interpretation`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const text = (response.text ?? "").trim();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error("Gemini did not return valid JSON for", biomarkerName);
      throw new Error("MODEL_FORMAT_ERROR");
    }

    let parsed: BiomarkerExplanationOutput;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      console.error("Failed to parse Gemini JSON for", biomarkerName);
      throw new Error("MODEL_FORMAT_ERROR");
    }

    if (!parsed.summary || !parsed.contributing_factors || !parsed.lifestyle_considerations || !parsed.monitoring_note) {
      console.error("Gemini JSON missing required fields for", biomarkerName);
      throw new Error("MODEL_FORMAT_ERROR");
    }

    if (!["high", "medium", "low"].includes(parsed.confidence)) {
      parsed.confidence = "medium";
    }
    if (!parsed.confidenceReason) {
      parsed.confidenceReason = "Based on available biomarker data.";
    }

    await db.insert(biomarkerExplanations).values({
      biomarkerName,
      sessionId: latestSessionId,
      jsonOutput: parsed,
    });

    return parsed;
  } catch (error: any) {
    if (error?.message === "MODEL_FORMAT_ERROR") {
      throw error;
    }
    console.error("Error getting explanation for", biomarkerName, error);
    return null;
  }
}
