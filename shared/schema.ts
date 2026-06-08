import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  varchar,
  serial,
  integer,
  real,
  timestamp,
  boolean,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const canonicalBiomarkers = pgTable("canonical_biomarkers", {
  id: serial("id").primaryKey(),
  canonicalName: text("canonical_name").notNull().unique(),
  standardUnit: text("standard_unit").notNull(),
  clinicalCategory: text("clinical_category").notNull(),
  aliases: text("aliases")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const users = pgTable("users", {
  id: varchar("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  email: text("email").unique(),
  appleId: text("apple_id").unique(),
  passwordHash: text("password_hash"),
  username: text("username").unique(),
  password: text("password"),
  resetToken: text("reset_token"),
  resetTokenExpiry: timestamp("reset_token_expiry"),
  deletedAt: timestamp("deleted_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const bloodTestSessions = pgTable("blood_test_sessions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  testDate: timestamp("test_date").notNull(),
  labName: text("lab_name"),
  notes: text("notes"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const bloodTestResults = pgTable("blood_test_results", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .references(() => bloodTestSessions.id, { onDelete: "cascade" }),
  biomarkerName: text("biomarker_name").notNull(),
  biomarkerCategory: text("biomarker_category").notNull(),
  value: real("value").notNull(),
  unit: text("unit").notNull(),
  referenceMin: real("reference_min"),
  referenceMax: real("reference_max"),
  status: text("status").notNull().default("normal"),
  rawValue: real("raw_value"),
  rawUnit: text("raw_unit"),
  normalizedValue: real("normalized_value"),
  normalizedUnit: text("normalized_unit"),
  canonicalBiomarkerId: integer("canonical_biomarker_id").references(
    () => canonicalBiomarkers.id,
  ),
  isDerived: boolean("is_derived").notNull().default(false),
  outlierFlag: boolean("outlier_flag").notNull().default(false),
  outlierConfirmed: boolean("outlier_confirmed").notNull().default(false),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const derivedMetrics = pgTable("derived_metrics", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  requiredBiomarkers: text("required_biomarkers")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  formulaKey: text("formula_key").notNull(),
  outputUnit: text("output_unit").notNull(),
  riskThresholds: jsonb("risk_thresholds"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const trendSnapshots = pgTable(
  "trend_snapshots",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 256 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    biomarkerName: text("biomarker_name").notNull(),
    slope: real("slope"),
    percentChange: real("percent_change"),
    trendClassification: text("trend_classification").notNull().default("stable"),
    calculatedAt: timestamp("calculated_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => ({
    userBiomarkerUnique: uniqueIndex("trend_snapshots_user_biomarker_idx").on(
      table.userId,
      table.biomarkerName,
    ),
  }),
);

export const biomarkerRelationships = pgTable("biomarker_relationships", {
  id: serial("id").primaryKey(),
  sourceBiomarker: text("source_biomarker").notNull(),
  targetBiomarker: text("target_biomarker").notNull(),
  relationshipType: text("relationship_type").notNull(),
  weight: real("weight").notNull().default(0.5),
});

export const healthConditions = pgTable("health_conditions", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const conditionBiomarkerMappings = pgTable(
  "condition_biomarker_mappings",
  {
    id: serial("id").primaryKey(),
    conditionSlug: text("condition_slug").notNull(),
    biomarkerName: text("biomarker_name").notNull(),
    relevance: text("relevance").$type<"primary" | "secondary" | "contextual">().notNull().default("secondary"),
    direction: text("direction").$type<"higher" | "lower" | "variable" | "contextual">().notNull().default("contextual"),
    rationale: text("rationale").notNull(),
    createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => ({
    conditionBiomarkerUnique: uniqueIndex("condition_biomarker_mappings_condition_biomarker_idx").on(
      table.conditionSlug,
      table.biomarkerName,
    ),
  }),
);

export const userHealthConditions = pgTable(
  "user_health_conditions",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 256 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conditionSlug: text("condition_slug").notNull(),
    status: text("status").$type<"active" | "history" | "monitoring">().notNull().default("active"),
    notes: text("notes"),
    createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => ({
    userConditionUnique: uniqueIndex("user_health_conditions_user_condition_idx").on(
      table.userId,
      table.conditionSlug,
    ),
  }),
);

export const systemScores = pgTable(
  "system_scores",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 256 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    score: real("score").notNull(),
    biomarkerCount: integer("biomarker_count").notNull().default(0),
    calculatedAt: timestamp("calculated_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => ({
    userCategoryUnique: uniqueIndex("system_scores_user_category_idx").on(
      table.userId,
      table.category,
    ),
  }),
);

export const insightScores = pgTable("insight_scores", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 256 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  biomarkerName: text("biomarker_name").notNull(),
  riskScore: real("risk_score").notNull(),
  rank: integer("rank").notNull(),
  confidenceScore: real("confidence_score").notNull().default(0),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const personalBaselines = pgTable(
  "personal_baselines",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id", { length: 256 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    biomarkerName: text("biomarker_name").notNull(),
    baselineValue: real("baseline_value").notNull(),
    stdDeviation: real("std_deviation").notNull().default(0),
    numSamples: integer("num_samples").notNull().default(0),
    updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => ({
    userBiomarkerUnique: uniqueIndex("personal_baselines_user_biomarker_idx").on(
      table.userId,
      table.biomarkerName,
    ),
  }),
);

export const biomarkerExplanations = pgTable("biomarker_explanations", {
  id: serial("id").primaryKey(),
  biomarkerName: text("biomarker_name").notNull(),
  sessionId: integer("session_id")
    .notNull()
    .references(() => bloodTestSessions.id, { onDelete: "cascade" }),
  jsonOutput: jsonb("json_output").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const changeEvents = pgTable("change_events", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .references(() => bloodTestSessions.id, { onDelete: "cascade" }),
  biomarkerName: text("biomarker_name").notNull(),
  eventType: text("event_type").notNull(),
  description: text("description").notNull(),
  magnitude: real("magnitude"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const healthStories = pgTable("health_stories", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .unique()
    .references(() => bloodTestSessions.id, { onDelete: "cascade" }),
  narrative: text("narrative").notNull(),
  confidence: text("confidence").$type<"high" | "medium" | "low">(),
  confidenceReason: text("confidence_reason"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const sessionTags = pgTable("session_tags", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .references(() => bloodTestSessions.id, { onDelete: "cascade" }),
  tag: text("tag").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const goals = pgTable("goals", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "cascade" }),
  biomarkerName: text("biomarker_name").notNull(),
  targetValue: real("target_value").notNull(),
  direction: text("direction").$type<"increase" | "decrease">().notNull(),
  startValue: real("start_value"),
  startDate: timestamp("start_date"),
  deadline: timestamp("deadline"),
  unit: text("unit"),
  notes: text("notes"),
  status: text("status").$type<"active" | "completed" | "paused">().notNull().default("active"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const timelineNarratives = pgTable("timeline_narratives", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .unique()
    .references(() => bloodTestSessions.id, { onDelete: "cascade" }),
  narrativeText: text("narrative_text").notNull(),
  sentiment: text("sentiment").$type<"improving" | "worsening" | "mixed" | "stable">().notNull().default("stable"),
  generatedAt: timestamp("generated_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  email: true,
  passwordHash: true,
});

export const insertBloodTestSessionSchema = createInsertSchema(
  bloodTestSessions,
).omit({
  id: true,
  createdAt: true,
});

export const insertBloodTestResultSchema = createInsertSchema(
  bloodTestResults,
).omit({
  id: true,
  createdAt: true,
});

export const insertCanonicalBiomarkerSchema = createInsertSchema(
  canonicalBiomarkers,
).omit({
  id: true,
  createdAt: true,
});

export const insertDerivedMetricSchema = createInsertSchema(derivedMetrics).omit({
  id: true,
  createdAt: true,
});

export const insertTrendSnapshotSchema = createInsertSchema(trendSnapshots).omit({
  id: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type BloodTestSession = typeof bloodTestSessions.$inferSelect;
export type InsertBloodTestSession = z.infer<typeof insertBloodTestSessionSchema>;
export type BloodTestResult = typeof bloodTestResults.$inferSelect;
export type InsertBloodTestResult = z.infer<typeof insertBloodTestResultSchema>;
export type CanonicalBiomarker = typeof canonicalBiomarkers.$inferSelect;
export type InsertCanonicalBiomarker = z.infer<typeof insertCanonicalBiomarkerSchema>;
export type DerivedMetric = typeof derivedMetrics.$inferSelect;
export type InsertDerivedMetric = z.infer<typeof insertDerivedMetricSchema>;
export type TrendSnapshot = typeof trendSnapshots.$inferSelect;
export type InsertTrendSnapshot = z.infer<typeof insertTrendSnapshotSchema>;
export type BiomarkerRelationship = typeof biomarkerRelationships.$inferSelect;
export type HealthCondition = typeof healthConditions.$inferSelect;
export type ConditionBiomarkerMapping = typeof conditionBiomarkerMappings.$inferSelect;
export type UserHealthCondition = typeof userHealthConditions.$inferSelect;
export type SystemScore = typeof systemScores.$inferSelect;
export type InsightScore = typeof insightScores.$inferSelect;
export type BiomarkerExplanation = typeof biomarkerExplanations.$inferSelect;
export type PersonalBaseline = typeof personalBaselines.$inferSelect;
export type ChangeEvent = typeof changeEvents.$inferSelect;
export type HealthStory = typeof healthStories.$inferSelect;
export type SessionTag = typeof sessionTags.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type TimelineNarrative = typeof timelineNarratives.$inferSelect;
