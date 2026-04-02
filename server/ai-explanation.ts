import { GoogleGenAI } from "@google/genai";
import { db } from "./db";
import { biomarkerExplanations, bloodTestResults, bloodTestSessions, trendSnapshots } from "@shared/schema";
import { eq, sql } from "drizzle-orm";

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
  biomarkerName: string
): Promise<BiomarkerExplanationOutput | null> {
  try {
    const latestSessionRow = await db.execute(
      sql`SELECT id FROM blood_test_sessions ORDER BY test_date DESC LIMIT 1`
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
      return existing[0].jsonOutput as BiomarkerExplanationOutput;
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
      .where(eq(trendSnapshots.biomarkerName, biomarkerName))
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

    const prompt = `You are a health education assistant. Explain this biomarker result to a health-conscious adult.

Biomarker: ${biomarkerName}
Current value: ${result.value} ${result.unit}
Reference range: ${refRange}
Status: ${result.status}
Trend: ${trendClassification}
Health system: ${systemCategory}

Respond ONLY with a JSON object in this exact format (no markdown, no extra text):
{
  "summary": "2-3 sentence plain-language explanation of what this biomarker measures and what this value means",
  "contributing_factors": ["factor 1", "factor 2", "factor 3"],
  "lifestyle_considerations": ["consideration 1", "consideration 2", "consideration 3"],
  "monitoring_note": "1 sentence about how often to monitor and what to watch for"
}

Rules:
- Do NOT provide medical dosing advice or prescriptions
- Do NOT recommend specific medications
- Keep language accessible and non-alarmist
- Focus on education and general wellness`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const text = (response.text ?? "").trim();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error("Gemini did not return valid JSON for", biomarkerName);
      return null;
    }

    let parsed: BiomarkerExplanationOutput;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      console.error("Failed to parse Gemini JSON for", biomarkerName);
      return null;
    }

    if (!parsed.summary || !parsed.contributing_factors || !parsed.lifestyle_considerations || !parsed.monitoring_note) {
      console.error("Gemini JSON missing required fields for", biomarkerName);
      return null;
    }

    await db.insert(biomarkerExplanations).values({
      biomarkerName,
      sessionId: latestSessionId,
      jsonOutput: parsed,
    });

    return parsed;
  } catch (error) {
    console.error("Error getting explanation for", biomarkerName, error);
    return null;
  }
}
