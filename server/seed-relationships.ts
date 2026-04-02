import { db } from "./db";
import { biomarkerRelationships } from "@shared/schema";

const RELATIONSHIPS = [
  {
    sourceBiomarker: "Triglycerides",
    targetBiomarker: "HDL Cholesterol",
    relationshipType: "inverse_correlation",
    weight: 0.8,
  },
  {
    sourceBiomarker: "Triglycerides",
    targetBiomarker: "Insulin Resistance",
    relationshipType: "correlation",
    weight: 0.7,
  },
  {
    sourceBiomarker: "LDL Cholesterol",
    targetBiomarker: "Cardiovascular Risk",
    relationshipType: "impact",
    weight: 0.9,
  },
  {
    sourceBiomarker: "Hemoglobin A1c",
    targetBiomarker: "Cardiovascular Risk",
    relationshipType: "impact",
    weight: 0.8,
  },
  {
    sourceBiomarker: "HDL Cholesterol",
    targetBiomarker: "Cardiovascular Risk",
    relationshipType: "inverse_correlation",
    weight: 0.85,
  },
  {
    sourceBiomarker: "C-Reactive Protein",
    targetBiomarker: "Cardiovascular Risk",
    relationshipType: "correlation",
    weight: 0.75,
  },
  {
    sourceBiomarker: "Glucose",
    targetBiomarker: "Hemoglobin A1c",
    relationshipType: "correlation",
    weight: 0.9,
  },
  {
    sourceBiomarker: "TG/HDL Ratio",
    targetBiomarker: "Insulin Resistance",
    relationshipType: "correlation",
    weight: 0.85,
  },
];

async function seed() {
  console.log("Seeding biomarker relationships...");
  const existing = await db.select().from(biomarkerRelationships);
  if (existing.length > 0) {
    console.log(`Already seeded (${existing.length} rows). Skipping.`);
    process.exit(0);
  }
  await db.insert(biomarkerRelationships).values(RELATIONSHIPS);
  console.log(`Seeded ${RELATIONSHIPS.length} relationships.`);
  process.exit(0);
}

seed().catch((e) => { console.error(e); process.exit(1); });
