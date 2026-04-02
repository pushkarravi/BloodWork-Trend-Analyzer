import {
  type User,
  type InsertUser,
  type BloodTestSession,
  type InsertBloodTestSession,
  type BloodTestResult,
  type InsertBloodTestResult,
  users,
  bloodTestSessions,
  bloodTestResults,
} from "@shared/schema";
import { db } from "./db";
import { eq, desc, asc } from "drizzle-orm";

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;

  createSession(session: InsertBloodTestSession): Promise<BloodTestSession>;
  getSessions(): Promise<BloodTestSession[]>;
  getSession(id: number): Promise<BloodTestSession | undefined>;
  deleteSession(id: number): Promise<void>;

  createResult(result: InsertBloodTestResult): Promise<BloodTestResult>;
  createResults(results: InsertBloodTestResult[]): Promise<BloodTestResult[]>;
  getResultsBySession(sessionId: number): Promise<BloodTestResult[]>;
  getResultsByBiomarker(biomarkerName: string): Promise<BloodTestResult[]>;
  getAllResults(): Promise<(BloodTestResult & { testDate: Date })[]>;
  deleteResult(id: number): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.username, username));
    return user || undefined;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async createSession(
    session: InsertBloodTestSession,
  ): Promise<BloodTestSession> {
    const [created] = await db
      .insert(bloodTestSessions)
      .values(session)
      .returning();
    return created;
  }

  async getSessions(): Promise<BloodTestSession[]> {
    return db
      .select()
      .from(bloodTestSessions)
      .orderBy(desc(bloodTestSessions.testDate));
  }

  async getSession(id: number): Promise<BloodTestSession | undefined> {
    const [session] = await db
      .select()
      .from(bloodTestSessions)
      .where(eq(bloodTestSessions.id, id));
    return session || undefined;
  }

  async deleteSession(id: number): Promise<void> {
    await db
      .delete(bloodTestResults)
      .where(eq(bloodTestResults.sessionId, id));
    await db
      .delete(bloodTestSessions)
      .where(eq(bloodTestSessions.id, id));
  }

  async createResult(result: InsertBloodTestResult): Promise<BloodTestResult> {
    const [created] = await db
      .insert(bloodTestResults)
      .values(result)
      .returning();
    return created;
  }

  async createResults(
    results: InsertBloodTestResult[],
  ): Promise<BloodTestResult[]> {
    if (results.length === 0) return [];
    const created = await db
      .insert(bloodTestResults)
      .values(results)
      .returning();
    return created;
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
      .innerJoin(
        bloodTestSessions,
        eq(bloodTestResults.sessionId, bloodTestSessions.id),
      )
      .where(eq(bloodTestResults.biomarkerName, biomarkerName))
      .orderBy(asc(bloodTestSessions.testDate));
    return results as any;
  }

  async getAllResults(): Promise<(BloodTestResult & { testDate: Date })[]> {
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
      .innerJoin(
        bloodTestSessions,
        eq(bloodTestResults.sessionId, bloodTestSessions.id),
      )
      .orderBy(desc(bloodTestSessions.testDate));
    return results as any;
  }

  async deleteResult(id: number): Promise<void> {
    await db.delete(bloodTestResults).where(eq(bloodTestResults.id, id));
  }
}

export const storage = new DatabaseStorage();
