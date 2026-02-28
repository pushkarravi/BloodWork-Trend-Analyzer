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
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const bloodTestSessions = pgTable("blood_test_sessions", {
  id: serial("id").primaryKey(),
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
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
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

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type BloodTestSession = typeof bloodTestSessions.$inferSelect;
export type InsertBloodTestSession = z.infer<
  typeof insertBloodTestSessionSchema
>;
export type BloodTestResult = typeof bloodTestResults.$inferSelect;
export type InsertBloodTestResult = z.infer<typeof insertBloodTestResultSchema>;
