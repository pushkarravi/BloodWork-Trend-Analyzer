import { db } from "./db";
import { canonicalBiomarkers } from "@shared/schema";

const SEED_DATA = [
  {
    canonicalName: "LDL Cholesterol",
    standardUnit: "mg/dL",
    clinicalCategory: "Lipid Panel",
    aliases: ["LDL", "LDL-C", "Low Density Lipoprotein", "LDL Cholesterol, Direct", "LDL Direct"],
  },
  {
    canonicalName: "HDL Cholesterol",
    standardUnit: "mg/dL",
    clinicalCategory: "Lipid Panel",
    aliases: ["HDL", "HDL-C", "High Density Lipoprotein", "HDL Cholesterol, Direct"],
  },
  {
    canonicalName: "Triglycerides",
    standardUnit: "mg/dL",
    clinicalCategory: "Lipid Panel",
    aliases: ["TG", "Trigs", "Triglyceride"],
  },
  {
    canonicalName: "Total Cholesterol",
    standardUnit: "mg/dL",
    clinicalCategory: "Lipid Panel",
    aliases: ["TC", "Cholesterol", "Cholesterol, Total", "Total Chol"],
  },
  {
    canonicalName: "Hemoglobin A1c",
    standardUnit: "%",
    clinicalCategory: "Diabetes",
    aliases: ["HbA1c", "A1c", "HbA1C", "Glycated Hemoglobin", "Glycosylated Hemoglobin", "Hemoglobin A1C"],
  },
  {
    canonicalName: "Fasting Glucose",
    standardUnit: "mg/dL",
    clinicalCategory: "Metabolic Panel",
    aliases: ["Glucose", "Glucose, Fasting", "FBG", "Fasting Blood Glucose", "Blood Glucose", "Serum Glucose", "Glucose, Serum"],
  },
  {
    canonicalName: "Fasting Insulin",
    standardUnit: "µIU/mL",
    clinicalCategory: "Diabetes",
    aliases: ["Insulin", "Insulin, Fasting", "Serum Insulin", "Fasting Serum Insulin"],
  },
  {
    canonicalName: "CRP",
    standardUnit: "mg/dL",
    clinicalCategory: "Inflammation",
    aliases: ["C-Reactive Protein", "hs-CRP", "High Sensitivity CRP", "hsCRP", "C Reactive Protein", "CRP, High Sensitivity"],
  },
  {
    canonicalName: "Ferritin",
    standardUnit: "ng/mL",
    clinicalCategory: "Iron Studies",
    aliases: ["Serum Ferritin", "Ferritin, Serum"],
  },
  {
    canonicalName: "Hemoglobin",
    standardUnit: "g/dL",
    clinicalCategory: "Complete Blood Count",
    aliases: ["Hgb", "Hb", "HGB", "Hemoglobin, Blood"],
  },
  {
    canonicalName: "Creatinine",
    standardUnit: "mg/dL",
    clinicalCategory: "Kidney Panel",
    aliases: ["Serum Creatinine", "Creatinine, Serum", "Creat"],
  },
  {
    canonicalName: "BUN",
    standardUnit: "mg/dL",
    clinicalCategory: "Kidney Panel",
    aliases: ["Blood Urea Nitrogen", "Urea Nitrogen", "BUN, Serum"],
  },
  {
    canonicalName: "Sodium",
    standardUnit: "mEq/L",
    clinicalCategory: "Metabolic Panel",
    aliases: ["Na", "Na+", "Sodium, Serum"],
  },
  {
    canonicalName: "Potassium",
    standardUnit: "mEq/L",
    clinicalCategory: "Metabolic Panel",
    aliases: ["K", "K+", "Potassium, Serum"],
  },
  {
    canonicalName: "AST",
    standardUnit: "U/L",
    clinicalCategory: "Liver Panel",
    aliases: ["SGOT", "Aspartate Aminotransferase", "AST (SGOT)"],
  },
  {
    canonicalName: "ALT",
    standardUnit: "U/L",
    clinicalCategory: "Liver Panel",
    aliases: ["SGPT", "Alanine Aminotransferase", "ALT (SGPT)"],
  },
  {
    canonicalName: "TSH",
    standardUnit: "mIU/L",
    clinicalCategory: "Thyroid Panel",
    aliases: ["Thyroid Stimulating Hormone", "Thyrotropin", "TSH, Serum"],
  },
  {
    canonicalName: "Vitamin D",
    standardUnit: "ng/mL",
    clinicalCategory: "Vitamin & Mineral",
    aliases: ["25-Hydroxy Vitamin D", "25-OH Vitamin D", "Vitamin D, 25-Hydroxy", "25(OH)D", "Vitamin D3"],
  },
  {
    canonicalName: "Vitamin B12",
    standardUnit: "pg/mL",
    clinicalCategory: "Vitamin & Mineral",
    aliases: ["B12", "Cobalamin", "Cyanocobalamin", "Vitamin B-12"],
  },
  {
    canonicalName: "Iron",
    standardUnit: "µg/dL",
    clinicalCategory: "Iron Studies",
    aliases: ["Serum Iron", "Iron, Serum", "Fe"],
  },
];

async function seed() {
  console.log("Seeding canonical biomarkers...");

  for (const biomarker of SEED_DATA) {
    try {
      await db
        .insert(canonicalBiomarkers)
        .values(biomarker)
        .onConflictDoNothing({ target: canonicalBiomarkers.canonicalName });
      console.log(`  Seeded: ${biomarker.canonicalName}`);
    } catch (err: any) {
      console.error(`  Failed to seed ${biomarker.canonicalName}:`, err.message);
    }
  }

  console.log("Seeding complete.");
  process.exit(0);
}

seed();
