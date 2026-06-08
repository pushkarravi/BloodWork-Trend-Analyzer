import { and, desc, eq } from "drizzle-orm";
import { db } from "./db";
import {
  bloodTestResults,
  bloodTestSessions,
  insightScores,
  systemScores,
  trendSnapshots,
} from "@shared/schema";
import { getSystemCategory } from "./ai-explanation";
import {
  getConditionContextForBiomarkers,
  getUserHealthConditions,
  type UserConditionContextItem,
  type UserHealthConditionSummary,
} from "./health-conditions";

export type VitalScoreGrade = "A" | "B" | "C" | "D" | "F";
export type VitalScoreLabel = "Excellent" | "Good" | "Fair" | "Needs Attention" | "Critical";
export type MomentumDirection = "improving" | "stable" | "declining" | "insufficient_data";

export interface VitalScoreSystemBreakdown {
  key: string;
  label: string;
  score: number;
  weight: number;
  biomarkerCount: number;
  source: "system_scores" | "latest_results";
}

export interface VitalScoreSummary {
  score: number | null;
  grade: VitalScoreGrade | null;
  label: VitalScoreLabel | "Not Enough Data";
  confidence: "high" | "medium" | "low";
  calculatedAt: string;
  systemBreakdown: VitalScoreSystemBreakdown[];
  biomarkerCount: number;
  sessionId: number | null;
  sessionDate: string | null;
}

export interface MomentumSummary {
  direction: MomentumDirection;
  delta: number | null;
  percentage: number | null;
  label: string;
  currentScore: number | null;
  previousScore: number | null;
  currentSessionId: number | null;
  previousSessionId: number | null;
  comparedFrom: string | null;
  comparedTo: string | null;
}

export interface HealthOpportunity {
  biomarkerName: string;
  scoreImpact: number;
  estimatedVitalScoreGain: number;
  riskScore: number;
  confidenceScore: number;
  confidenceLevel: "high" | "medium" | "low";
  trendClassification: string | null;
  currentValue: number | null;
  unit: string | null;
  status: string | null;
  biomarkerCategory: string | null;
  systemCategory: string | null;
  rationale: string;
  conditionContext: UserConditionContextItem[];
}

export interface HealthIntelligenceResponse {
  vitalScore: VitalScoreSummary;
  momentum: MomentumSummary;
  opportunities: HealthOpportunity[];
  selectedConditions: UserHealthConditionSummary[];
}

type SessionRow = typeof bloodTestSessions.$inferSelect;
type ResultRow = typeof bloodTestResults.$inferSelect;
type SystemScoreRow = typeof systemScores.$inferSelect;

type WeightedSystemKey =
  | "cardiovascular"
  | "metabolic"
  | "liver"
  | "kidney"
  | "immune_inflammation"
  | "hormonal"
  | "nutritional";

const SYSTEM_WEIGHTS: Record<WeightedSystemKey, { label: string; weight: number }> = {
  cardiovascular: { label: "Cardiovascular", weight: 0.25 },
  metabolic: { label: "Metabolic", weight: 0.2 },
  liver: { label: "Liver", weight: 0.15 },
  kidney: { label: "Kidney", weight: 0.15 },
  immune_inflammation: { label: "Immune & Inflammation", weight: 0.1 },
  hormonal: { label: "Hormonal", weight: 0.1 },
  nutritional: { label: "Nutritional", weight: 0.05 },
};

