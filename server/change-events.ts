import { db } from "./db";
import { bloodTestResults, bloodTestSessions, changeEvents, trendSnapshots } from "@shared/schema";
import { eq, asc, and } from "drizzle-orm";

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

export async function detectChangeEvents(sessionId: number): Promise<void> {
  try {
    const allSessions = await db
      .select({ id: bloodTestSessions.id })
      .from(bloodTestSessions)
      .orderBy(asc(bloodTestSessions.testDate));

    const currentIndex = allSessions.findIndex((s) => s.id === sessionId);
    if (currentIndex <= 0) return;

    const prevSessionId = allSessions[currentIndex - 1].id;

    const currResults = await db
      .select()
      .from(bloodTestResults)
      .where(and(eq(bloodTestResults.sessionId, sessionId), eq(bloodTestResults.isDerived, false)));

    const prevResults = await db
      .select()
      .from(bloodTestResults)
      .where(and(eq(bloodTestResults.sessionId, prevSessionId), eq(bloodTestResults.isDerived, false)));

    const prevMap = new Map(prevResults.map((r) => [r.biomarkerName, r]));

    const trends = await db.select().from(trendSnapshots);
    const trendMap = new Map(trends.map((t) => [t.biomarkerName, t]));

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
        const eventType = change > 0 ? "significant_increase" : "significant_decrease";
        const verb = change < 0 ? "improved" : "increased";
        const qualifier =
          curr.biomarkerName.toLowerCase().includes("cholesterol") ||
          curr.biomarkerName.toLowerCase().includes("triglyceride") ||
          curr.biomarkerName.toLowerCase().includes("glucose")
            ? change < 0
              ? "improved"
              : "increased"
            : direction;
        events.push({
          sessionId,
          biomarkerName: curr.biomarkerName,
          eventType,
          description: `${curr.biomarkerName} ${qualifier} ${absChange}% since last test (${fmt(prev.value)} → ${fmt(curr.value)} ${unit})`,
          magnitude: change,
        });
      }

      const trend = trendMap.get(curr.biomarkerName);
      if (trend && absChange >= 5 && trend.slope !== 0) {
        // Use the stored slope (computed from all prior sessions) to determine
        // the established trend direction, then compare against this session's
        // actual delta to detect a genuine reversal.
        const priorTrendUp = trend.slope > 0;   // was trending upward
        const priorTrendDown = trend.slope < 0; // was trending downward
        const nowMovingDown = change < -5;
        const nowMovingUp = change > 5;

        const isReversal = (priorTrendUp && nowMovingDown) || (priorTrendDown && nowMovingUp);

        if (isReversal) {
          const existingEvent = events.find(
            (e) => e.biomarkerName === curr.biomarkerName
          );
          if (!existingEvent) {
            const dirLabel = nowMovingDown ? "declined" : "rose";
            events.push({
              sessionId,
              biomarkerName: curr.biomarkerName,
              eventType: "trend_reversal",
              description: `${curr.biomarkerName} trend reversed — previously ${priorTrendUp ? "rising" : "falling"}, now ${dirLabel} ${absChange}% (${fmt(prev.value)} → ${fmt(curr.value)} ${unit})`,
              magnitude: change,
            });
          }
        }
      }
    }

    if (events.length > 0) {
      await db.insert(changeEvents).values(events);
    }
  } catch (error) {
    console.error("Error detecting change events:", error);
  }
}
