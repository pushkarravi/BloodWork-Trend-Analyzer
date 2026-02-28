export interface BiomarkerReference {
  name: string;
  category: string;
  unit: string;
  referenceMin: number | null;
  referenceMax: number | null;
}

export const BIOMARKER_CATEGORIES = [
  "Lipid Panel",
  "Metabolic Panel",
  "Complete Blood Count",
  "Liver Panel",
  "Kidney Panel",
  "Thyroid Panel",
  "Hormone Panel",
  "Vitamin & Mineral",
  "Inflammation",
  "Cardiac",
  "Iron Studies",
  "Diabetes",
  "Other",
] as const;

export const CATEGORY_ICONS: Record<string, string> = {
  "Lipid Panel": "heart",
  "Metabolic Panel": "activity",
  "Complete Blood Count": "droplet",
  "Liver Panel": "shield",
  "Kidney Panel": "filter",
  "Thyroid Panel": "zap",
  "Hormone Panel": "trending-up",
  "Vitamin & Mineral": "sun",
  "Inflammation": "thermometer",
  "Cardiac": "heart",
  "Iron Studies": "target",
  "Diabetes": "pie-chart",
  "Other": "more-horizontal",
};

export const COMMON_BIOMARKERS: BiomarkerReference[] = [
  { name: "Total Cholesterol", category: "Lipid Panel", unit: "mg/dL", referenceMin: null, referenceMax: 200 },
  { name: "LDL Cholesterol", category: "Lipid Panel", unit: "mg/dL", referenceMin: null, referenceMax: 100 },
  { name: "HDL Cholesterol", category: "Lipid Panel", unit: "mg/dL", referenceMin: 40, referenceMax: null },
  { name: "Triglycerides", category: "Lipid Panel", unit: "mg/dL", referenceMin: null, referenceMax: 150 },
  { name: "VLDL Cholesterol", category: "Lipid Panel", unit: "mg/dL", referenceMin: 2, referenceMax: 30 },
  { name: "Non-HDL Cholesterol", category: "Lipid Panel", unit: "mg/dL", referenceMin: null, referenceMax: 130 },
  { name: "LDL/HDL Ratio", category: "Lipid Panel", unit: "ratio", referenceMin: null, referenceMax: 3.5 },
  { name: "Total/HDL Ratio", category: "Lipid Panel", unit: "ratio", referenceMin: null, referenceMax: 5.0 },
  { name: "Apolipoprotein A1", category: "Lipid Panel", unit: "mg/dL", referenceMin: 120, referenceMax: 180 },
  { name: "Apolipoprotein B", category: "Lipid Panel", unit: "mg/dL", referenceMin: null, referenceMax: 100 },
  { name: "Lipoprotein(a)", category: "Lipid Panel", unit: "nmol/L", referenceMin: null, referenceMax: 75 },

  { name: "Glucose (Fasting)", category: "Metabolic Panel", unit: "mg/dL", referenceMin: 70, referenceMax: 100 },
  { name: "BUN", category: "Metabolic Panel", unit: "mg/dL", referenceMin: 7, referenceMax: 20 },
  { name: "Sodium", category: "Metabolic Panel", unit: "mEq/L", referenceMin: 136, referenceMax: 145 },
  { name: "Potassium", category: "Metabolic Panel", unit: "mEq/L", referenceMin: 3.5, referenceMax: 5.0 },
  { name: "Chloride", category: "Metabolic Panel", unit: "mEq/L", referenceMin: 98, referenceMax: 106 },
  { name: "CO2 (Bicarbonate)", category: "Metabolic Panel", unit: "mEq/L", referenceMin: 23, referenceMax: 29 },
  { name: "Calcium", category: "Metabolic Panel", unit: "mg/dL", referenceMin: 8.5, referenceMax: 10.5 },
  { name: "Phosphorus", category: "Metabolic Panel", unit: "mg/dL", referenceMin: 2.5, referenceMax: 4.5 },
  { name: "Magnesium", category: "Metabolic Panel", unit: "mg/dL", referenceMin: 1.7, referenceMax: 2.2 },
  { name: "Uric Acid", category: "Metabolic Panel", unit: "mg/dL", referenceMin: 3.0, referenceMax: 7.0 },
  { name: "Total Protein", category: "Metabolic Panel", unit: "g/dL", referenceMin: 6.0, referenceMax: 8.3 },

  { name: "White Blood Cell Count", category: "Complete Blood Count", unit: "K/uL", referenceMin: 4.5, referenceMax: 11.0 },
  { name: "Red Blood Cell Count", category: "Complete Blood Count", unit: "M/uL", referenceMin: 4.5, referenceMax: 5.5 },
  { name: "Hemoglobin", category: "Complete Blood Count", unit: "g/dL", referenceMin: 13.5, referenceMax: 17.5 },
  { name: "Hematocrit", category: "Complete Blood Count", unit: "%", referenceMin: 38.3, referenceMax: 48.6 },
  { name: "MCV", category: "Complete Blood Count", unit: "fL", referenceMin: 80, referenceMax: 100 },
  { name: "MCH", category: "Complete Blood Count", unit: "pg", referenceMin: 27, referenceMax: 33 },
  { name: "MCHC", category: "Complete Blood Count", unit: "g/dL", referenceMin: 32, referenceMax: 36 },
  { name: "RDW", category: "Complete Blood Count", unit: "%", referenceMin: 11.5, referenceMax: 14.5 },
  { name: "Platelet Count", category: "Complete Blood Count", unit: "K/uL", referenceMin: 150, referenceMax: 400 },
  { name: "MPV", category: "Complete Blood Count", unit: "fL", referenceMin: 7.5, referenceMax: 11.5 },
  { name: "Neutrophils", category: "Complete Blood Count", unit: "%", referenceMin: 40, referenceMax: 70 },
  { name: "Lymphocytes", category: "Complete Blood Count", unit: "%", referenceMin: 20, referenceMax: 40 },
  { name: "Monocytes", category: "Complete Blood Count", unit: "%", referenceMin: 2, referenceMax: 8 },
  { name: "Eosinophils", category: "Complete Blood Count", unit: "%", referenceMin: 1, referenceMax: 4 },
  { name: "Basophils", category: "Complete Blood Count", unit: "%", referenceMin: 0, referenceMax: 1 },

  { name: "ALT (SGPT)", category: "Liver Panel", unit: "U/L", referenceMin: 7, referenceMax: 56 },
  { name: "AST (SGOT)", category: "Liver Panel", unit: "U/L", referenceMin: 10, referenceMax: 40 },
  { name: "Alkaline Phosphatase", category: "Liver Panel", unit: "U/L", referenceMin: 44, referenceMax: 147 },
  { name: "GGT", category: "Liver Panel", unit: "U/L", referenceMin: 9, referenceMax: 48 },
  { name: "Total Bilirubin", category: "Liver Panel", unit: "mg/dL", referenceMin: 0.1, referenceMax: 1.2 },
  { name: "Direct Bilirubin", category: "Liver Panel", unit: "mg/dL", referenceMin: 0, referenceMax: 0.3 },
  { name: "Albumin", category: "Liver Panel", unit: "g/dL", referenceMin: 3.5, referenceMax: 5.5 },
  { name: "Globulin", category: "Liver Panel", unit: "g/dL", referenceMin: 2.0, referenceMax: 3.5 },
  { name: "A/G Ratio", category: "Liver Panel", unit: "ratio", referenceMin: 1.1, referenceMax: 2.5 },
  { name: "LDH", category: "Liver Panel", unit: "U/L", referenceMin: 140, referenceMax: 280 },

  { name: "Creatinine", category: "Kidney Panel", unit: "mg/dL", referenceMin: 0.7, referenceMax: 1.3 },
  { name: "eGFR", category: "Kidney Panel", unit: "mL/min/1.73m2", referenceMin: 90, referenceMax: null },
  { name: "BUN/Creatinine Ratio", category: "Kidney Panel", unit: "ratio", referenceMin: 10, referenceMax: 20 },
  { name: "Cystatin C", category: "Kidney Panel", unit: "mg/L", referenceMin: 0.56, referenceMax: 0.98 },
  { name: "Microalbumin", category: "Kidney Panel", unit: "mg/L", referenceMin: null, referenceMax: 30 },

  { name: "TSH", category: "Thyroid Panel", unit: "mIU/L", referenceMin: 0.4, referenceMax: 4.0 },
  { name: "Free T4", category: "Thyroid Panel", unit: "ng/dL", referenceMin: 0.8, referenceMax: 1.8 },
  { name: "Free T3", category: "Thyroid Panel", unit: "pg/mL", referenceMin: 2.3, referenceMax: 4.2 },
  { name: "Total T4", category: "Thyroid Panel", unit: "ug/dL", referenceMin: 5.0, referenceMax: 12.0 },
  { name: "Total T3", category: "Thyroid Panel", unit: "ng/dL", referenceMin: 80, referenceMax: 200 },
  { name: "Reverse T3", category: "Thyroid Panel", unit: "ng/dL", referenceMin: 9.2, referenceMax: 24.1 },
  { name: "Thyroid Peroxidase Antibodies", category: "Thyroid Panel", unit: "IU/mL", referenceMin: null, referenceMax: 9 },

  { name: "Testosterone (Total)", category: "Hormone Panel", unit: "ng/dL", referenceMin: 264, referenceMax: 916 },
  { name: "Testosterone (Free)", category: "Hormone Panel", unit: "pg/mL", referenceMin: 8.7, referenceMax: 25.1 },
  { name: "Estradiol", category: "Hormone Panel", unit: "pg/mL", referenceMin: 10, referenceMax: 40 },
  { name: "DHEA-S", category: "Hormone Panel", unit: "ug/dL", referenceMin: 80, referenceMax: 560 },
  { name: "Cortisol (AM)", category: "Hormone Panel", unit: "ug/dL", referenceMin: 6.2, referenceMax: 19.4 },
  { name: "Insulin (Fasting)", category: "Hormone Panel", unit: "uIU/mL", referenceMin: 2.6, referenceMax: 24.9 },
  { name: "IGF-1", category: "Hormone Panel", unit: "ng/mL", referenceMin: 83, referenceMax: 456 },
  { name: "SHBG", category: "Hormone Panel", unit: "nmol/L", referenceMin: 10, referenceMax: 57 },
  { name: "Progesterone", category: "Hormone Panel", unit: "ng/mL", referenceMin: 0.2, referenceMax: 1.4 },
  { name: "FSH", category: "Hormone Panel", unit: "mIU/mL", referenceMin: 1.5, referenceMax: 12.4 },
  { name: "LH", category: "Hormone Panel", unit: "mIU/mL", referenceMin: 1.7, referenceMax: 8.6 },
  { name: "Prolactin", category: "Hormone Panel", unit: "ng/mL", referenceMin: 4.0, referenceMax: 15.2 },

  { name: "Vitamin D (25-OH)", category: "Vitamin & Mineral", unit: "ng/mL", referenceMin: 30, referenceMax: 100 },
  { name: "Vitamin B12", category: "Vitamin & Mineral", unit: "pg/mL", referenceMin: 200, referenceMax: 900 },
  { name: "Folate", category: "Vitamin & Mineral", unit: "ng/mL", referenceMin: 2.7, referenceMax: 17.0 },
  { name: "Vitamin A (Retinol)", category: "Vitamin & Mineral", unit: "ug/dL", referenceMin: 30, referenceMax: 120 },
  { name: "Vitamin E", category: "Vitamin & Mineral", unit: "mg/L", referenceMin: 5.5, referenceMax: 17.0 },
  { name: "Vitamin K", category: "Vitamin & Mineral", unit: "ng/mL", referenceMin: 0.1, referenceMax: 2.2 },
  { name: "Zinc", category: "Vitamin & Mineral", unit: "ug/dL", referenceMin: 60, referenceMax: 120 },
  { name: "Selenium", category: "Vitamin & Mineral", unit: "ug/L", referenceMin: 70, referenceMax: 150 },
  { name: "Copper", category: "Vitamin & Mineral", unit: "ug/dL", referenceMin: 72, referenceMax: 166 },
  { name: "Omega-3 Index", category: "Vitamin & Mineral", unit: "%", referenceMin: 8, referenceMax: null },

  { name: "C-Reactive Protein (hs-CRP)", category: "Inflammation", unit: "mg/L", referenceMin: null, referenceMax: 3.0 },
  { name: "ESR", category: "Inflammation", unit: "mm/hr", referenceMin: null, referenceMax: 20 },
  { name: "Homocysteine", category: "Inflammation", unit: "umol/L", referenceMin: null, referenceMax: 15 },
  { name: "Fibrinogen", category: "Inflammation", unit: "mg/dL", referenceMin: 200, referenceMax: 400 },
  { name: "IL-6", category: "Inflammation", unit: "pg/mL", referenceMin: null, referenceMax: 7 },
  { name: "TNF-alpha", category: "Inflammation", unit: "pg/mL", referenceMin: null, referenceMax: 8.1 },

  { name: "Troponin I", category: "Cardiac", unit: "ng/mL", referenceMin: null, referenceMax: 0.04 },
  { name: "BNP", category: "Cardiac", unit: "pg/mL", referenceMin: null, referenceMax: 100 },
  { name: "NT-proBNP", category: "Cardiac", unit: "pg/mL", referenceMin: null, referenceMax: 125 },
  { name: "CK (Creatine Kinase)", category: "Cardiac", unit: "U/L", referenceMin: 38, referenceMax: 174 },
  { name: "CK-MB", category: "Cardiac", unit: "ng/mL", referenceMin: null, referenceMax: 5 },

  { name: "Iron (Serum)", category: "Iron Studies", unit: "ug/dL", referenceMin: 60, referenceMax: 170 },
  { name: "Ferritin", category: "Iron Studies", unit: "ng/mL", referenceMin: 12, referenceMax: 300 },
  { name: "TIBC", category: "Iron Studies", unit: "ug/dL", referenceMin: 250, referenceMax: 370 },
  { name: "Transferrin Saturation", category: "Iron Studies", unit: "%", referenceMin: 20, referenceMax: 50 },
  { name: "Transferrin", category: "Iron Studies", unit: "mg/dL", referenceMin: 200, referenceMax: 360 },

  { name: "Hemoglobin A1c", category: "Diabetes", unit: "%", referenceMin: null, referenceMax: 5.7 },
  { name: "Fructosamine", category: "Diabetes", unit: "umol/L", referenceMin: 200, referenceMax: 285 },
  { name: "Insulin Resistance (HOMA-IR)", category: "Diabetes", unit: "index", referenceMin: null, referenceMax: 2.5 },
  { name: "C-Peptide", category: "Diabetes", unit: "ng/mL", referenceMin: 1.1, referenceMax: 4.4 },
];

export function searchBiomarkers(query: string): BiomarkerReference[] {
  const lower = query.toLowerCase();
  return COMMON_BIOMARKERS.filter(
    (b) =>
      b.name.toLowerCase().includes(lower) ||
      b.category.toLowerCase().includes(lower),
  );
}

export function getBiomarkerByName(name: string): BiomarkerReference | undefined {
  return COMMON_BIOMARKERS.find(
    (b) => b.name.toLowerCase() === name.toLowerCase(),
  );
}