const SYSTEM_ALIASES: Record<WeightedSystemKey, string[]> = {
  cardiovascular: ["cardiovascular", "cardiometabolic", "cardiac", "lipid", "lipid panel"],
  metabolic: ["metabolic", "glycemic", "diabetes", "glucose", "metabolic panel"],
  liver: ["liver", "hepatic", "liver panel"],
  kidney: ["kidney", "renal", "kidney panel"],
  immune_inflammation: [
    "immune",
    "inflammation",
    "inflammatory",
    "complete blood count",
    "cbc",
  ],
  hormonal: ["hormonal", "endocrine", "thyroid", "thyroid panel", "hormone panel"],
  nutritional: ["nutritional", "vitamin", "mineral", "vitamin & mineral", "iron studies"],
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round(value: number, decimals = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function normalizeStoredSystemScore(score: number): number {
  if (!Number.isFinite(score)) return 0;

  // Legacy/current system score rows may store deviation risk from 0-3 where lower is better.
  // Future rows may store a direct 0-100 health score. Support both formats safely.
  if (score <= 3) {
    return round(clamp(100 - (score / 3) * 100, 0, 100), 1);
  }

  return round(clamp(score, 0, 100), 1);
}

function healthScoreForResult(result: Pick<ResultRow, "value" | "referenceMin" | "referenceMax" | "status">): number {
  const value = Number(result.value);
  const refMin = result.referenceMin == null ? null : Number(result.referenceMin);
  const refMax = result.referenceMax == null ? null : Number(result.referenceMax);

  if (!Number.isFinite(value)) return 50;
  if (result.status === "critical") return 25;
  if (refMin == null && refMax == null) return result.status === "normal" ? 80 : 55;

  if (refMin != null && value < refMin) {
    const denominator = refMax != null && refMax > refMin ? refMax - refMin : Math.abs(refMin) || 1;
    return round(clamp(100 - ((refMin - value) / denominator) * 100, 20, 95), 1);
  }

  if (refMax != null && value > refMax) {
    const denominator = refMin != null && refMax > refMin ? refMax - refMin : Math.abs(refMax) || 1;
    return round(clamp(100 - ((value - refMax) / denominator) * 100, 20, 95), 1);
  }

  return 100;
}

function classifyVitalScore(score: number | null): { grade: VitalScoreGrade | null; label: VitalScoreSummary["label"] } {
  if (score == null) return { grade: null, label: "Not Enough Data" };
  if (score >= 90) return { grade: "A", label: "Excellent" };
  if (score >= 80) return { grade: "B", label: "Good" };
  if (score >= 70) return { grade: "C", label: "Fair" };
  if (score >= 60) return { grade: "D", label: "Needs Attention" };
  return { grade: "F", label: "Critical" };
}

function confidenceFromCounts(systemCount: number, biomarkerCount: number): "high" | "medium" | "low" {
  if (systemCount >= 5 && biomarkerCount >= 12) return "high";
  if (systemCount >= 3 && biomarkerCount >= 6) return "medium";
  return "low";
}

function mapNameToSystemKey(name: string | null | undefined): WeightedSystemKey | null {
  const normalized = String(name ?? "").toLowerCase();
  if (!normalized) return null;

  for (const [key, aliases] of Object.entries(SYSTEM_ALIASES) as [WeightedSystemKey, string[]][]) {
    if (aliases.some((alias) => normalized.includes(alias))) return key;
  }

  return null;
}

function mapResultToSystemKey(result: Pick<ResultRow, "biomarkerCategory">): WeightedSystemKey | null {
  const direct = mapNameToSystemKey(result.biomarkerCategory);
  if (direct) return direct;

  const systemCategory = getSystemCategory(result.biomarkerCategory ?? "Other");
  return mapNameToSystemKey(systemCategory);
}

function buildResultSystemBreakdown(results: ResultRow[]): VitalScoreSystemBreakdown[] {
  const grouped = new Map<WeightedSystemKey, number[]>();

  for (const result of results) {
    const systemKey = mapResultToSystemKey(result);
    if (!systemKey) continue;
    if (!grouped.has(systemKey)) grouped.set(systemKey, []);
    grouped.get(systemKey)!.push(healthScoreForResult(result));
  }

  return Array.from(grouped.entries()).map(([key, scores]) => ({
    key,
    label: SYSTEM_WEIGHTS[key].label,
    score: round(scores.reduce((sum, score) => sum + score, 0) / scores.length, 1),
    weight: SYSTEM_WEIGHTS[key].weight,
    biomarkerCount: scores.length,
    source: "latest_results" as const,
  }));
}

function buildStoredSystemBreakdown(scores: SystemScoreRow[]): VitalScoreSystemBreakdown[] {
  const grouped = new Map<WeightedSystemKey, { weightedScoreSum: number; biomarkerCount: number; rowCount: number }>();

  for (const scoreRow of scores) {
    const systemKey = mapNameToSystemKey(scoreRow.category);
    if (!systemKey) continue;
    const existing = grouped.get(systemKey) ?? { weightedScoreSum: 0, biomarkerCount: 0, rowCount: 0 };
    const count = Math.max(scoreRow.biomarkerCount ?? 0, 1);
    existing.weightedScoreSum += normalizeStoredSystemScore(scoreRow.score) * count;
    existing.biomarkerCount += count;
    existing.rowCount += 1;
    grouped.set(systemKey, existing);
  }

  return Array.from(grouped.entries()).map(([key, value]) => ({
    key,
    label: SYSTEM_WEIGHTS[key].label,
    score: round(value.weightedScoreSum / Math.max(value.biomarkerCount, 1), 1),
    weight: SYSTEM_WEIGHTS[key].weight,
    biomarkerCount: value.biomarkerCount,
    source: "system_scores" as const,
  }));
}

function mergeBreakdowns(
  storedBreakdown: VitalScoreSystemBreakdown[],
  resultBreakdown: VitalScoreSystemBreakdown[],
): VitalScoreSystemBreakdown[] {
  const byKey = new Map<WeightedSystemKey, VitalScoreSystemBreakdown>();

  for (const item of resultBreakdown) {
    byKey.set(item.key as WeightedSystemKey, item);
  }

  // Prefer persisted system scores for any category the current engine already covers, and use
  // latest-result derived categories to fill the broader Health Intelligence model.
  for (const item of storedBreakdown) {
    byKey.set(item.key as WeightedSystemKey, item);
  }

  return Object.keys(SYSTEM_WEIGHTS)
    .map((key) => byKey.get(key as WeightedSystemKey))
    .filter((item): item is VitalScoreSystemBreakdown => Boolean(item));
}

function calculateVitalScoreFromBreakdown(
  systemBreakdown: VitalScoreSystemBreakdown[],
): { score: number | null; weightedCoverage: number } {
  const totalWeight = systemBreakdown.reduce((sum, item) => sum + item.weight, 0);
  if (totalWeight <= 0) return { score: null, weightedCoverage: 0 };

  const weightedScore = systemBreakdown.reduce((sum, item) => sum + item.score * item.weight, 0) / totalWeight;
  return { score: round(weightedScore, 1), weightedCoverage: round(totalWeight, 2) };
}

async function getLatestSessions(userId: string, limit: number): Promise<SessionRow[]> {
  return db
    .select()
    .from(bloodTestSessions)
    .where(eq(bloodTestSessions.userId, userId))
    .orderBy(desc(bloodTestSessions.testDate))
    .limit(limit);
}

async function getResultsForSession(sessionId: number): Promise<ResultRow[]> {
  return db
    .select()
    .from(bloodTestResults)
    .where(and(eq(bloodTestResults.sessionId, sessionId), eq(bloodTestResults.isDerived, false)));
}

async function calculateSessionVitalScore(
  userId: string,
  session: SessionRow | null,
  options: { includeStoredScores?: boolean } = {},
): Promise<VitalScoreSummary> {
  const calculatedAt = new Date().toISOString();

  if (!session) {
    return {
      score: null,
      grade: null,
      label: "Not Enough Data",
      confidence: "low",
      calculatedAt,
      systemBreakdown: [],
      biomarkerCount: 0,
      sessionId: null,
      sessionDate: null,
    };
  }

  const [results, storedScores] = await Promise.all([
    getResultsForSession(session.id),
    options.includeStoredScores
      ? db.select().from(systemScores).where(eq(systemScores.userId, userId))
      : Promise.resolve([] as SystemScoreRow[]),
  ]);

  const resultBreakdown = buildResultSystemBreakdown(results);
  const storedBreakdown = options.includeStoredScores ? buildStoredSystemBreakdown(storedScores) : [];
  const systemBreakdown = mergeBreakdowns(storedBreakdown, resultBreakdown);
  const { score } = calculateVitalScoreFromBreakdown(systemBreakdown);
  const classification = classifyVitalScore(score);

  return {
    score,
    grade: classification.grade,
    label: classification.label,
    confidence: confidenceFromCounts(systemBreakdown.length, results.length),
    calculatedAt,
    systemBreakdown,
    biomarkerCount: results.length,
    sessionId: session.id,
    sessionDate: new Date(session.testDate).toISOString(),
  };
}

export async function computeVitalScore(userId: string): Promise<VitalScoreSummary> {
  const [latestSession] = await getLatestSessions(userId, 1);
  return calculateSessionVitalScore(userId, latestSession ?? null, { includeStoredScores: true });
}

export async function computeMomentum(userId: string): Promise<MomentumSummary> {
  const sessions = await getLatestSessions(userId, 2);
  const currentSession = sessions[0] ?? null;
  const previousSession = sessions[1] ?? null;

  if (!currentSession || !previousSession) {
    return {
      direction: "insufficient_data",
      delta: null,
      percentage: null,
      label: "Add another blood test to see whether your health score is improving.",
      currentScore: null,
      previousScore: null,
      currentSessionId: currentSession?.id ?? null,
      previousSessionId: null,
      comparedFrom: null,
      comparedTo: currentSession ? new Date(currentSession.testDate).toISOString() : null,
    };
  }

  const [current, previous] = await Promise.all([
    calculateSessionVitalScore(userId, currentSession, { includeStoredScores: true }),
    calculateSessionVitalScore(userId, previousSession, { includeStoredScores: false }),
  ]);

  if (current.score == null || previous.score == null) {
    return {
      direction: "insufficient_data",
      delta: null,
      percentage: null,
      label: "Not enough comparable biomarker data to calculate momentum yet.",
      currentScore: current.score,
      previousScore: previous.score,
      currentSessionId: currentSession.id,
      previousSessionId: previousSession.id,
      comparedFrom: new Date(previousSession.testDate).toISOString(),
      comparedTo: new Date(currentSession.testDate).toISOString(),
    };
  }

  const delta = round(current.score - previous.score, 1);
  const percentage = previous.score === 0 ? null : round((delta / previous.score) * 100, 1);
  const direction: MomentumDirection = delta >= 2 ? "improving" : delta <= -2 ? "declining" : "stable";
  const label =
    direction === "improving"
      ? `VitalScore improved by ${Math.abs(delta).toFixed(1)} points since your last test.`
      : direction === "declining"
        ? `VitalScore declined by ${Math.abs(delta).toFixed(1)} points since your last test.`
        : "VitalScore is stable since your last test.";

  return {
    direction,
    delta,
    percentage,
    label,
    currentScore: current.score,
    previousScore: previous.score,
    currentSessionId: currentSession.id,
    previousSessionId: previousSession.id,
    comparedFrom: new Date(previousSession.testDate).toISOString(),
    comparedTo: new Date(currentSession.testDate).toISOString(),
  };
}

function trendImprovability(trendClassification: string | null | undefined): number {
  if (trendClassification === "worsening") return 1;
  if (trendClassification === "stable") return 0.85;
  if (trendClassification === "improving") return 0.55;
  return 0.7;
}

function statusImprovability(status: string | null | undefined): number {
  if (status === "critical") return 1.1;
  if (status === "high" || status === "low") return 1;
  return 0.65;
}

function confidenceLevel(confidenceScore: number): "high" | "medium" | "low" {
  if (confidenceScore >= 0.7) return "high";
  if (confidenceScore >= 0.4) return "medium";
  return "low";
}

function opportunityRationale(
  biomarkerName: string,
  status: string | null,
  trendClassification: string | null,
  estimatedGain: number,
): string {
  const statusPhrase = status && status !== "normal" ? `${status} result` : "risk signal";
  const trendPhrase =
    trendClassification === "worsening"
      ? "and it is moving in the wrong direction"
      : trendClassification === "improving"
        ? "even though it is already improving"
        : "and it has room to improve";

  return `${biomarkerName} is a high-leverage ${statusPhrase} ${trendPhrase}. Improving it could add about ${estimatedGain.toFixed(1)} VitalScore points.`;
}

export async function computeOpportunities(userId: string, limit = 5): Promise<HealthOpportunity[]> {
  const [latestSession] = await getLatestSessions(userId, 1);
  if (!latestSession) return [];

  const [insights, trends, results] = await Promise.all([
    db
      .select()
      .from(insightScores)
      .where(eq(insightScores.userId, userId))
      .orderBy(insightScores.rank),
    db.select().from(trendSnapshots).where(eq(trendSnapshots.userId, userId)),
    getResultsForSession(latestSession.id),
  ]);

  const trendMap = new Map(trends.map((trend) => [trend.biomarkerName, trend]));
  const resultMap = new Map(results.map((result) => [result.biomarkerName, result]));
  const conditionContextByBiomarker = await getConditionContextForBiomarkers(
    userId,
    insights.map((insight) => insight.biomarkerName),
  );

  const scored = insights.map((insight) => {
    const result = resultMap.get(insight.biomarkerName);
    const trend = trendMap.get(insight.biomarkerName);
    const systemKey = result ? mapResultToSystemKey(result) : null;
    const systemWeight = systemKey ? SYSTEM_WEIGHTS[systemKey].weight : 0.1;
    const riskMagnitude = insight.riskScore <= 1 ? insight.riskScore * 100 : insight.riskScore;
    const normalizedRisk = clamp(riskMagnitude / 100, 0, 1.5);
    const confidence = clamp(insight.confidenceScore ?? 0, 0.25, 1);
    const improvability = trendImprovability(trend?.trendClassification) * statusImprovability(result?.status);
    const scoreImpact = normalizedRisk * systemWeight * improvability * confidence;
    const estimatedVitalScoreGain = round(clamp(scoreImpact * 18, 0.3, 6), 1);
    const riskScore = round(riskMagnitude, 1);

    return {
      biomarkerName: insight.biomarkerName,
      scoreImpact: round(scoreImpact * 100, 1),
      estimatedVitalScoreGain,
      riskScore,
      confidenceScore: round(insight.confidenceScore ?? 0, 2),
      confidenceLevel: confidenceLevel(insight.confidenceScore ?? 0),
      trendClassification: trend?.trendClassification ?? null,
      currentValue: result?.value ?? null,
      unit: result?.unit ?? null,
      status: result?.status ?? null,
      biomarkerCategory: result?.biomarkerCategory ?? null,
      systemCategory: result ? getSystemCategory(result.biomarkerCategory ?? "Other") : null,
      rationale: opportunityRationale(
        insight.biomarkerName,
        result?.status ?? null,
        trend?.trendClassification ?? null,
        estimatedVitalScoreGain,
      ),
      conditionContext: conditionContextByBiomarker.get(insight.biomarkerName) ?? [],
    } satisfies HealthOpportunity;
  });

  return scored
    .sort((a, b) => b.scoreImpact - a.scoreImpact)
    .slice(0, limit);
}

export async function getHealthIntelligence(userId: string): Promise<HealthIntelligenceResponse> {
  const [vitalScore, momentum, opportunities, selectedConditions] = await Promise.all([
    computeVitalScore(userId),
    computeMomentum(userId),
    computeOpportunities(userId, 5),
    getUserHealthConditions(userId),
  ]);

  return { vitalScore, momentum, opportunities, selectedConditions };
}

export const healthIntelligenceSystemWeights = SYSTEM_WEIGHTS;
