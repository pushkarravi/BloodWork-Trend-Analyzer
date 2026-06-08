import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "./db";
import {
  conditionBiomarkerMappings,
  healthConditions,
  userHealthConditions,
} from "@shared/schema";

export type UserConditionStatus = "active" | "history" | "monitoring";
export type ConditionBiomarkerRelevance = "primary" | "secondary" | "contextual";
export type ConditionBiomarkerDirection = "higher" | "lower" | "variable" | "contextual";

export interface ConditionDefinition {
  slug: string;
  name: string;
  category: string;
  description: string;
}

export interface ConditionBiomarkerDefinition {
  conditionSlug: string;
  biomarkerName: string;
  relevance: ConditionBiomarkerRelevance;
  direction: ConditionBiomarkerDirection;
  rationale: string;
}

export interface UserConditionSelection {
  conditionSlug: string;
  status?: UserConditionStatus;
  notes?: string | null;
}

export interface UserConditionContextItem {
  conditionSlug: string;
  conditionName: string;
  category: string;
  status: UserConditionStatus;
  biomarkerName: string;
  relevance: ConditionBiomarkerRelevance;
  direction: ConditionBiomarkerDirection;
  rationale: string;
}

export interface UserHealthConditionSummary {
  id: number;
  conditionSlug: string;
  conditionName: string;
  category: string;
  description: string;
  status: UserConditionStatus;
  notes: string | null;
  biomarkerCount: number;
  createdAt: string;
  updatedAt: string;
}

export const CURATED_CONDITIONS: ConditionDefinition[] = [
  {
    slug: "lipid-cholesterol-monitoring",
    name: "Cholesterol / lipid monitoring",
    category: "Cardiometabolic",
    description: "Context for interpreting LDL, HDL, triglycerides, ApoB, and related cardiometabolic markers.",
  },
  {
    slug: "blood-pressure-monitoring",
    name: "Blood pressure monitoring",
    category: "Cardiometabolic",
    description: "Context for kidney, electrolyte, glucose, lipid, and inflammation markers that may matter when monitoring blood pressure patterns.",
  },
  {
    slug: "glucose-insulin-monitoring",
    name: "Glucose / insulin monitoring",
    category: "Metabolic",
    description: "Context for A1c, fasting glucose, insulin, triglycerides, HDL, and liver enzymes that often move with metabolic health.",
  },
  {
    slug: "thyroid-monitoring",
    name: "Thyroid monitoring",
    category: "Endocrine",
    description: "Context for TSH and thyroid hormone markers, with related lipid and iron markers that may provide useful interpretation context.",
  },
  {
    slug: "liver-health-monitoring",
    name: "Liver health monitoring",
    category: "Hepatic",
    description: "Context for ALT, AST, GGT, bilirubin, albumin, platelets, and metabolic markers often reviewed alongside liver health.",
  },
  {
    slug: "kidney-health-monitoring",
    name: "Kidney health monitoring",
    category: "Renal",
    description: "Context for creatinine, eGFR, BUN, electrolytes, albumin, glucose, and blood pressure-adjacent markers.",
  },
  {
    slug: "iron-anemia-monitoring",
    name: "Iron / anemia monitoring",
    category: "Hematologic",
    description: "Context for ferritin, iron studies, hemoglobin, hematocrit, MCV, B12, and folate.",
  },
  {
    slug: "b12-folate-monitoring",
    name: "B12 / folate monitoring",
    category: "Nutritional",
    description: "Context for vitamin B12, folate, MCV, hemoglobin, and related hematologic patterns.",
  },
  {
    slug: "vitamin-d-monitoring",
    name: "Vitamin D monitoring",
    category: "Nutritional",
    description: "Context for vitamin D and mineral markers that can be useful when reviewing nutritional status.",
  },
  {
    slug: "inflammation-autoimmune-monitoring",
    name: "Inflammation / autoimmune monitoring",
    category: "Inflammatory",
    description: "Context for CRP, ESR, white blood cells, platelets, hemoglobin, and albumin when tracking inflammatory burden over time.",
  },
  {
    slug: "cardiovascular-risk-monitoring",
    name: "Cardiovascular risk monitoring",
    category: "Cardiometabolic",
    description: "Context for lipids, ApoB, glucose, A1c, kidney markers, and inflammatory markers relevant to cardiovascular risk discussions.",
  },
  {
    slug: "general-wellness-monitoring",
    name: "General wellness monitoring",
    category: "General",
    description: "Broad context for users who want a lightweight profile without selecting a specific condition area.",
  },
];

