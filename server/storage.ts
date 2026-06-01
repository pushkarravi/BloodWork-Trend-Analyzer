import {
  type User,
  type BloodTestSession,
  type InsertBloodTestSession,
  type BloodTestResult,
  type InsertBloodTestResult,
  users,
  bloodTestSessions,
  bloodTestResults,
} from "@shared/schema";
import { db } from "./db";
import { eq, desc, asc, and } from "drizzle-orm";

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;

  createSession(session: InsertBloodTestSession): Promise<BloodTestSession>;
  getSessions(userId: string): Promise<BloodTestSession[]>;
  getSession(id: number, userId: string): Promise<BloodTestSession | undefined>;
  deleteSession(id: number): Promise<void>;

  createResult(result: InsertBloodTestResult): Promise<BloodTestResult>;
  createResults(results: InsertBloodTestResult[]): Promise<BloodTestResult[]>;
  getResultsBySession(sessionId: number): Promise<BloodTestResult[]>;
  getResultsByBiomarker(biomarkerName: string, userId: string): Promise<BloodTestResult[]>;
  getAllResults(userId: string): Promise<(BloodTestResult & { testDate: Date })[]>;
  deleteResult(id: number): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user || undefined;
  }

  async createSession(session: InsertBloodTestSession): Promise<BloodTestSession> {
    const [created] = await db.insert(bloodTestSessions).values(session).returning();
    return created;
  }

  async getSessions(userId: string): Promise<BloodTestSession[]> {
    return db
      .select()
      .from(bloodTestSessions)
      .where(eq(bloodTestSessions.userId, userId))
      .orderBy(desc(bloodTestSessions.testDate));
  }

  async getSession(id: number, userId: string): Promise<BloodTestSession | undefined> {
    const [session] = await db
      .select()
      .from(bloodTestSessions)
      .where(and(eq(bloodTestSessions.id, id), eq(bloodTestSessions.userId, userId)));
    return session || undefined;
  }

  async deleteSession(id: number): Promise<void> {
    await db.delete(bloodTestSessions).where(eq(bloodTestSessions.id, id));
  }

  async createResult(result: InsertBloodTestResult): Promise<BloodTestResult> {
    const [created] = await db.insert(bloodTestResults).values(result).returning();
    return created;
  }

  async createResults(results: InsertBloodTestResult[]): Promise<BloodTestResult[]> {
    if (results.length === 0) return [];
    return db.insert(bloodTestResults).values(results).returning();
  }

  async getResultsBySession(sessionId: number): Promise<BloodTestResult[]> {
    return db
      .select()
      .from(bloodTestResults)
      .where(eq(bloodTestResults.sessionId, sessionId))
      .orderBy(asc(bloodTestResults.biomarkerCategory));
  }

  async getResultsByBiomarker(
    biomarkerName: string,
    userId: string,
  ): Promise<BloodTestResult[]> {
    const results = await db
      .select({
        id: bloodTestResults.id,
        sessionId: bloodTestResults.sessionId,
        biomarkerName: bloodTestResults.biomarkerName,
        biomarkerCategory: bloodTestResults.biomarkerCategory,
        value: bloodTestResults.value,
        unit: bloodTestResults.unit,
        referenceMin: bloodTestResults.referenceMin,
        referenceMax: bloodTestResults.referenceMax,
        status: bloodTestResults.status,
        rawValue: bloodTestResults.rawValue,
        rawUnit: bloodTestResults.rawUnit,
        normalizedValue: bloodTestResults.normalizedValue,
        normalizedUnit: bloodTestResults.normalizedUnit,
        canonicalBiomarkerId: bloodTestResults.canonicalBiomarkerId,
        isDerived: bloodTestResults.isDerived,
        outlierFlag: bloodTestResults.outlierFlag,
        outlierConfirmed: bloodTestResults.outlierConfirmed,
        createdAt: bloodTestResults.createdAt,
        testDate: bloodTestSessions.testDate,
      })
      .from(bloodTestResults)
      .innerJoin(bloodTestSessions, eq(bloodTestResults.sessionId, bloodTestSessions.id))
      .where(
        and(
          eq(bloodTestResults.biomarkerName, biomarkerName),
          eq(bloodTestSessions.userId, userId),
        ),
      )
      .orderBy(asc(bloodTestSessions.testDate));
    return results as any;
  }

  async getAllResults(userId: string): Promise<(BloodTestResult & { testDate: Date })[]> {
    const results = await db
      .select({
        id: bloodTestResults.id,
        sessionId: bloodTestResults.sessionId,
        biomarkerName: bloodTestResults.biomarkerName,
        biomarkerCategory: bloodTestResults.biomarkerCategory,
        value: bloodTestResults.value,
        unit: bloodTestResults.unit,
        referenceMin: bloodTestResults.referenceMin,
        referenceMax: bloodTestResults.referenceMax,
        status: bloodTestResults.status,
        rawValue: bloodTestResults.rawValue,
        rawUnit: bloodTestResults.rawUnit,
        normalizedValue: bloodTestResults.normalizedValue,
        normalizedUnit: bloodTestResults.normalizedUnit,
        canonicalBiomarkerId: bloodTestResults.canonicalBiomarkerId,
        isDerived: bloodTestResults.isDerived,
        outlierFlag: bloodTestResults.outlierFlag,
        outlierConfirmed: bloodTestResults.outlierConfirmed,
        createdAt: bloodTestResults.createdAt,
        testDate: bloodTestSessions.testDate,
      })
      .from(bloodTestResults)
      .innerJoin(bloodTestSessions, eq(bloodTestResults.sessionId, bloodTestSessions.id))
      .where(eq(bloodTestSessions.userId, userId))
      .orderBy(desc(bloodTestSessions.testDate));
    return results as any;
  }

  async deleteResult(id: number): Promise<void> {
    await db.delete(bloodTestResults).where(eq(bloodTestResults.id, id));
  }
}

export const storage = new DatabaseStorage();
