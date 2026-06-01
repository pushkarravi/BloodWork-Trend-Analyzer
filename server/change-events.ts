import { db } from "./db";
import { bloodTestResults, bloodTestSessions, changeEvents } from "@shared/schema";
import { eq, asc, and, inArray } from "drizzle-orm";

function fmt(value: number): string {
  return value % 1 === 0 ? value.toString() : value.toFixed(1);
}

function pct(prev: number, curr: number): number {
  if (prev === 0) return 0;
  return Math.round(((curr - prev) / Math.abs(prev)) * 100 * 10) / 10;
}

function isInRange(value: number, refMin: number | null, refMax: number | null): boolean {
  if (refMin != null && value < refMin) return false;
  if (refMax != null && value > refMax) return false;
  return true;
}

function linearSlope(points: number[]): number {
  const n = points.length;
  if (n < 2) return 0;
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += i; sumY += points[i]; sumXY += i * points[i]; sumX2 += i * i;
  }
  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return 0;
  return (n * sumXY - sumX * sumY) / denom;
}

export async function detectChangeEvents(sessionId: number, userId: string): Promise<void> {
  try {
    // Scope session list to this user — prevents cross-user session comparisons
    const allSessions = await db
      .select({ id: bloodTestSessions.id })
      .from(bloodTestSessions)
      .where(eq(bloodTestSessions.userId, userId))
      .orderBy(asc(bloodTestSessions.testDate));

    const currentIndex = allSessions.findIndex((s) => s.id === sessionId);
    if (currentIndex <= 0) return;

    const prevSessionId = allSessions[currentIndex - 1].id;
    const priorSessionIds = allSessions.slice(0, currentIndex).map((s) => s.id);

    const currResults = await db
      .select()
      .from(bloodTestResults)
      .where(and(eq(bloodTestResults.sessionId, sessionId), eq(bloodTestResults.isDerived, false)));

    const prevResults = await db
      .select()
      .from(bloodTestResults)
      .where(and(eq(bloodTestResults.sessionId, prevSessionId), eq(bloodTestResults.isDerived, false)));

    const prevMap = new Map(prevResults.map((r) => [r.biomarkerName, r]));

    // Query prior-session values ordered by test date so the slope computed
    // from these points reflects the actual chronological trend before this session.
    const priorHistoryRows = await db
      .select({
        biomarkerName: bloodTestResults.biomarkerName,
        value: bloodTestResults.value,
        testDate: bloodTestSessions.testDate,
      })
      .from(bloodTestResults)
      .innerJoin(bloodTestSessions, eq(bloodTestResults.sessionId, bloodTestSessions.id))
      .where(and(
        inArray(bloodTestResults.sessionId, priorSessionIds),
        eq(bloodTestResults.isDerived, false)
      ))
      .orderBy(asc(bloodTestSessions.testDate));

    const priorByBiomarker = new Map<string, number[]>();
    for (const row of priorHistoryRows) {
      const arr = priorByBiomarker.get(row.biomarkerName) ?? [];
      arr.push(row.value);
      priorByBiomarker.set(row.biomarkerName, arr);
    }

    const events: {
      sessionId: number;
      biomarkerName: string;
      eventType: string;
      description: string;
      magnitude: number | null;
    }[] = [];

    for (const curr of currResults) {
      const prev = prevMap.get(curr.biomarkerName);
      if (!prev) continue;

      const change = pct(prev.value, curr.value);
      const absChange = Math.abs(change);
      const direction = change > 0 ? "increased" : "decreased";
      const unit = curr.unit;
      const prevInRange = isInRange(prev.value, prev.referenceMin, prev.referenceMax);
      const currInRange = isInRange(curr.value, curr.referenceMin, curr.referenceMax);

      if (!prevInRange && currInRange) {
        events.push({
          sessionId,
          biomarkerName: curr.biomarkerName,
          eventType: "threshold_returned",
          description: `${curr.biomarkerName} returned to normal range (${fmt(curr.value)} ${unit})`,
          magnitude: change,
        });
      } else if (prevInRange && !currInRange) {
        const rangeDir = curr.referenceMax != null && curr.value > curr.referenceMax ? "above" : "below";
        events.push({
          sessionId,
          biomarkerName: curr.biomarkerName,
          eventType: `threshold_crossed_${rangeDir === "above" ? "high" : "low"}`,
          description: `${curr.biomarkerName} moved ${rangeDir} normal range (${fmt(curr.value)} ${unit})`,
          magnitude: change,
        });
      } else if (absChange >= 10) {
        const qualifier =
          curr.biomarkerName.toLowerCase().includes("cholesterol") ||
          curr.biomarkerName.toLowerCase().includes("triglyceride") ||
          curr.biomarkerName.toLowerCase().includes("glucose")
            ? change < 0 ? "improved" : "increased"
            : direction;
        events.push({
          sessionId,
          biomarkerName: curr.biomarkerName,
          eventType: change > 0 ? "significant_increase" : "significant_decrease",
          description: `${curr.biomarkerName} ${qualifier} ${absChange}% since last test (${fmt(prev.value)} → ${fmt(curr.value)} ${unit})`,
          magnitude: change,
        });
      }

      // Trend reversal: compare slope computed from prior sessions only (excluding current)
      // against the direction of this session's change.
      const priorValues = priorByBiomarker.get(curr.biomarkerName) ?? [];
      if (priorValues.length >= 2 && absChange >= 5) {
        const priorSlope = linearSlope(priorValues);
        const isReversal =
          (priorSlope > 0 && change < -5) ||
          (priorSlope < 0 && change > 5);

        if (isReversal) {
          const noEventYet = !events.find((e) => e.biomarkerName === curr.biomarkerName);
          if (noEventYet) {
            const dirLabel = change < 0 ? "declined" : "rose";
            events.push({
              sessionId,
              biomarkerName: curr.biomarkerName,
              eventType: "trend_reversal",
              description: `${curr.biomarkerName} trend reversed — previously ${priorSlope > 0 ? "rising" : "falling"}, now ${dirLabel} ${absChange}% (${fmt(prev.value)} → ${fmt(curr.value)} ${unit})`,
              magnitude: change,
            });
          }
        }
      }
    }

    if (events.length > 0) {
      const existing = await db
        .select({ biomarkerName: changeEvents.biomarkerName, eventType: changeEvents.eventType })
        .from(changeEvents)
        .where(eq(changeEvents.sessionId, sessionId));

      const existingKeys = new Set(existing.map((e) => `${e.biomarkerName}:${e.eventType}`));
      const newEvents = events.filter((e) => !existingKeys.has(`${e.biomarkerName}:${e.eventType}`));

      if (newEvents.length > 0) {
        await db.insert(changeEvents).values(newEvents);
      }
    }
  } catch (error) {
    console.error("Error detecting change events:", error);
  }
}