export const CURATED_CONDITION_BIOMARKERS: ConditionBiomarkerDefinition[] = [
  map("lipid-cholesterol-monitoring", "LDL Cholesterol", "primary", "higher", "LDL is a core lipid marker commonly reviewed when monitoring cholesterol patterns."),
  map("lipid-cholesterol-monitoring", "HDL Cholesterol", "primary", "lower", "HDL provides context for lipid balance and cardiometabolic patterns."),
  map("lipid-cholesterol-monitoring", "Triglycerides", "primary", "higher", "Triglycerides often add metabolic context to lipid interpretation."),
  map("lipid-cholesterol-monitoring", "Total Cholesterol", "secondary", "higher", "Total cholesterol can provide broad lipid context but is less specific than LDL, HDL, and triglycerides."),
  map("lipid-cholesterol-monitoring", "ApoB", "primary", "higher", "ApoB can provide particle-number context when available."),
  map("lipid-cholesterol-monitoring", "Non-HDL Cholesterol", "secondary", "higher", "Non-HDL cholesterol can summarize atherogenic lipid burden when available."),
  map("lipid-cholesterol-monitoring", "hs-CRP", "contextual", "higher", "Inflammation markers may add context to lipid-related risk discussions."),

  map("blood-pressure-monitoring", "Creatinine", "secondary", "higher", "Creatinine helps contextualize kidney function when reviewing blood pressure-related health."),
  map("blood-pressure-monitoring", "eGFR", "secondary", "lower", "eGFR is often reviewed with kidney and vascular health context."),
  map("blood-pressure-monitoring", "Sodium", "contextual", "variable", "Sodium provides electrolyte context for blood pressure discussions."),
  map("blood-pressure-monitoring", "Potassium", "contextual", "variable", "Potassium provides electrolyte context for blood pressure discussions."),
  map("blood-pressure-monitoring", "Glucose", "secondary", "higher", "Glucose can add metabolic context to vascular health patterns."),
  map("blood-pressure-monitoring", "Hemoglobin A1c", "secondary", "higher", "A1c can add longer-term metabolic context to vascular health patterns."),

  map("glucose-insulin-monitoring", "Hemoglobin A1c", "primary", "higher", "A1c is a central marker for longer-term glucose exposure."),
  map("glucose-insulin-monitoring", "Glucose", "primary", "higher", "Glucose is a core metabolic marker for current glycemic patterns."),
  map("glucose-insulin-monitoring", "Fasting Glucose", "primary", "higher", "Fasting glucose is often used to contextualize metabolic patterns."),
  map("glucose-insulin-monitoring", "Insulin", "secondary", "higher", "Insulin can provide additional metabolic context when available."),
  map("glucose-insulin-monitoring", "Triglycerides", "secondary", "higher", "Triglycerides often move with metabolic health and insulin-resistance patterns."),
  map("glucose-insulin-monitoring", "HDL Cholesterol", "secondary", "lower", "HDL can provide additional cardiometabolic context."),
  map("glucose-insulin-monitoring", "ALT", "contextual", "higher", "ALT can add liver-metabolic context when glucose markers are being followed."),

  map("thyroid-monitoring", "TSH", "primary", "variable", "TSH is a central thyroid screening and monitoring marker."),
  map("thyroid-monitoring", "Free T4", "primary", "variable", "Free T4 provides thyroid hormone context alongside TSH."),
  map("thyroid-monitoring", "Free T3", "secondary", "variable", "Free T3 may provide additional thyroid context when available."),
  map("thyroid-monitoring", "Total Cholesterol", "contextual", "higher", "Lipids can provide contextual information because thyroid patterns may coincide with lipid changes."),
  map("thyroid-monitoring", "LDL Cholesterol", "contextual", "higher", "LDL can provide contextual information when thyroid markers are being monitored."),
  map("thyroid-monitoring", "Ferritin", "contextual", "variable", "Iron status can provide broader context for symptoms and thyroid-related discussions."),

  map("liver-health-monitoring", "ALT", "primary", "higher", "ALT is a core liver enzyme used to monitor liver-cell stress patterns."),
  map("liver-health-monitoring", "AST", "primary", "higher", "AST is commonly reviewed alongside ALT for liver and muscle context."),
  map("liver-health-monitoring", "GGT", "secondary", "higher", "GGT can add liver and biliary context when available."),
  map("liver-health-monitoring", "Alkaline Phosphatase", "secondary", "higher", "Alkaline phosphatase adds liver and bone-related context."),
  map("liver-health-monitoring", "Bilirubin", "secondary", "higher", "Bilirubin provides liver-processing context."),
  map("liver-health-monitoring", "Albumin", "contextual", "lower", "Albumin may add liver synthetic and inflammation context."),
  map("liver-health-monitoring", "Platelets", "contextual", "lower", "Platelets can provide broader liver and inflammatory context over time."),
  map("liver-health-monitoring", "Triglycerides", "contextual", "higher", "Triglycerides can add metabolic context to liver patterns."),

  map("kidney-health-monitoring", "Creatinine", "primary", "higher", "Creatinine is a core marker used to estimate kidney filtration context."),
  map("kidney-health-monitoring", "eGFR", "primary", "lower", "eGFR is a core kidney filtration estimate when available."),
  map("kidney-health-monitoring", "BUN", "secondary", "higher", "BUN provides kidney and hydration-related context."),
  map("kidney-health-monitoring", "Albumin", "secondary", "lower", "Albumin can add kidney and inflammation context."),
  map("kidney-health-monitoring", "Sodium", "contextual", "variable", "Sodium adds electrolyte context."),
  map("kidney-health-monitoring", "Potassium", "contextual", "variable", "Potassium adds electrolyte context."),
  map("kidney-health-monitoring", "Calcium", "contextual", "variable", "Calcium can add mineral-balance context."),
  map("kidney-health-monitoring", "Phosphorus", "contextual", "variable", "Phosphorus can add mineral-balance context when available."),

  map("iron-anemia-monitoring", "Ferritin", "primary", "lower", "Ferritin is a key iron-storage marker."),
  map("iron-anemia-monitoring", "Iron", "primary", "lower", "Serum iron helps contextualize iron status."),
  map("iron-anemia-monitoring", "Transferrin Saturation", "secondary", "lower", "Transferrin saturation adds iron-availability context."),
  map("iron-anemia-monitoring", "TIBC", "secondary", "higher", "TIBC can add context to iron availability patterns."),
  map("iron-anemia-monitoring", "Hemoglobin", "primary", "lower", "Hemoglobin is a central red-blood-cell oxygen-carrying marker."),
  map("iron-anemia-monitoring", "Hematocrit", "secondary", "lower", "Hematocrit adds red-blood-cell volume context."),
  map("iron-anemia-monitoring", "MCV", "secondary", "variable", "MCV helps contextualize red-blood-cell size patterns."),
  map("iron-anemia-monitoring", "Vitamin B12", "contextual", "lower", "B12 helps differentiate nutritional contributors to blood-count patterns."),
  map("iron-anemia-monitoring", "Folate", "contextual", "lower", "Folate helps differentiate nutritional contributors to blood-count patterns."),

  map("b12-folate-monitoring", "Vitamin B12", "primary", "lower", "B12 is the central marker for B12 status when available."),
  map("b12-folate-monitoring", "Folate", "primary", "lower", "Folate is the central marker for folate status when available."),
  map("b12-folate-monitoring", "MCV", "secondary", "higher", "MCV can provide blood-count context for B12 and folate patterns."),
  map("b12-folate-monitoring", "Hemoglobin", "secondary", "lower", "Hemoglobin adds anemia-related context."),
  map("b12-folate-monitoring", "Hematocrit", "secondary", "lower", "Hematocrit adds anemia-related context."),

  map("vitamin-d-monitoring", "Vitamin D", "primary", "lower", "Vitamin D is the central marker for vitamin D status."),
  map("vitamin-d-monitoring", "25-OH Vitamin D", "primary", "lower", "25-OH vitamin D is commonly used to assess vitamin D status."),
  map("vitamin-d-monitoring", "Calcium", "contextual", "variable", "Calcium adds mineral-balance context."),
  map("vitamin-d-monitoring", "Phosphorus", "contextual", "variable", "Phosphorus adds mineral-balance context when available."),
  map("vitamin-d-monitoring", "Alkaline Phosphatase", "contextual", "higher", "Alkaline phosphatase can add bone and liver context."),

  map("inflammation-autoimmune-monitoring", "CRP", "primary", "higher", "CRP is a common marker of systemic inflammation."),
  map("inflammation-autoimmune-monitoring", "hs-CRP", "primary", "higher", "hs-CRP can provide lower-range inflammation context when available."),
  map("inflammation-autoimmune-monitoring", "ESR", "primary", "higher", "ESR is commonly reviewed as an inflammation marker."),
  map("inflammation-autoimmune-monitoring", "WBC", "secondary", "higher", "White blood cells provide immune-system context."),
  map("inflammation-autoimmune-monitoring", "Platelets", "secondary", "higher", "Platelets can move with inflammation patterns."),
  map("inflammation-autoimmune-monitoring", "Hemoglobin", "secondary", "lower", "Hemoglobin can provide anemia-of-inflammation context."),
  map("inflammation-autoimmune-monitoring", "Albumin", "contextual", "lower", "Albumin can provide inflammation and nutritional context."),
  map("inflammation-autoimmune-monitoring", "Ferritin", "contextual", "variable", "Ferritin can provide iron-storage and inflammation context."),

  map("cardiovascular-risk-monitoring", "LDL Cholesterol", "primary", "higher", "LDL is commonly reviewed in cardiovascular risk discussions."),
  map("cardiovascular-risk-monitoring", "ApoB", "primary", "higher", "ApoB can add particle-number context when available."),
  map("cardiovascular-risk-monitoring", "Non-HDL Cholesterol", "primary", "higher", "Non-HDL cholesterol can summarize atherogenic lipid burden."),
  map("cardiovascular-risk-monitoring", "HDL Cholesterol", "secondary", "lower", "HDL adds lipid-balance context."),
  map("cardiovascular-risk-monitoring", "Triglycerides", "secondary", "higher", "Triglycerides add metabolic risk context."),
  map("cardiovascular-risk-monitoring", "Hemoglobin A1c", "secondary", "higher", "A1c provides longer-term metabolic context."),
  map("cardiovascular-risk-monitoring", "Glucose", "secondary", "higher", "Glucose provides current metabolic context."),
  map("cardiovascular-risk-monitoring", "Creatinine", "contextual", "higher", "Creatinine adds kidney context to cardiovascular risk discussions."),
  map("cardiovascular-risk-monitoring", "CRP", "contextual", "higher", "Inflammation can add broader cardiovascular context."),
  map("cardiovascular-risk-monitoring", "hs-CRP", "contextual", "higher", "hs-CRP can add lower-range inflammation context when available."),

  map("general-wellness-monitoring", "Hemoglobin A1c", "secondary", "higher", "A1c is useful for broad metabolic context."),
  map("general-wellness-monitoring", "LDL Cholesterol", "secondary", "higher", "LDL is useful for broad cardiometabolic context."),
  map("general-wellness-monitoring", "Triglycerides", "secondary", "higher", "Triglycerides are useful for broad metabolic context."),
  map("general-wellness-monitoring", "ALT", "secondary", "higher", "ALT is useful for broad liver context."),
  map("general-wellness-monitoring", "Creatinine", "secondary", "higher", "Creatinine is useful for broad kidney context."),
  map("general-wellness-monitoring", "Vitamin D", "contextual", "lower", "Vitamin D is useful for broad nutritional context."),
  map("general-wellness-monitoring", "Ferritin", "contextual", "variable", "Ferritin is useful for broad iron and inflammation context."),
];

