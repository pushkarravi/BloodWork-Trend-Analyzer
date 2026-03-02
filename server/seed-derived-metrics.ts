import { db } from "./db";
import { derivedMetrics } from "@shared/schema";
import { sql } from "drizzle-orm";

const SEED_DATA = [
  {
    name: "TG/HDL Ratio",
    requiredBiomarkers: ["Triglycerides", "HDL Cholesterol"],
    formulaKey: "tg_hdl_ratio",
    outputUnit: "ratio",
    riskThresholds: {
      optimal: { max: 2 },
      borderline: { min: 2, max: 4 },
      high: { min: 4 },
    },
  },
  {
    name: "Non-HDL Cholesterol",
    requiredBiomarkers: ["Total Cholesterol", "HDL Cholesterol"],
    formulaKey: "non_hdl",
    outputUnit: "mg/dL",
    riskThresholds: {
      optimal: { max: 130 },
      borderline: { min: 130, max: 160 },
      high: { min: 160 },
    },
  },
  {
    name: "Estimated Avg Glucose",
    requiredBiomarkers: ["Hemoglobin A1c"],
    formulaKey: "eag",
    outputUnit: "mg/dL",
    riskThresholds: {
      optimal: { max: 126 },
      borderline: { min: 126, max: 154 },
      high: { min: 154 },
    },
  },
];

async function seed() {
  console.log("Seeding derived metrics...");
  for (const metric of SEED_DATA) {
    await db
      .insert(derivedMetrics)
      .values(metric)
      .onConflictDoNothing({ target: derivedMetrics.name });
  }
  const count = await db.select({ count: sql<number>`count(*)` }).from(derivedMetrics);
  console.log(`Derived metrics seeded. Total: ${count[0].count}`);
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
