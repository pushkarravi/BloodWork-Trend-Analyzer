const GLUCOSE_MG_MMOL = 18.0182;
const CHOLESTEROL_MG_MMOL = 38.67;
const G_DL_TO_G_L = 10;

type ConversionKey = string;

interface ConversionRule {
  factor: number;
  reverse?: boolean;
}

const DIRECT_CONVERSIONS: Record<ConversionKey, ConversionRule> = {
  "ng/mL->µg/L": { factor: 1 },
  "µg/L->ng/mL": { factor: 1 },
  "ng/ml->µg/L": { factor: 1 },
  "µg/L->ng/ml": { factor: 1 },
  "g/dL->g/L": { factor: G_DL_TO_G_L },
  "g/L->g/dL": { factor: 1 / G_DL_TO_G_L },
};

const BIOMARKER_CONVERSIONS: Record<string, Record<ConversionKey, ConversionRule>> = {
  glucose: {
    "mg/dL->mmol/L": { factor: 1 / GLUCOSE_MG_MMOL },
    "mmol/L->mg/dL": { factor: GLUCOSE_MG_MMOL },
  },
  "fasting glucose": {
    "mg/dL->mmol/L": { factor: 1 / GLUCOSE_MG_MMOL },
    "mmol/L->mg/dL": { factor: GLUCOSE_MG_MMOL },
  },
  "total cholesterol": {
    "mg/dL->mmol/L": { factor: 1 / CHOLESTEROL_MG_MMOL },
    "mmol/L->mg/dL": { factor: CHOLESTEROL_MG_MMOL },
  },
  "ldl cholesterol": {
    "mg/dL->mmol/L": { factor: 1 / CHOLESTEROL_MG_MMOL },
    "mmol/L->mg/dL": { factor: CHOLESTEROL_MG_MMOL },
  },
  "hdl cholesterol": {
    "mg/dL->mmol/L": { factor: 1 / CHOLESTEROL_MG_MMOL },
    "mmol/L->mg/dL": { factor: CHOLESTEROL_MG_MMOL },
  },
  triglycerides: {
    "mg/dL->mmol/L": { factor: 1 / 88.57 },
    "mmol/L->mg/dL": { factor: 88.57 },
  },
  "hemoglobin a1c": {
    "%->mmol/mol": { factor: -1 },
    "mmol/mol->%": { factor: -1 },
  },
};

function hba1cPercentToMmol(percent: number): number {
  return (percent - 2.15) * 10.929;
}

function hba1cMmolToPercent(mmol: number): number {
  return mmol / 10.929 + 2.15;
}

export function convertToStandardUnit(
  value: number,
  fromUnit: string,
  toUnit: string,
  biomarkerName?: string,
): number {
  const normalizedFrom = fromUnit.trim();
  const normalizedTo = toUnit.trim();

  if (normalizedFrom === normalizedTo) return value;

  const conversionKey = `${normalizedFrom}->${normalizedTo}`;

  const directRule = DIRECT_CONVERSIONS[conversionKey];
  if (directRule) {
    return Math.round(value * directRule.factor * 1000) / 1000;
  }

  if (biomarkerName) {
    const lowerName = biomarkerName.toLowerCase();

    for (const [key, conversions] of Object.entries(BIOMARKER_CONVERSIONS)) {
      if (lowerName.includes(key) || key.includes(lowerName)) {
        const rule = conversions[conversionKey];
        if (rule) {
          if (key === "hemoglobin a1c") {
            if (conversionKey === "%->mmol/mol") {
              return Math.round(hba1cPercentToMmol(value) * 1000) / 1000;
            }
            if (conversionKey === "mmol/mol->%") {
              return Math.round(hba1cMmolToPercent(value) * 1000) / 1000;
            }
          }
          return Math.round(value * rule.factor * 1000) / 1000;
        }
      }
    }
  }

  throw new Error(
    `Unsupported unit conversion: ${normalizedFrom} -> ${normalizedTo}${biomarkerName ? ` for ${biomarkerName}` : ""}`,
  );
}