let initialized = false;

function map(
  conditionSlug: string,
  biomarkerName: string,
  relevance: ConditionBiomarkerRelevance,
  direction: ConditionBiomarkerDirection,
  rationale: string,
): ConditionBiomarkerDefinition {
  return { conditionSlug, biomarkerName, relevance, direction, rationale };
}

function normalizeBiomarkerName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bcholesterol\b/g, "chol")
    .replace(/\bhemoglobin a1c\b/g, "a1c")
    .replace(/\s+/g, " ")
    .trim();
}

export function biomarkerNamesMatch(a: string, b: string): boolean {
  const left = normalizeBiomarkerName(a);
  const right = normalizeBiomarkerName(b);
  return left === right || left.includes(right) || right.includes(left);
}

export function getCuratedConditionLibrary(): ConditionDefinition[] {
  return CURATED_CONDITIONS;
}

export function getCuratedConditionBiomarkers(): ConditionBiomarkerDefinition[] {
  return CURATED_CONDITION_BIOMARKERS;
}

export async function ensureHealthConditionsFoundation(): Promise<void> {
  if (initialized) return;

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS health_conditions (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS condition_biomarker_mappings (
      id SERIAL PRIMARY KEY,
      condition_slug TEXT NOT NULL,
      biomarker_name TEXT NOT NULL,
      relevance TEXT NOT NULL DEFAULT 'secondary',
      direction TEXT NOT NULL DEFAULT 'contextual',
      rationale TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS condition_biomarker_mappings_condition_biomarker_idx
    ON condition_biomarker_mappings (condition_slug, biomarker_name)
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS user_health_conditions (
      id SERIAL PRIMARY KEY,
      user_id VARCHAR(256) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      condition_slug TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS user_health_conditions_user_condition_idx
    ON user_health_conditions (user_id, condition_slug)
  `);

  for (const condition of CURATED_CONDITIONS) {
    await db
      .insert(healthConditions)
      .values(condition)
      .onConflictDoUpdate({
        target: healthConditions.slug,
        set: {
          name: condition.name,
          category: condition.category,
          description: condition.description,
        },
      });
  }

  for (const mapping of CURATED_CONDITION_BIOMARKERS) {
    await db
      .insert(conditionBiomarkerMappings)
      .values(mapping)
      .onConflictDoUpdate({
        target: [conditionBiomarkerMappings.conditionSlug, conditionBiomarkerMappings.biomarkerName],
        set: {
          relevance: mapping.relevance,
          direction: mapping.direction,
          rationale: mapping.rationale,
        },
      });
  }

  initialized = true;
}

export async function getConditionCatalog(): Promise<ConditionDefinition[]> {
  await ensureHealthConditionsFoundation();
  const rows = await db.select().from(healthConditions).orderBy(healthConditions.category, healthConditions.name);
  return rows.map(({ slug, name, category, description }) => ({ slug, name, category, description }));
}

export async function getUserHealthConditions(userId: string): Promise<UserHealthConditionSummary[]> {
  await ensureHealthConditionsFoundation();
  const [conditionRows, mappingRows, selections] = await Promise.all([
    db.select().from(healthConditions),
    db.select().from(conditionBiomarkerMappings),
    db.select().from(userHealthConditions).where(eq(userHealthConditions.userId, userId)),
  ]);

  const conditionMap = new Map(conditionRows.map((condition) => [condition.slug, condition]));
  const biomarkerCountByCondition = new Map<string, number>();
  for (const mapping of mappingRows) {
    biomarkerCountByCondition.set(
      mapping.conditionSlug,
      (biomarkerCountByCondition.get(mapping.conditionSlug) ?? 0) + 1,
    );
  }

  return selections
    .map((selection) => {
      const condition = conditionMap.get(selection.conditionSlug);
      if (!condition) return null;
      return {
        id: selection.id,
        conditionSlug: selection.conditionSlug,
        conditionName: condition.name,
        category: condition.category,
        description: condition.description,
        status: selection.status as UserConditionStatus,
        notes: selection.notes,
        biomarkerCount: biomarkerCountByCondition.get(selection.conditionSlug) ?? 0,
        createdAt: new Date(selection.createdAt).toISOString(),
        updatedAt: new Date(selection.updatedAt).toISOString(),
      } satisfies UserHealthConditionSummary;
    })
    .filter((item): item is UserHealthConditionSummary => Boolean(item))
    .sort((a, b) => a.conditionName.localeCompare(b.conditionName));
}

export async function replaceUserHealthConditions(
  userId: string,
  selections: UserConditionSelection[],
): Promise<UserHealthConditionSummary[]> {
  await ensureHealthConditionsFoundation();

  const validSlugs = new Set(CURATED_CONDITIONS.map((condition) => condition.slug));
  const deduped = new Map<string, UserConditionSelection>();

  for (const selection of selections) {
    if (!validSlugs.has(selection.conditionSlug)) {
      throw new Error(`Unknown condition: ${selection.conditionSlug}`);
    }
    deduped.set(selection.conditionSlug, {
      conditionSlug: selection.conditionSlug,
      status: selection.status ?? "active",
      notes: selection.notes ?? null,
    });
  }

  const selectedSlugs = Array.from(deduped.keys());
  if (selectedSlugs.length === 0) {
    await db.delete(userHealthConditions).where(eq(userHealthConditions.userId, userId));
    return [];
  }

  await db
    .delete(userHealthConditions)
    .where(
      and(
        eq(userHealthConditions.userId, userId),
        notInArray(userHealthConditions.conditionSlug, selectedSlugs),
      ),
    );

  for (const selection of deduped.values()) {
    await db
      .insert(userHealthConditions)
      .values({
        userId,
        conditionSlug: selection.conditionSlug,
        status: selection.status ?? "active",
        notes: selection.notes ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [userHealthConditions.userId, userHealthConditions.conditionSlug],
        set: {
          status: selection.status ?? "active",
          notes: selection.notes ?? null,
          updatedAt: new Date(),
        },
      });
  }

  return getUserHealthConditions(userId);
}

export async function getUserConditionContext(userId: string): Promise<UserConditionContextItem[]> {
  await ensureHealthConditionsFoundation();
  const selections = await db
    .select()
    .from(userHealthConditions)
    .where(eq(userHealthConditions.userId, userId));

  if (selections.length === 0) return [];

  const slugs = selections.map((selection) => selection.conditionSlug);
  const [conditions, mappings] = await Promise.all([
    db.select().from(healthConditions).where(inArray(healthConditions.slug, slugs)),
    db.select().from(conditionBiomarkerMappings).where(inArray(conditionBiomarkerMappings.conditionSlug, slugs)),
  ]);

  const conditionMap = new Map(conditions.map((condition) => [condition.slug, condition]));
  const statusMap = new Map(selections.map((selection) => [selection.conditionSlug, selection.status as UserConditionStatus]));

  return mappings
    .map((mapping) => {
      const condition = conditionMap.get(mapping.conditionSlug);
      if (!condition) return null;
      return {
        conditionSlug: mapping.conditionSlug,
        conditionName: condition.name,
        category: condition.category,
        status: statusMap.get(mapping.conditionSlug) ?? "active",
        biomarkerName: mapping.biomarkerName,
        relevance: mapping.relevance as ConditionBiomarkerRelevance,
        direction: mapping.direction as ConditionBiomarkerDirection,
        rationale: mapping.rationale,
      } satisfies UserConditionContextItem;
    })
    .filter((item): item is UserConditionContextItem => Boolean(item));
}

export async function getConditionContextForBiomarker(
  userId: string,
  biomarkerName: string,
): Promise<UserConditionContextItem[]> {
  const context = await getUserConditionContext(userId);
  return context.filter((item) => biomarkerNamesMatch(item.biomarkerName, biomarkerName));
}

export async function getConditionContextForBiomarkers(
  userId: string,
  biomarkerNames: string[],
): Promise<Map<string, UserConditionContextItem[]>> {
  const context = await getUserConditionContext(userId);
  const result = new Map<string, UserConditionContextItem[]>();

  for (const biomarkerName of biomarkerNames) {
    result.set(
      biomarkerName,
      context.filter((item) => biomarkerNamesMatch(item.biomarkerName, biomarkerName)),
    );
  }

  return result;
}
