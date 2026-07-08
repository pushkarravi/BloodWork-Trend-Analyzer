import type { Express, Request, Response } from "express";
import { createServer, type Server } from "node:http";
import { GoogleGenAI } from "@google/genai";
import PDFDocument from "pdfkit";
import { storage } from "./storage";
import { matchCanonicalBiomarker } from "./biomarker-matcher";
import { convertToStandardUnit } from "./unit-conversion";
import { computeDerivedMetrics } from "./derived-metrics";
import { calculateTrends } from "./trend-engine";
import { computeSystemScores } from "./system-scores";
import { computeRiskScores } from "./risk-scores";
import { computeBaselines, detectOutliers } from "./baselines";
import { detectChangeEvents } from "./change-events";
import { generateHealthStory, getLatestHealthStory } from "./health-story";
import { getHealthIntelligence } from "./health-intelligence";
import {
  getConditionCatalog,
  getConditionContextForBiomarker,
  getUserHealthConditions,
  replaceUserHealthConditions,
  type UserConditionSelection,
} from "./health-conditions";
import { generateTimelineNarrative, getAllTimelineNarratives } from "./timeline-narrative";
import { getOrCreateExplanation, getSystemCategory } from "./ai-explanation";
import { db } from "./db";
import {
  users,
  trendSnapshots,
  insightScores,
  systemScores,
  bloodTestResults,
  bloodTestSessions,
  changeEvents,
  sessionTags,
  goals,
} from "@shared/schema";
import { eq, sql, desc, and } from "drizzle-orm";
import { authMiddleware, optionalAuthMiddleware, signToken, signBackupToken } from "./auth";
import bcrypt from "bcryptjs";
import { createRemoteJWKSet, jwtVerify } from "jose";

const appleJWKS = createRemoteJWKSet(
  new URL("https://appleid.apple.com/auth/keys"),
);

const ai = new GoogleGenAI({
  apiKey: process.env.AI_INTEGRATIONS_GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "",
    baseUrl: process.env.AI_INTEGRATIONS_GEMINI_BASE_URL,
  },
});

export async function registerRoutes(app: Express): Promise<Server> {
  // ──────────────────────────────────────────
  // AUTH ROUTES (no auth middleware required)
  // ──────────────────────────────────────────

  app.post("/api/auth/register", async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: "Email and password are required" });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: "Password must be at least 8 characters" });
      }
      const normalizedEmail = email.trim().toLowerCase();
      const [existing] = await db.select().from(users).where(eq(users.email, normalizedEmail));
      if (existing) {
        return res.status(409).json({ error: "An account with this email already exists" });
      }
      const passwordHash = await bcrypt.hash(password, 12);
      const [user] = await db
        .insert(users)
        .values({ email: normalizedEmail, passwordHash })
        .returning();
      const token = signToken(user.id);
      res.status(201).json({ token, user: { id: user.id, email: user.email } });
    } catch (error) {
      console.error("Error registering user:", error);
      res.status(500).json({ error: "Registration failed" });
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: "Email and password are required" });
      }
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email.trim().toLowerCase()));
      if (!user || !user.passwordHash || user.deletedAt) {
        return res.status(401).json({ error: "Invalid email or password" });
      }
      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        return res.status(401).json({ error: "Invalid email or password" });
      }
      const token = signToken(user.id);
      res.json({ token, user: { id: user.id, email: user.email } });
    } catch (error) {
      console.error("Error logging in:", error);
      res.status(500).json({ error: "Login failed" });
    }
  });

  app.post("/api/auth/apple", async (req: Request, res: Response) => {
    try {
      const { identityToken } = req.body;
      if (!identityToken) {
        return res.status(400).json({ error: "Identity token is required" });
      }

      // Verify Apple identity token signature against Apple's public keys (JWKS).
      // Extract email from the *verified* payload — never trust body-supplied email
      // for account linking (prevents account-takeover via forged body email).
      let appleUserId = "";
      let verifiedEmail: string | null = null;
      // Always accept the production bundle ID. In non-production environments
      // also accept the Expo Go client ID so sign-in works during development.
      // Never widen the trust scope in production to avoid token confusion attacks.
      const acceptedAudiences = ["com.vitaltrack"];
      if (process.env.NODE_ENV !== "production") {
        acceptedAudiences.push("host.exp.exponent");
      }
      let lastErr: unknown;
      let verified = false;
      for (const aud of acceptedAudiences) {
        try {
          const { payload } = await jwtVerify(identityToken, appleJWKS, {
            issuer: "https://appleid.apple.com",
            audience: aud,
          });
          if (!payload.sub) throw new Error("Missing sub claim");
          appleUserId = payload.sub;
          verifiedEmail =
            typeof payload.email === "string"
              ? payload.email.trim().toLowerCase()
              : null;
          verified = true;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!verified) {
        console.error("Apple identity token verification failed:", lastErr);
        return res.status(400).json({ error: "Invalid Apple identity token" });
      }

      // Find or create user — match exclusively on verified Apple sub (appleId).
      // Never do email-based account linking here: an attacker with a valid Apple
      // token for a different account could claim another user's email account.
      let [user] = await db.select().from(users).where(eq(users.appleId, appleUserId));

      if (!user) {
        [user] = await db
          .insert(users)
          .values({ appleId: appleUserId, email: verifiedEmail })
          .returning();
      }

      const token = signToken(user.id);
      res.json({ token, user: { id: user.id, email: user.email } });
    } catch (error) {
      console.error("Error with Apple sign-in:", error);
      res.status(500).json({ error: "Apple sign-in failed" });
    }
  });

  app.get("/api/auth/me", authMiddleware, async (req: Request, res: Response) => {
    try {
      const [user] = await db.select().from(users).where(eq(users.id, req.userId));
      if (!user || user.deletedAt) {
        return res.status(401).json({ error: "User not found" });
      }
      res.json({ user: { id: user.id, email: user.email } });
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ error: "Failed to fetch user" });
    }
  });

  app.delete("/api/auth/account", authMiddleware, async (req: Request, res: Response) => {
    try {
      await db.delete(users).where(eq(users.id, req.userId));
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting account:", error);
      res.status(500).json({ error: "Account deletion failed" });
    }
  });

  app.post("/api/auth/reset-password-request", async (req: Request, res: Response) => {
    try {
      const { email } = req.body;
      if (!email) return res.status(400).json({ error: "Email is required" });
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email.trim().toLowerCase()));
      if (user && !user.deletedAt) {
        const resetToken = crypto.randomUUID();
        const expiry = new Date(Date.now() + 60 * 60 * 1000);
        await db
          .update(users)
          .set({ resetToken, resetTokenExpiry: expiry })
          .where(eq(users.id, user.id));
        // TODO: Send reset email — for now log the token
        console.log(`[Password Reset] Token for ${email}: ${resetToken}`);
      }
      res.json({ message: "If an account exists with this email, a reset link has been sent." });
    } catch (error) {
      console.error("Error requesting password reset:", error);
      res.status(500).json({ error: "Failed to process request" });
    }
  });

  app.post("/api/auth/reset-password", async (req: Request, res: Response) => {
    try {
      const { token, password } = req.body;
      if (!token || !password) {
        return res.status(400).json({ error: "Token and password are required" });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: "Password must be at least 8 characters" });
      }
      const [user] = await db.select().from(users).where(eq(users.resetToken, token));
      if (!user || !user.resetTokenExpiry || user.resetTokenExpiry < new Date()) {
        return res.status(400).json({ error: "Invalid or expired reset token" });
      }
      const passwordHash = await bcrypt.hash(password, 12);
      await db
        .update(users)
        .set({ passwordHash, resetToken: null, resetTokenExpiry: null })
        .where(eq(users.id, user.id));
      res.json({ message: "Password updated successfully" });
    } catch (error) {
      console.error("Error resetting password:", error);
      res.status(500).json({ error: "Password reset failed" });
    }
  });

  app.post("/api/auth/logout", authMiddleware, async (_req: Request, res: Response) => {
    // JWT is stateless; the client clears the token locally.
    // Future: add the token to a server-side denylist for immediate revocation.
    res.json({ message: "Logged out successfully" });
  });

  // ──────────────────────────────────────────
  // EXPORT / IMPORT ROUTES (optional auth — accessible without a JWT)
  // ──────────────────────────────────────────
  app.use(["/api/export", "/api/import"], optionalAuthMiddleware);

  app.get("/api/export/json", async (req: Request, res: Response) => {
    const userId = req.optionalUserId;
    const filename = `vitaltrack-backup-${new Date().toISOString().split("T")[0]}.json`;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

    if (!userId) {
      return res.json({ exportVersion: "2.0", exportedAt: new Date().toISOString(), sessions: [], goals: [], trends: [] });
    }

    try {
      const sessionRows = await db
        .select()
        .from(bloodTestSessions)
        .where(eq(bloodTestSessions.userId, userId))
        .orderBy(desc(bloodTestSessions.testDate));

      const allTagRows = await db
        .select()
        .from(sessionTags)
        .where(sql`session_id IN (SELECT id FROM blood_test_sessions WHERE user_id = ${userId})`);

      const tagsBySession: Record<number, string[]> = {};
      for (const t of allTagRows) {
        if (!tagsBySession[t.sessionId]) tagsBySession[t.sessionId] = [];
        tagsBySession[t.sessionId].push(t.tag);
      }

      const sessionsWithResults = await Promise.all(
        sessionRows.map(async (session) => {
          const results = await db
            .select()
            .from(bloodTestResults)
            .where(eq(bloodTestResults.sessionId, session.id));
          return { ...session, tags: tagsBySession[session.id] ?? [], results };
        }),
      );

      const goalRows = await db.select().from(goals).where(eq(goals.userId, userId));
      const trendRows = await db.select().from(trendSnapshots).where(eq(trendSnapshots.userId, userId));

      const envelope = {
        exportVersion: "2.0",
        exportedAt: new Date().toISOString(),
        userId,
        backupToken: signBackupToken(userId),
        sessions: sessionsWithResults,
        goals: goalRows,
        trends: trendRows,
      };

      res.json(envelope);
    } catch (error) {
      console.error("Error exporting JSON:", error);
      res.status(500).json({ error: "Failed to export data" });
    }
  });

  app.get("/api/export/csv", async (req: Request, res: Response) => {
    const userId = req.optionalUserId;
    const filename = `vitaltrack-results-${new Date().toISOString().split("T")[0]}.csv`;
    const header = "date,lab_name,biomarker_name,category,value,unit,reference_min,reference_max,status,is_derived";
    if (!userId) {
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.send(header);
    }
    try {
      const rows = await db
        .select({
          testDate: bloodTestSessions.testDate,
          labName: bloodTestSessions.labName,
          biomarkerName: bloodTestResults.biomarkerName,
          biomarkerCategory: bloodTestResults.biomarkerCategory,
          value: bloodTestResults.value,
          unit: bloodTestResults.unit,
          referenceMin: bloodTestResults.referenceMin,
          referenceMax: bloodTestResults.referenceMax,
          status: bloodTestResults.status,
          isDerived: bloodTestResults.isDerived,
        })
        .from(bloodTestResults)
        .innerJoin(bloodTestSessions, eq(bloodTestResults.sessionId, bloodTestSessions.id))
        .where(eq(bloodTestSessions.userId, userId))
        .orderBy(desc(bloodTestSessions.testDate));

      const escape = (v: any) => {
        if (v == null) return "";
        const s = String(v);
        return s.includes(",") || s.includes('"') || s.includes("\n")
          ? `"${s.replace(/"/g, '""')}"`
          : s;
      };

      const csvHeader = ["date", "lab_name", "biomarker_name", "category", "value", "unit", "reference_min", "reference_max", "status", "is_derived"];
      const lines = [
        csvHeader.join(","),
        ...rows.map((r) =>
          [
            escape(r.testDate ? new Date(r.testDate).toISOString().split("T")[0] : ""),
            escape(r.labName),
            escape(r.biomarkerName),
            escape(r.biomarkerCategory),
            escape(r.value),
            escape(r.unit),
            escape(r.referenceMin),
            escape(r.referenceMax),
            escape(r.status),
            escape(r.isDerived ? "yes" : "no"),
          ].join(","),
        ),
      ];

      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.send(lines.join("\n"));
    } catch (error) {
      console.error("Error exporting CSV:", error);
      res.status(500).json({ error: "Failed to export CSV" });
    }
  });

  app.post("/api/export/pdf", async (req: Request, res: Response) => {
    const userId = req.optionalUserId;
    if (!userId) {
      const emptyHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"/><title>VitalTrack Health Report</title></head><body style="font-family:-apple-system,Helvetica,Arial,sans-serif;padding:32px;color:#1a1a1a;"><h1 style="color:#1B5E3F;">VitalTrack Health Report</h1><p style="color:#6B7280;">No data available. Sign in and add your blood work results to generate a personalised report.</p></body></html>`;
      res.setHeader("Content-Type", "text/html");
      return res.send(emptyHtml);
    }
    try {
      const allResultRows = await db
        .select({
          biomarkerName: bloodTestResults.biomarkerName,
          biomarkerCategory: bloodTestResults.biomarkerCategory,
          value: bloodTestResults.value,
          unit: bloodTestResults.unit,
          referenceMin: bloodTestResults.referenceMin,
          referenceMax: bloodTestResults.referenceMax,
          status: bloodTestResults.status,
          isDerived: bloodTestResults.isDerived,
          testDate: bloodTestSessions.testDate,
        })
        .from(bloodTestResults)
        .innerJoin(bloodTestSessions, eq(bloodTestResults.sessionId, bloodTestSessions.id))
        .where(eq(bloodTestSessions.userId, userId))
        .orderBy(desc(bloodTestSessions.testDate));

      const latestByBiomarker = new Map<string, typeof allResultRows[0]>();
      for (const r of allResultRows) {
        if (r.isDerived) continue;
        if (!latestByBiomarker.has(r.biomarkerName)) latestByBiomarker.set(r.biomarkerName, r);
      }
      const latestResults = Array.from(latestByBiomarker.values()).sort((a, b) =>
        (a.biomarkerCategory ?? "").localeCompare(b.biomarkerCategory ?? ""),
      );

      const [scores, rawGoals] = await Promise.all([
        db.select().from(systemScores).where(eq(systemScores.userId, userId)),
        db.select().from(goals).where(eq(goals.userId, userId)),
      ]);
      const enrichedGoals = await enrichGoals(rawGoals, userId);
      const allSessions = await db
        .select()
        .from(bloodTestSessions)
        .where(eq(bloodTestSessions.userId, userId))
        .orderBy(desc(bloodTestSessions.testDate));
      const latestSession = allSessions[0];

      const bm = (name: string) => latestByBiomarker.get(name)?.value ?? null;
      const albumin = bm("Albumin");
      const creatinine = bm("Creatinine") ?? bm("Creatinine, Serum");
      const glucose = bm("Glucose") ?? bm("Glucose, Fasting");
      const crp = bm("C-Reactive Protein") ?? bm("CRP") ?? bm("hs-CRP");
      const lymph = bm("Lymphocytes %") ?? bm("Lymphocyte %");
      const mcv = bm("MCV");
      const rdw = bm("RDW");
      const alp = bm("Alkaline Phosphatase");
      const wbc = bm("WBC") ?? bm("White Blood Cells");

      let phenoAgeNote = "";
      if (albumin && creatinine && glucose && crp && lymph && mcv && rdw && alp && wbc) {
        try {
          const xb =
            -19.9067 + -0.0336 * albumin + 0.0095 * creatinine +
            0.1953 * glucose * 0.0555 + 0.0954 * Math.log(crp) +
            -0.012 * lymph + 0.0268 * mcv + 0.3306 * rdw +
            0.00188 * alp + 0.0554 * wbc;
          const mortalityRisk = 1 - Math.exp((-1.51714 * Math.exp(xb)) / 0.0076927);
          const phenoAge = 141.50225 + Math.log(-0.00553 * Math.log(1 - mortalityRisk)) / 0.090165;
          phenoAgeNote = `<p style="font-size:16px;color:#1B5E3F;font-weight:600;margin:0 0 20px;">Phenotypic Age: <strong>${Math.round(phenoAge * 10) / 10} years</strong></p>`;
        } catch {}
      }

      const statusColor = (s: string) =>
        s === "normal" ? "#2E7D32" : s === "critical" ? "#C62828" : "#E65100";
      const statusLabel = (s: string) =>
        s === "normal" ? "Optimal" : s === "critical" ? "Critical" : s === "high" ? "High" : s === "low" ? "Low" : s;

      const scoreRows = scores
        .map((sc) => `<tr><td style="padding:8px 12px;border-bottom:1px solid #eee;">${sc.category}</td><td style="padding:8px 12px;border-bottom:1px solid #eee;font-weight:600;color:#1B5E3F;">${Math.round(sc.score)}/100</td></tr>`)
        .join("");

      const grouped: Record<string, typeof latestResults> = {};
      for (const r of latestResults) {
        const cat = r.biomarkerCategory || "Other";
        if (!grouped[cat]) grouped[cat] = [];
        grouped[cat].push(r);
      }
      const resultRows = Object.entries(grouped)
        .map(([cat, items]) =>
          `<tr><td colspan="5" style="padding:10px 12px 4px;background:#f5f5f5;font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;color:#555;">${cat}</td></tr>` +
          items.map((r) =>
            `<tr><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;">${r.biomarkerName}</td><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;font-weight:600;">${r.value % 1 === 0 ? r.value : r.value.toFixed(2)}</td><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;color:#888;">${r.unit}</td><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;color:#888;">${r.referenceMin != null && r.referenceMax != null ? `${r.referenceMin}–${r.referenceMax}` : r.referenceMax != null ? `<${r.referenceMax}` : r.referenceMin != null ? `>${r.referenceMin}` : "—"}</td><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;font-weight:600;color:${statusColor(r.status)};">${statusLabel(r.status)}</td></tr>`,
          ).join("")
        ).join("");

      const fmtGoalValue = (value: unknown, unit?: string | null) => {
        const numeric = typeof value === "number" ? value : Number(value);
        if (!Number.isFinite(numeric)) return "—";
        return `${numeric % 1 === 0 ? numeric : numeric.toFixed(2)}${unit ? ` ${unit}` : ""}`;
      };
      const goalRowsHtml = enrichedGoals
        .filter((g) => g.currentValue != null || g.startValue != null)
        .map((g) => {
          const pct = Math.max(0, Math.min(100, Math.round(g.progressPercent ?? 0)));
          const barColor = g.status === "completed" || g.isComplete ? "#2E7D32" : pct >= 60 ? "#E65100" : "#1B5E3F";
          const deadline = g.deadline ? new Date(g.deadline).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";
          const remaining = g.remainingDelta == null ? "—" : fmtGoalValue(g.remainingDelta, g.unit ?? g.currentUnit);
          return `<tr><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;">${g.biomarkerName}<div style="color:#888;font-size:12px;margin-top:2px;">${g.status}${g.notes ? ` · ${g.notes}` : ""}</div></td><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;">${fmtGoalValue(g.currentValue, g.currentUnit ?? g.unit)}</td><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;">${fmtGoalValue(g.targetValue, g.unit ?? g.currentUnit)}</td><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;">${remaining}</td><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;"><div style="background:#E5E7EB;border-radius:999px;height:8px;width:100%;"><div style="height:8px;border-radius:999px;width:${pct}%;background:${barColor};"></div></div><div style="font-weight:700;color:${barColor};font-size:12px;margin-top:3px;">${pct}%</div></td><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;color:#888;">${deadline}</td></tr>`;
        })
        .join("");

      const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"/><title>VitalTrack Health Report</title><style>body{font-family:-apple-system,Helvetica,Arial,sans-serif;margin:0;padding:32px;color:#1a1a1a;background:#fff;}h1{color:#1B5E3F;font-size:26px;margin-bottom:4px;}.subtitle{color:#6B7280;font-size:14px;margin-bottom:20px;}.section-title{font-size:14px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#1B5E3F;margin-bottom:10px;margin-top:28px;}table{width:100%;border-collapse:collapse;font-size:14px;}th{padding:10px 12px;text-align:left;background:#1B5E3F;color:#fff;font-weight:600;}.footer{margin-top:40px;font-size:11px;color:#9CA3AF;text-align:center;border-top:1px solid #eee;padding-top:16px;}</style></head><body><h1>VitalTrack Health Report</h1><div class="subtitle">Generated ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })} &nbsp;•&nbsp; ${allSessions.length} session${allSessions.length !== 1 ? "s" : ""} tracked${latestSession ? ` &nbsp;•&nbsp; Latest: ${new Date(latestSession.testDate).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}${latestSession.labName ? ` (${latestSession.labName})` : ""}` : ""}</div>${phenoAgeNote}${scores.length > 0 ? `<div class="section-title">System Health Scores</div><table><tr><th>System</th><th>Score</th></tr>${scoreRows}</table>` : ""}${goalRowsHtml ? `<div class="section-title">Goal Progress</div><table><tr><th>Goal</th><th>Current</th><th>Target</th><th>Remaining</th><th>Progress</th><th>Deadline</th></tr>${goalRowsHtml}</table>` : ""}${latestResults.length > 0 ? `<div class="section-title">Latest Value Per Biomarker (${latestResults.length} tracked)</div><table><tr><th>Biomarker</th><th>Value</th><th>Unit</th><th>Reference Range</th><th>Status</th></tr>${resultRows}</table>` : "<p style='color:#888;'>No results to display.</p>"}<div class="footer">VitalTrack — Personal health tracking. This report is for informational purposes only and is not medical advice.</div></body></html>`;

      res.setHeader("Content-Type", "text/html");
      res.send(html);
    } catch (error) {
      console.error("Error generating PDF:", error);
      res.status(500).json({ error: "Failed to generate report" });
    }
  });

  app.post("/api/import/json", async (req: Request, res: Response) => {
    const userId = req.optionalUserId;
    if (!userId) return res.status(400).json({ error: "Sign in to restore your backup — we need to know which account to import into" });
    try {
      const { sessions: importSessions, goals: importGoals } = req.body;

      if (!importSessions || !Array.isArray(importSessions)) {
        return res.status(400).json({ error: "Invalid backup file: sessions array required" });
      }

      const existingSessionRows = await db
        .select({ id: bloodTestSessions.id, testDate: bloodTestSessions.testDate })
        .from(bloodTestSessions)
        .where(eq(bloodTestSessions.userId, userId));

      const sessionByDay = new Map<string, number>();
      for (const s of existingSessionRows) {
        sessionByDay.set(new Date(s.testDate).toISOString().split("T")[0], s.id);
      }

      let sessionsCreated = 0;
      let resultsImported = 0;
      let resultsSkipped = 0;

      for (const s of importSessions) {
        if (!s.testDate) continue;
        const dayKey = new Date(s.testDate).toISOString().split("T")[0];

        let sessionId = sessionByDay.get(dayKey);
        if (!sessionId) {
          const [newSession] = await db
            .insert(bloodTestSessions)
            .values({ userId, testDate: new Date(s.testDate), labName: s.labName ?? null, notes: s.notes ?? null })
            .returning();
          sessionId = newSession.id;
          sessionByDay.set(dayKey, sessionId);
          sessionsCreated++;

          if (s.tags && Array.isArray(s.tags) && s.tags.length > 0) {
            await db.insert(sessionTags).values(
              s.tags.filter(Boolean).map((tag: string) => ({ sessionId: sessionId!, tag: tag.trim().toLowerCase() })),
            );
          }
        }

        if (!s.results || !Array.isArray(s.results) || s.results.length === 0) continue;

        const existingResultNames = new Set(
          (await db.select({ biomarkerName: bloodTestResults.biomarkerName }).from(bloodTestResults).where(eq(bloodTestResults.sessionId, sessionId)))
            .map((r) => r.biomarkerName),
        );

        const toInsert = s.results
          .filter((r: any) => r.biomarkerName && r.value != null && !r.isDerived)
          .filter((r: any) => {
            if (existingResultNames.has(r.biomarkerName)) { resultsSkipped++; return false; }
            existingResultNames.add(r.biomarkerName);
            return true;
          })
          .map((r: any) => ({
            sessionId: sessionId!,
            biomarkerName: r.biomarkerName,
            biomarkerCategory: r.biomarkerCategory || "Other",
            value: Number(r.value),
            unit: r.unit || "",
            referenceMin: r.referenceMin != null ? Number(r.referenceMin) : null,
            referenceMax: r.referenceMax != null ? Number(r.referenceMax) : null,
            status: r.status || "normal",
            rawValue: r.rawValue != null ? Number(r.rawValue) : null,
            rawUnit: r.rawUnit ?? null,
            normalizedValue: r.normalizedValue != null ? Number(r.normalizedValue) : null,
            normalizedUnit: r.normalizedUnit ?? null,
            isDerived: false,
          }));

        if (toInsert.length > 0) {
          await db.insert(bloodTestResults).values(toInsert);
          resultsImported += toInsert.length;
          try { await computeDerivedMetrics(sessionId); await calculateTrends(sessionId, userId); } catch {}
        }
      }

      if (importGoals && Array.isArray(importGoals)) {
        const existingGoals = await db.select({ biomarkerName: goals.biomarkerName }).from(goals).where(eq(goals.userId, userId));
        const existingGoalNames = new Set(existingGoals.map((g) => g.biomarkerName));
        for (const g of importGoals) {
          if (!g.biomarkerName || g.targetValue == null || !g.direction) continue;
          if (existingGoalNames.has(g.biomarkerName)) continue;
          const deadline = g.deadline ? new Date(g.deadline) : null;
          const startDate = g.startDate ? new Date(g.startDate) : null;
          await db.insert(goals).values({
            userId,
            biomarkerName: String(g.biomarkerName),
            targetValue: Number(g.targetValue),
            direction: g.direction === "increase" ? "increase" : "decrease",
            startValue: g.startValue == null ? null : Number(g.startValue),
            startDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate : null,
            deadline: deadline && !Number.isNaN(deadline.getTime()) ? deadline : null,
            unit: typeof g.unit === "string" ? g.unit : null,
            notes: typeof g.notes === "string" ? g.notes : null,
            status: normalizeGoalStatus(g.status),
            updatedAt: new Date(),
          });
          existingGoalNames.add(g.biomarkerName);
        }
      }

      const message =
        sessionsCreated === 0 && resultsImported === 0
          ? `Nothing new to import — all ${resultsSkipped} result${resultsSkipped !== 1 ? "s" : ""} already exist.`
          : `Imported ${resultsImported} result${resultsImported !== 1 ? "s" : ""} across ${sessionsCreated} new session${sessionsCreated !== 1 ? "s" : ""}. Skipped ${resultsSkipped} duplicate${resultsSkipped !== 1 ? "s" : ""}.`;

      res.json({ sessionsCreated, resultsImported, resultsSkipped, message });
    } catch (error) {
      console.error("Error importing JSON:", error);
      res.status(500).json({ error: "Failed to import data" });
    }
  });

  // ──────────────────────────────────────────
  // PRIVACY POLICY (public — no auth required)
  // ──────────────────────────────────────────
  app.get("/privacy-policy", (_req: Request, res: Response) => {
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>VitalTrack Privacy Policy</title>
  <style>
    body { font-family: -apple-system, Helvetica, Arial, sans-serif; max-width: 680px; margin: 0 auto; padding: 32px 20px 64px; color: #1a1a1a; line-height: 1.6; }
    h1 { color: #1B5E3F; font-size: 26px; margin-bottom: 4px; }
    .updated { color: #6B7280; font-size: 14px; margin-bottom: 28px; }
    h2 { color: #1B5E3F; font-size: 18px; margin-top: 32px; margin-bottom: 8px; }
    p { color: #374151; margin-bottom: 14px; }
    ul { color: #374151; padding-left: 20px; margin-bottom: 14px; }
    li { margin-bottom: 6px; }
    .footer { margin-top: 48px; font-size: 12px; color: #9CA3AF; border-top: 1px solid #E5E7EB; padding-top: 16px; }
  </style>
</head>
<body>
  <h1>VitalTrack Privacy Policy</h1>
  <p class="updated">Last updated: June 2025</p>

  <p>VitalTrack is a personal blood work tracking app. We take your privacy seriously. This policy explains what data we collect, how we use it, and your rights.</p>

  <h2>1. Data We Collect</h2>
  <p>We collect only the information you provide directly:</p>
  <ul>
    <li><strong>Account information:</strong> your email address and a hashed password (or your Apple ID if you sign in with Apple).</li>
    <li><strong>Health data:</strong> blood test results, biomarker values, session dates, lab names, and notes that you enter or scan.</li>
    <li><strong>Usage data:</strong> we do not collect analytics, crash reports, or behavioral tracking data.</li>
  </ul>

  <h2>2. How Your Data Is Stored</h2>
  <p>All data is stored in a private, server-side database. Each account's data is isolated and inaccessible to other users. We do not store data on third-party analytics platforms.</p>

  <h2>3. AI Features &amp; Google Gemini</h2>
  <p>VitalTrack uses Google Gemini to power optional AI features:</p>
  <ul>
    <li><strong>Lab report scanning:</strong> when you scan a document, the image is sent to Gemini to extract biomarker values.</li>
    <li><strong>Biomarker explanations &amp; action plans:</strong> biomarker names and values are sent to Gemini to generate personalised explanations.</li>
  </ul>
  <p>These requests are made only when you actively use an AI feature. No data is stored by Google beyond what Google's standard API terms of service allow. You can use the core app (manual entry, trend charts, history) without enabling any AI feature.</p>
  <p>Google's privacy policy: <a href="https://policies.google.com/privacy">https://policies.google.com/privacy</a></p>

  <h2>4. Data Sharing</h2>
  <p>We do <strong>not</strong> sell, rent, or share your health data with advertisers, data brokers, insurance companies, employers, or any other third party. The only external service that receives any of your data is Google Gemini, and only as described in Section 3 above.</p>

  <h2>5. Data Retention &amp; Deletion</h2>
  <p>Your data is retained for as long as your account exists. You can permanently delete all your data and your account at any time from <strong>Privacy &amp; Data</strong> in the app. Deletion is immediate and irreversible — all sessions, results, and account records are erased from our servers.</p>

  <h2>6. Security</h2>
  <p>Passwords are hashed using bcrypt. All data is transmitted over HTTPS. We apply standard security practices to protect your data.</p>

  <h2>7. Children's Privacy</h2>
  <p>VitalTrack is intended for users aged 18 and older. We do not knowingly collect data from children under 13.</p>

  <h2>8. Changes to This Policy</h2>
  <p>If we make material changes to this policy, we will update the "Last updated" date above and, where appropriate, notify you within the app.</p>

  <h2>9. Contact</h2>
  <p>Questions about this policy? Contact us through the app or the Replit project page.</p>

  <div class="footer">VitalTrack — Personal health tracking. This app is not a medical device and does not provide medical advice.</div>
</body>
</html>`;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  });

  // ──────────────────────────────────────────
  // AUTH MIDDLEWARE — applies to all routes below
  // ──────────────────────────────────────────
  app.use(authMiddleware);

  // ──────────────────────────────────────────
  // PROTECTED DATA ROUTES
  // ──────────────────────────────────────────

  app.get("/api/sessions", async (req: Request, res: Response) => {
    try {
      const sessions = await storage.getSessions(req.userId);
      const allTags = await db
        .select()
        .from(sessionTags)
        .where(
          sql`session_id IN (SELECT id FROM blood_test_sessions WHERE user_id = ${req.userId})`,
        );
      const tagsBySession: Record<number, string[]> = {};
      for (const t of allTags) {
        if (!tagsBySession[t.sessionId]) tagsBySession[t.sessionId] = [];
        tagsBySession[t.sessionId].push(t.tag);
      }
      res.json(sessions.map((s) => ({ ...s, tags: tagsBySession[s.id] ?? [] })));
    } catch (error) {
      console.error("Error fetching sessions:", error);
      res.status(500).json({ error: "Failed to fetch sessions" });
    }
  });

  app.get("/api/sessions/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(String(req.params.id), 10);
      const session = await storage.getSession(id, req.userId);
      if (!session) return res.status(404).json({ error: "Session not found" });
      const results = await storage.getResultsBySession(id);
      res.json({ ...session, results });
    } catch (error) {
      console.error("Error fetching session:", error);
      res.status(500).json({ error: "Failed to fetch session" });
    }
  });

  app.post("/api/sessions", async (req: Request, res: Response) => {
    try {
      const { testDate, labName, notes, results, tags } = req.body;
      const session = await storage.createSession(
        { testDate: new Date(testDate), labName, notes, userId: req.userId },
      );

      let createdResults: any[] = [];
      if (results && results.length > 0) {
        const normalizedResults = [];
        for (const r of results) {
          const canonical = await matchCanonicalBiomarker(r.biomarkerName);
          let normalizedValue: number | null = null;
          let normalizedUnit: string | null = null;
          let canonicalBiomarkerId: number | null = null;

          if (canonical) {
            canonicalBiomarkerId = canonical.id;
            if (r.unit && r.unit !== canonical.standardUnit) {
              try {
                normalizedValue = convertToStandardUnit(
                  r.value,
                  r.unit,
                  canonical.standardUnit,
                  canonical.canonicalName,
                );
                normalizedUnit = canonical.standardUnit;
              } catch {
                normalizedValue = null;
                normalizedUnit = null;
              }
            } else {
              normalizedValue = r.value;
              normalizedUnit = canonical.standardUnit;
            }
          }

          normalizedResults.push({
            ...r,
            sessionId: session.id,
            status: calculateStatus(r.value, r.referenceMin, r.referenceMax),
            rawValue: r.value,
            rawUnit: r.unit,
            normalizedValue,
            normalizedUnit,
            canonicalBiomarkerId,
          });
        }
        createdResults = await storage.createResults(normalizedResults);
      }

      await computeDerivedMetrics(session.id);
      await calculateTrends(session.id, req.userId);
      await computeBaselines(req.userId, session.id);
      await detectOutliers(session.id, req.userId);
      await computeBaselines(req.userId);
      await detectChangeEvents(session.id, req.userId);
      await computeSystemScores(req.userId);
      await computeRiskScores(req.userId);

      if (tags && Array.isArray(tags) && tags.length > 0) {
        await db.insert(sessionTags).values(
          (tags as string[])
            .filter(Boolean)
            .map((tag: string) => ({ sessionId: session.id, tag: tag.trim().toLowerCase() })),
        );
      }
      generateHealthStory(session.id).catch((e) =>
        console.error("Health story generation failed:", e),
      );
      generateTimelineNarrative(session.id).catch((e) =>
        console.error("Timeline narrative generation failed:", e),
      );

      const allResults = await storage.getResultsBySession(session.id);
      res.status(201).json({ ...session, results: allResults });
    } catch (error) {
      console.error("Error creating session:", error);
      res.status(500).json({ error: "Failed to create session" });
    }
  });

  app.delete("/api/sessions/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(String(req.params.id), 10);
      const session = await storage.getSession(id, req.userId);
      if (!session) return res.status(404).json({ error: "Session not found" });
      await storage.deleteSession(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting session:", error);
      res.status(500).json({ error: "Failed to delete session" });
    }
  });

  app.get("/api/results", async (req: Request, res: Response) => {
    try {
      const results = await storage.getAllResults(req.userId);
      res.json(results);
    } catch (error) {
      console.error("Error fetching results:", error);
      res.status(500).json({ error: "Failed to fetch results" });
    }
  });

  app.get("/api/results/biomarker/:name", async (req: Request, res: Response) => {
    try {
      const results = await storage.getResultsByBiomarker(req.params.name, req.userId);
      res.json(results);
    } catch (error) {
      console.error("Error fetching biomarker results:", error);
      res.status(500).json({ error: "Failed to fetch biomarker results" });
    }
  });

  app.get("/api/trends", async (req: Request, res: Response) => {
    try {
      const trends = await db
        .select()
        .from(trendSnapshots)
        .where(eq(trendSnapshots.userId, req.userId));
      res.json(trends);
    } catch (error) {
      console.error("Error fetching trends:", error);
      res.status(500).json({ error: "Failed to fetch trends" });
    }
  });

  app.get("/api/trends/:biomarkerName", async (req: Request, res: Response) => {
    try {
      const [trend] = await db
        .select()
        .from(trendSnapshots)
        .where(
          and(
            eq(trendSnapshots.userId, req.userId),
            eq(trendSnapshots.biomarkerName, req.params.biomarkerName),
          ),
        );
      if (!trend) return res.status(404).json({ error: "No trend data" });
      res.json(trend);
    } catch (error) {
      console.error("Error fetching trend:", error);
      res.status(500).json({ error: "Failed to fetch trend" });
    }
  });

  app.post("/api/parse-lab-report", async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body;
      if (!imageBase64) {
        return res.status(400).json({ error: "Image data is required" });
      }

      const prompt = `You are an expert medical lab report parser. Carefully analyze this lab report and extract EVERY DISTINCT biomarker test result.

CRITICAL RULES:
1. Each row/line in the lab report is typically a DIFFERENT biomarker test. Read each test name carefully - they are NOT all the same test.
2. Common biomarkers include (but are not limited to): Glucose, BUN, Creatinine, Sodium, Potassium, Chloride, CO2, Calcium, Total Protein, Albumin, Bilirubin, Alkaline Phosphatase, AST, ALT, GGT, Total Cholesterol, HDL, LDL, Triglycerides, Hemoglobin, Hematocrit, WBC, RBC, Platelets, TSH, Free T4, Free T3, Vitamin D, Vitamin B12, Iron, Ferritin, CRP, ESR, Hemoglobin A1c, Fasting Glucose, Uric Acid, Magnesium, Phosphorus, etc.
3. Each biomarker MUST have a UNIQUE name. Never return multiple results with the same biomarkerName.
4. Read the actual test name printed on the report for each row. Do NOT guess or repeat names.

For each biomarker found, provide:
- "biomarkerName": the standard/full name of the biomarker exactly as labeled (e.g., "Total Cholesterol", "Glucose, Fasting", "Hemoglobin A1c")
- "biomarkerCategory": one of: "Lipid Panel", "Metabolic Panel", "Complete Blood Count", "Liver Panel", "Kidney Panel", "Thyroid Panel", "Hormone Panel", "Vitamin & Mineral", "Inflammation", "Cardiac", "Iron Studies", "Diabetes", "Other"
- "value": the numeric value as a number
- "unit": the unit of measurement (e.g., "mg/dL", "mmol/L", "%")
- "referenceMin": the lower bound of the reference range (number or null)
- "referenceMax": the upper bound of the reference range (number or null)

Also extract:
- "labName": the name of the laboratory if visible
- "testDate": the date of the test in ISO format if visible

Return ONLY valid JSON in this exact format:
{
  "labName": "string or null",
  "testDate": "ISO date string or null",
  "results": [array of biomarker objects with UNIQUE names]
}`;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              { inlineData: { data: imageBase64, mimeType: mimeType || "image/jpeg" } },
            ],
          },
        ],
      });

      const text = response.text || "";
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return res.status(422).json({ error: "Could not parse lab report. Please try again." });
      }
      let parsed: any;
      try {
        parsed = JSON.parse(jsonMatch[0]);
      } catch {
        return res.status(422).json({ error: "AI model returned invalid format — please retry" });
      }
      if (parsed.results && Array.isArray(parsed.results)) {
        const seen = new Set<string>();
        parsed.results = parsed.results.filter((r: any) => {
          const name = r.biomarkerName;
          if (seen.has(name)) return false;
          seen.add(name);
          return true;
        });
      }
      res.json(parsed);
    } catch (error) {
      console.error("Error parsing lab report:", error);
      res.status(500).json({ error: "Failed to parse lab report" });
    }
  });

  app.post("/api/action-plan", async (req: Request, res: Response) => {
    try {
      const { results } = req.body;
      const outOfRange = results.filter(
        (r: any) => r.status === "high" || r.status === "low" || r.status === "critical",
      );

      const prompt = `You are a health education assistant providing observational lifestyle guidance based on blood test patterns. Based on these results, create a personalized daily action plan.

Blood work results that need attention:
${JSON.stringify(outOfRange, null, 2)}

All results:
${JSON.stringify(results.slice(0, 30), null, 2)}

Create 5-8 practical daily lifestyle recommendations. Each recommendation should include:
- A brief title (3-5 words)
- A specific observational description (1-2 sentences) using language like "may support", "is often associated with", "could help"
- The category: "nutrition", "exercise", "sleep", "lifestyle", "stress"
- Priority: "high", "medium", "low"
- Which biomarker(s) it addresses
- A confidence level for this specific recommendation
- A one-sentence confidence reason

STRICT RULES — you MUST follow these without exception:
1. Never recommend supplements, vitamins, or specific nutritional products
2. Never provide dosage, dose, or treatment recommendations of any kind
3. Never use the words "diagnose", "diagnosis", "treat", "treatment", "medication", "prescription", "supplement"
4. Never say "you should take", "recommended dose", "take X mg", or similar directive language
5. Use phrases like "may support", "is often associated with", "could help", "may be linked to"
6. Keep language observational and educational — describe lifestyle habits, not treatments
7. Do not reference specific medical conditions as diagnoses — only as educational patterns

Return ONLY valid JSON array:
[
  {
    "title": "string",
    "description": "string",
    "category": "string",
    "priority": "string",
    "biomarkers": ["string"],
    "confidence": "high" | "medium" | "low",
    "confidenceReason": "One sentence explaining confidence — e.g. how strongly this lifestyle factor is linked to the biomarker."
  }
]

Confidence guidelines:
- "high": strong, well-established link between lifestyle factor and biomarker
- "medium": moderate evidence or indirect relationship
- "low": limited evidence or highly individual variation`;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
      });
      const text = response.text || "";
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        return res.status(422).json({ error: "Could not generate action plan" });
      }
      let plan: any;
      try {
        plan = JSON.parse(jsonMatch[0]);
      } catch {
        return res.status(422).json({ error: "AI model returned invalid format — please retry" });
      }
      res.json(plan);
    } catch (error) {
      console.error("Error generating action plan:", error);
      res.status(500).json({ error: "Failed to generate action plan" });
    }
  });

  app.post("/api/biomarker-info", async (req: Request, res: Response) => {
    try {
      const { biomarkerName } = req.body;
      const prompt = `Provide educational information about the blood biomarker "${biomarkerName}".

Return ONLY valid JSON:
{
  "name": "${biomarkerName}",
  "fullName": "full medical name",
  "description": "2-3 sentence description of what this biomarker measures",
  "importance": "2-3 sentences about why this biomarker matters for health",
  "highMeaning": "What high values typically indicate (2 sentences)",
  "lowMeaning": "What low values typically indicate (2 sentences)",
  "longTermImpact": "Long-term health implications of abnormal levels (2-3 sentences)",
  "tips": ["3-4 practical tips to maintain healthy levels"]
}`;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
      });
      const text = response.text || "";
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return res.status(422).json({ error: "Could not get biomarker info" });
      let info: any;
      try {
        info = JSON.parse(jsonMatch[0]);
      } catch {
        return res.status(422).json({ error: "AI model returned invalid format — please retry" });
      }
      res.json(info);
    } catch (error) {
      console.error("Error getting biomarker info:", error);
      res.status(500).json({ error: "Failed to get biomarker info" });
    }
  });

  app.post("/api/phenotypic-age", async (req: Request, res: Response) => {
    try {
      const { chronologicalAge, biomarkers } = req.body;
      const { albumin, creatinine, glucose, crp, lymphocytePercent, mcv, rdw, alkalinePhosphatase, wbc } = biomarkers;

      if (
        albumin == null || creatinine == null || glucose == null || crp == null ||
        lymphocytePercent == null || mcv == null || rdw == null ||
        alkalinePhosphatase == null || wbc == null || chronologicalAge == null
      ) {
        return res.status(400).json({
          error: "Missing required biomarkers for phenotypic age calculation",
          required: ["albumin","creatinine","glucose","crp","lymphocytePercent","mcv","rdw","alkalinePhosphatase","wbc"],
        });
      }

      const xb =
        -19.9067 +
        -0.0336 * albumin +
        0.0095 * creatinine +
        0.1953 * glucose * 0.0555 +
        0.0954 * Math.log(crp) +
        -0.012 * lymphocytePercent +
        0.0268 * mcv +
        0.3306 * rdw +
        0.00188 * alkalinePhosphatase +
        0.0554 * wbc +
        0.0804 * chronologicalAge;

      const mortalityRisk = 1 - Math.exp((-1.51714 * Math.exp(xb)) / 0.0076927);
      const phenoAge = 141.50225 + Math.log(-0.00553 * Math.log(1 - mortalityRisk)) / 0.090165;
      const ageDifference = phenoAge - chronologicalAge;

      res.json({
        phenotypicAge: Math.round(phenoAge * 10) / 10,
        chronologicalAge,
        ageDifference: Math.round(ageDifference * 10) / 10,
        interpretation:
          ageDifference <= -5 ? "excellent" :
          ageDifference <= 0 ? "good" :
          ageDifference <= 5 ? "fair" : "poor",
      });
    } catch (error) {
      console.error("Error calculating phenotypic age:", error);
      res.status(500).json({ error: "Failed to calculate phenotypic age" });
    }
  });

  app.get("/api/health-intelligence", async (req: Request, res: Response) => {
    try {
      const healthIntelligence = await getHealthIntelligence(req.userId);
      res.json(healthIntelligence);
    } catch (error) {
      console.error("Error fetching health intelligence:", error);
      res.status(500).json({ error: "Failed to fetch health intelligence" });
    }
  });

  app.get("/api/health-conditions", async (req: Request, res: Response) => {
    try {
      const [catalog, selected] = await Promise.all([
        getConditionCatalog(),
        getUserHealthConditions(req.userId),
      ]);
      res.json({ catalog, selected });
    } catch (error) {
      console.error("Error fetching health conditions:", error);
      res.status(500).json({ error: "Failed to fetch health conditions" });
    }
  });

  app.put("/api/health-conditions", async (req: Request, res: Response) => {
    try {
      const selections = Array.isArray(req.body?.selections) ? req.body.selections : null;
      if (!selections) {
        return res.status(400).json({ error: "Selections array is required" });
      }

      const normalizedSelections: UserConditionSelection[] = selections.map((selection: any) => ({
        conditionSlug: String(selection.conditionSlug ?? "").trim(),
        status: selection.status === "past" || selection.status === "watching" ? selection.status : "active",
        notes: typeof selection.notes === "string" && selection.notes.trim().length > 0 ? selection.notes.trim() : null,
      })).filter((selection: UserConditionSelection) => selection.conditionSlug.length > 0);

      const selected = await replaceUserHealthConditions(req.userId, normalizedSelections);
      const catalog = await getConditionCatalog();
      res.json({ catalog, selected });
    } catch (error) {
      console.error("Error updating health conditions:", error);
      const message = error instanceof Error && error.message.startsWith("Unknown condition")
        ? error.message
        : "Failed to update health conditions";
      res.status(message.startsWith("Unknown condition") ? 400 : 500).json({ error: message });
    }
  });

  app.get("/api/insights", async (req: Request, res: Response) => {
    try {
      const ranked = await db
        .select()
        .from(insightScores)
        .where(eq(insightScores.userId, req.userId))
        .orderBy(insightScores.rank);
      const scores = await db
        .select()
        .from(systemScores)
        .where(eq(systemScores.userId, req.userId));

      const latestSessionRows = await db
        .select({ id: bloodTestSessions.id })
        .from(bloodTestSessions)
        .where(eq(bloodTestSessions.userId, req.userId))
        .orderBy(desc(bloodTestSessions.testDate))
        .limit(1);
      const latestSessionId = latestSessionRows[0]?.id;

      const enriched = await Promise.all(
        ranked.map(async (insight) => {
          const resultRows = latestSessionId
            ? await db
                .select()
                .from(bloodTestResults)
                .where(
                  sql`session_id = ${latestSessionId} AND biomarker_name = ${insight.biomarkerName}`,
                )
                .limit(1)
            : [];
          const result = resultRows[0];
          const cs = insight.confidenceScore ?? 0;
          return {
            ...insight,
            confidenceLevel: cs >= 0.7 ? "high" : cs >= 0.4 ? "medium" : "low",
            value: result?.value ?? null,
            unit: result?.unit ?? null,
            status: result?.status ?? null,
            biomarkerCategory: result?.biomarkerCategory ?? null,
            systemCategory: result ? getSystemCategory(result.biomarkerCategory) : null,
            referenceMin: result?.referenceMin ?? null,
            referenceMax: result?.referenceMax ?? null,
          };
        }),
      );

      res.json({ insights: enriched, systemScores: scores });
    } catch (error) {
      console.error("Error fetching insights:", error);
      res.status(500).json({ error: "Failed to fetch insights" });
    }
  });

  app.get("/api/change-events", async (req: Request, res: Response) => {
    try {
      const events = await db
        .select()
        .from(changeEvents)
        .where(
          sql`session_id IN (SELECT id FROM blood_test_sessions WHERE user_id = ${req.userId})`,
        )
        .orderBy(sql`created_at DESC`)
        .limit(10);
      res.json(events);
    } catch (error) {
      console.error("Error fetching change events:", error);
      res.status(500).json({ error: "Failed to fetch change events" });
    }
  });

  app.get("/api/health-story", async (req: Request, res: Response) => {
    try {
      const story = await getLatestHealthStory(req.userId);
      if (!story) {
        return res.status(404).json({ error: "No health story available yet" });
      }
      res.json(story);
    } catch (error) {
      console.error("Error fetching health story:", error);
      res.status(500).json({ error: "Failed to fetch health story" });
    }
  });

  app.get("/api/timeline-narrative", async (req: Request, res: Response) => {
    try {
      const entries = await getAllTimelineNarratives(req.userId);
      res.json(entries);
    } catch (error) {
      console.error("Error fetching timeline narratives:", error);
      res.status(500).json({ error: "Failed to fetch timeline narratives" });
    }
  });

  app.patch("/api/results/:id/confirm-outlier", async (req: Request, res: Response) => {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ error: "Invalid result id" });
      const result = await db
        .update(bloodTestResults)
        .set({ outlierConfirmed: true, outlierFlag: false })
        .where(
          and(
            eq(bloodTestResults.id, id),
            sql`session_id IN (SELECT id FROM blood_test_sessions WHERE user_id = ${req.userId})`,
          ),
        )
        .returning({ id: bloodTestResults.id });
      if (result.length === 0) return res.status(404).json({ error: "Result not found" });
      res.json({ success: true });
    } catch (error) {
      console.error("Error confirming outlier:", error);
      res.status(500).json({ error: "Failed to confirm outlier" });
    }
  });

  app.patch("/api/results/:id/dismiss-outlier", async (req: Request, res: Response) => {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ error: "Invalid result id" });
      const result = await db
        .update(bloodTestResults)
        .set({ outlierFlag: false })
        .where(
          and(
            eq(bloodTestResults.id, id),
            sql`session_id IN (SELECT id FROM blood_test_sessions WHERE user_id = ${req.userId})`,
          ),
        )
        .returning({ id: bloodTestResults.id });
      if (result.length === 0) return res.status(404).json({ error: "Result not found" });
      res.json({ success: true });
    } catch (error) {
      console.error("Error dismissing outlier:", error);
      res.status(500).json({ error: "Failed to dismiss outlier" });
    }
  });

  app.get("/api/biomarker-explanation/:name", async (req: Request, res: Response) => {
    try {
      const name = decodeURIComponent(req.params.name);
      const explanation = await getOrCreateExplanation(name, req.userId);
      if (!explanation) {
        return res.status(404).json({ error: "No results found for this biomarker in the latest session" });
      }
      const conditionContext = await getConditionContextForBiomarker(req.userId, name);
      res.json({ ...explanation, conditionContext });
    } catch (error: any) {
      if (error?.message === "MODEL_FORMAT_ERROR") {
        return res.status(422).json({ error: "AI model returned invalid format — please retry" });
      }
      console.error("Error fetching explanation:", error);
      res.status(500).json({ error: "Failed to fetch explanation" });
    }
  });

  app.get("/api/sessions/:id/tags", async (req: Request, res: Response) => {
    try {
      const id = parseInt(String(req.params.id), 10);
      const session = await storage.getSession(id, req.userId);
      if (!session) return res.status(404).json({ error: "Session not found" });
      const tags = await db.select().from(sessionTags).where(eq(sessionTags.sessionId, id));
      res.json(tags);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch tags" });
    }
  });

  app.post("/api/sessions/:id/tags", async (req: Request, res: Response) => {
    try {
      const id = parseInt(String(req.params.id), 10);
      const session = await storage.getSession(id, req.userId);
      if (!session) return res.status(404).json({ error: "Session not found" });
      const { tag } = req.body;
      if (!tag || typeof tag !== "string") return res.status(400).json({ error: "tag is required" });
      const [created] = await db
        .insert(sessionTags)
        .values({ sessionId: id, tag: tag.trim().toLowerCase() })
        .returning();
      res.status(201).json(created);
    } catch (error) {
      res.status(500).json({ error: "Failed to add tag" });
    }
  });

  app.delete("/api/sessions/:id/tags/:tagId", async (req: Request, res: Response) => {
    try {
      const sessionId = parseInt(req.params.id);
      const tagId = parseInt(req.params.tagId);
      const session = await storage.getSession(sessionId, req.userId);
      if (!session) return res.status(404).json({ error: "Session not found" });
      await db.delete(sessionTags).where(and(eq(sessionTags.id, tagId), eq(sessionTags.sessionId, sessionId)));
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ error: "Failed to delete tag" });
    }
  });

  const parseOptionalNumber = (value: unknown): number | null => {
    if (value === undefined || value === null || value === "") return null;
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const parseOptionalDate = (value: unknown): Date | null => {
    if (!value) return null;
    const parsed = new Date(String(value));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const normalizeGoalStatus = (value: unknown): "active" | "completed" | "paused" =>
    value === "completed" || value === "paused" ? value : "active";

  const getBiomarkerGoalHistory = async (userId: string, biomarkerName: string) =>
    db
      .select({
        value: bloodTestResults.value,
        unit: bloodTestResults.unit,
        testDate: bloodTestSessions.testDate,
      })
      .from(bloodTestResults)
      .innerJoin(bloodTestSessions, eq(bloodTestResults.sessionId, bloodTestSessions.id))
      .where(and(eq(bloodTestSessions.userId, userId), eq(bloodTestResults.biomarkerName, biomarkerName)))
      .orderBy(desc(bloodTestSessions.testDate));

  const calculateGoalProgress = (goal: any, latest: any | null, baseline: any | null) => {
    const currentValue = latest?.value ?? null;
    const currentUnit = latest?.unit ?? goal.unit ?? "";
    const currentDate = latest?.testDate ?? null;
    const startValue = goal.startValue ?? baseline?.value ?? null;
    const startDate = goal.startDate ?? baseline?.testDate ?? null;
    const targetValue = Number(goal.targetValue);

    if (currentValue == null || !Number.isFinite(targetValue)) {
      return {
        ...goal,
        currentValue: null,
        currentUnit,
        currentDate,
        startValue,
        startDate,
        progressPercent: null,
        remainingDelta: null,
        isComplete: false,
        daysRemaining: goal.deadline ? Math.ceil((new Date(goal.deadline).getTime() - Date.now()) / 86_400_000) : null,
      };
    }

    const isComplete = goal.direction === "increase" ? currentValue >= targetValue : currentValue <= targetValue;
    let progressPercent = 0;

    if (startValue != null && Number.isFinite(Number(startValue))) {
      const start = Number(startValue);
      const denominator = goal.direction === "increase" ? targetValue - start : start - targetValue;
      if (denominator > 0) {
        const numerator = goal.direction === "increase" ? currentValue - start : start - currentValue;
        progressPercent = Math.round(Math.max(0, Math.min(100, (numerator / denominator) * 100)));
      } else {
        progressPercent = isComplete ? 100 : 0;
      }
    } else {
      progressPercent = goal.direction === "increase"
        ? (targetValue > 0 ? Math.round(Math.max(0, Math.min(100, (currentValue / targetValue) * 100))) : isComplete ? 100 : 0)
        : (currentValue > 0 ? Math.round(Math.max(0, Math.min(100, (targetValue / currentValue) * 100))) : isComplete ? 100 : 0);
    }

    return {
      ...goal,
      currentValue,
      currentUnit,
      currentDate,
      startValue,
      startDate,
      progressPercent: isComplete ? 100 : progressPercent,
      remainingDelta: isComplete ? 0 : Math.abs(currentValue - targetValue),
      isComplete,
      daysRemaining: goal.deadline ? Math.ceil((new Date(goal.deadline).getTime() - Date.now()) / 86_400_000) : null,
    };
  };

  const enrichGoals = async (goalRows: any[], userId: string) => {
    const uniqueNames = Array.from(new Set(goalRows.map((g) => g.biomarkerName)));
    const historyByName = new Map<string, any[]>();
    await Promise.all(uniqueNames.map(async (name) => {
      historyByName.set(name, await getBiomarkerGoalHistory(userId, name));
    }));

    return goalRows.map((goal) => {
      const history = historyByName.get(goal.biomarkerName) ?? [];
      const latest = history[0] ?? null;
      const baseline = history[history.length - 1] ?? null;
      return calculateGoalProgress(goal, latest, baseline);
    });
  };

  app.get("/api/goals", async (req: Request, res: Response) => {
    try {
      const all = await db
        .select()
        .from(goals)
        .where(eq(goals.userId, req.userId))
        .orderBy(desc(goals.createdAt));
      res.json(await enrichGoals(all, req.userId));
    } catch (error) {
      console.error("Error fetching goals:", error);
      res.status(500).json({ error: "Failed to fetch goals" });
    }
  });

  app.post("/api/goals", async (req: Request, res: Response) => {
    try {
      const { biomarkerName, targetValue, direction, deadline, unit, notes, status } = req.body;
      const cleanedName = typeof biomarkerName === "string" ? biomarkerName.trim() : "";
      const parsedTarget = parseOptionalNumber(targetValue);
      if (!cleanedName || parsedTarget == null || !direction) {
        return res.status(400).json({ error: "biomarkerName, targetValue, and direction are required" });
      }
      if (direction !== "increase" && direction !== "decrease") {
        return res.status(400).json({ error: "direction must be 'increase' or 'decrease'" });
      }

      const history = await getBiomarkerGoalHistory(req.userId, cleanedName);
      const latest = history[0] ?? null;
      const providedStartValue = parseOptionalNumber(req.body.startValue);
      const providedStartDate = parseOptionalDate(req.body.startDate);
      const parsedDeadline = parseOptionalDate(deadline);

      const [created] = await db
        .insert(goals)
        .values({
          userId: req.userId,
          biomarkerName: cleanedName,
          targetValue: parsedTarget,
          direction: direction as "increase" | "decrease",
          startValue: providedStartValue ?? latest?.value ?? null,
          startDate: providedStartDate ?? latest?.testDate ?? null,
          deadline: parsedDeadline,
          unit: typeof unit === "string" && unit.trim() ? unit.trim() : latest?.unit ?? null,
          notes: typeof notes === "string" && notes.trim() ? notes.trim() : null,
          status: normalizeGoalStatus(status),
          updatedAt: new Date(),
        })
        .returning();
      const [enriched] = await enrichGoals([created], req.userId);
      res.status(201).json(enriched);
    } catch (error) {
      console.error("Error creating goal:", error);
      res.status(500).json({ error: "Failed to create goal" });
    }
  });

  app.patch("/api/goals/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid goal id" });

      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body.biomarkerName === "string") updates.biomarkerName = req.body.biomarkerName.trim();
      if (req.body.targetValue !== undefined) {
        const parsedTarget = parseOptionalNumber(req.body.targetValue);
        if (parsedTarget == null) return res.status(400).json({ error: "targetValue must be a number" });
        updates.targetValue = parsedTarget;
      }
      if (req.body.direction !== undefined) {
        if (req.body.direction !== "increase" && req.body.direction !== "decrease") {
          return res.status(400).json({ error: "direction must be 'increase' or 'decrease'" });
        }
        updates.direction = req.body.direction;
      }
      if (req.body.startValue !== undefined) updates.startValue = parseOptionalNumber(req.body.startValue);
      if (req.body.startDate !== undefined) updates.startDate = parseOptionalDate(req.body.startDate);
      if (req.body.deadline !== undefined) updates.deadline = parseOptionalDate(req.body.deadline);
      if (req.body.unit !== undefined) updates.unit = typeof req.body.unit === "string" && req.body.unit.trim() ? req.body.unit.trim() : null;
      if (req.body.notes !== undefined) updates.notes = typeof req.body.notes === "string" && req.body.notes.trim() ? req.body.notes.trim() : null;
      if (req.body.status !== undefined) updates.status = normalizeGoalStatus(req.body.status);

      const [updated] = await db
        .update(goals)
        .set(updates as any)
        .where(and(eq(goals.id, id), eq(goals.userId, req.userId)))
        .returning();
      if (!updated) return res.status(404).json({ error: "Goal not found" });
      const [enriched] = await enrichGoals([updated], req.userId);
      res.json(enriched);
    } catch (error) {
      console.error("Error updating goal:", error);
      res.status(500).json({ error: "Failed to update goal" });
    }
  });

  app.delete("/api/goals/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(String(req.params.id), 10);
      await db.delete(goals).where(and(eq(goals.id, id), eq(goals.userId, req.userId)));
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ error: "Failed to delete goal" });
    }
  });

  // ──────────────────────────────────────────
  // HEALTH SNAPSHOT PDF REPORT
  // ──────────────────────────────────────────
  app.post("/api/export/health-snapshot", async (req: Request, res: Response) => {
    try {
      const userId = req.userId;

      // Fetch user for cover
      const [userRow] = await db.select().from(users).where(eq(users.id, userId));
      const userDisplay = userRow?.email ?? null;

      // Fetch all sessions
      const allSessions = await db
        .select()
        .from(bloodTestSessions)
        .where(eq(bloodTestSessions.userId, userId))
        .orderBy(desc(bloodTestSessions.testDate));

      if (allSessions.length === 0) {
        return res.status(400).json({ error: "No test sessions found. Add at least one blood test session to generate a report." });
      }

      const latestSession = allSessions[0];

      // Fetch all results ordered by date (latest first)
      const allResultRows = await db
        .select({
          biomarkerName: bloodTestResults.biomarkerName,
          biomarkerCategory: bloodTestResults.biomarkerCategory,
          value: bloodTestResults.value,
          unit: bloodTestResults.unit,
          referenceMin: bloodTestResults.referenceMin,
          referenceMax: bloodTestResults.referenceMax,
          status: bloodTestResults.status,
          isDerived: bloodTestResults.isDerived,
          testDate: bloodTestSessions.testDate,
          sessionId: bloodTestResults.sessionId,
        })
        .from(bloodTestResults)
        .innerJoin(bloodTestSessions, eq(bloodTestResults.sessionId, bloodTestSessions.id))
        .where(eq(bloodTestSessions.userId, userId))
        .orderBy(desc(bloodTestSessions.testDate));

      // Latest non-derived result per biomarker
      const latestByBiomarker = new Map<string, typeof allResultRows[0]>();
      for (const r of allResultRows) {
        if (r.isDerived) continue;
        if (!latestByBiomarker.has(r.biomarkerName)) latestByBiomarker.set(r.biomarkerName, r);
      }
      const latestResults = Array.from(latestByBiomarker.values()).sort((a, b) =>
        (a.biomarkerCategory ?? "").localeCompare(b.biomarkerCategory ?? ""),
      );

      // Previous session results (for "most improved")
      const previousSession = allSessions[1] ?? null;
      const prevByBiomarker = new Map<string, typeof allResultRows[0]>();
      if (previousSession) {
        for (const r of allResultRows) {
          if (r.isDerived) continue;
          if (r.sessionId === previousSession.id && !prevByBiomarker.has(r.biomarkerName)) {
            prevByBiomarker.set(r.biomarkerName, r);
          }
        }
      }

      // System scores, insight scores, trends, goals, and Health Intelligence
      const [scores, topInsights, trendRows, goalRows, healthIntelligence] = await Promise.all([
        db.select().from(systemScores).where(eq(systemScores.userId, userId)),
        db.select().from(insightScores).where(eq(insightScores.userId, userId)).orderBy(insightScores.rank).limit(3),
        db.select().from(trendSnapshots).where(eq(trendSnapshots.userId, userId)),
        db.select().from(goals).where(eq(goals.userId, userId)),
        getHealthIntelligence(userId),
      ]);
      const trendMap = new Map<string, typeof trendRows[0]>();
      for (const t of trendRows) trendMap.set(t.biomarkerName, t);
      const enrichedGoalRows = await enrichGoals(goalRows, userId);

      // ── Phenotypic Age ──────────────────────────
      const bm = (name: string) => latestByBiomarker.get(name)?.value ?? null;
      const albumin = bm("Albumin");
      const creatinine = bm("Creatinine") ?? bm("Creatinine, Serum");
      const glucose = bm("Glucose") ?? bm("Glucose, Fasting");
      const crp = bm("C-Reactive Protein") ?? bm("CRP") ?? bm("hs-CRP");
      const lymph = bm("Lymphocytes %") ?? bm("Lymphocyte %");
      const mcv = bm("MCV");
      const rdw = bm("RDW");
      const alp = bm("Alkaline Phosphatase");
      const wbc = bm("WBC") ?? bm("White Blood Cells");
      let phenoAge: number | null = null;
      if (albumin && creatinine && glucose && crp && lymph && mcv && rdw && alp && wbc) {
        try {
          const xb =
            -19.9067 + -0.0336 * albumin + 0.0095 * creatinine +
            0.1953 * glucose * 0.0555 + 0.0954 * Math.log(crp) +
            -0.012 * lymph + 0.0268 * mcv + 0.3306 * rdw +
            0.00188 * alp + 0.0554 * wbc;
          const mortalityRisk = 1 - Math.exp((-1.51714 * Math.exp(xb)) / 0.0076927);
          phenoAge = Math.round((141.50225 + Math.log(-0.00553 * Math.log(1 - mortalityRisk)) / 0.090165) * 10) / 10;
        } catch {}
      }

      // ── Most improved since last session ───────
      let mostImproved: { name: string; prev: number; curr: number; unit: string } | null = null;
      if (previousSession) {
        let bestDelta = 0;
        for (const [name, curr] of latestByBiomarker.entries()) {
          const prev = prevByBiomarker.get(name);
          if (!prev || !curr.referenceMin || !curr.referenceMax) continue;
          const mid = (curr.referenceMin + curr.referenceMax) / 2;
          const delta = Math.abs(prev.value - mid) - Math.abs(curr.value - mid);
          if (delta > bestDelta) {
            bestDelta = delta;
            mostImproved = { name, prev: prev.value, curr: curr.value, unit: curr.unit ?? "" };
          }
        }
      }

      // ── pdfkit helpers ──────────────────────────
      const C_GREEN = "#2E7D32";
      const C_RED = "#C62828";
      const C_ORANGE = "#E65100";
      const C_PRIMARY = "#1B5E3F";
      const C_GREY = "#6B7280";
      const C_LIGHT = "#E8F5E9";
      const C_BLACK = "#1A1A1A";

      const statusHex = (s: string): string =>
        s === "normal" ? C_GREEN : s === "critical" ? C_RED : C_ORANGE;
      const statusLabel = (s: string) =>
        s === "normal" ? "Optimal" : s === "critical" ? "Critical" : s === "high" ? "High" : s === "low" ? "Low" : s;
      const trendArrow = (name: string) => {
        const t = trendMap.get(name);
        if (!t) return "-";
        return t.trendClassification === "improving" ? "up" : t.trendClassification === "worsening" ? "down" : "stable";
      };
      const trendArrowLabel = (dir: string) => dir === "up" ? "\u2191" : dir === "down" ? "\u2193" : "\u2192";
      const trendArrowColor = (dir: string): string => dir === "up" ? C_GREEN : dir === "down" ? C_RED : C_GREY;
      const fmtVal = (v: number) => (v % 1 === 0 ? String(v) : v.toFixed(2));
      const fmtDate = (d: Date | string) =>
        new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

      const reportDate = new Date().toISOString().split("T")[0];
      const MARGIN = 50;
      const PAGE_W = 595.28;
      const CONTENT_W = PAGE_W - MARGIN * 2;

      // ── Build PDF with pdfkit ───────────────────
      const doc = new PDFDocument({ margin: MARGIN, size: "A4", autoFirstPage: true });
      const chunks: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => chunks.push(chunk));

      await new Promise<void>((resolve, reject) => {
        doc.on("end", resolve);
        doc.on("error", reject);

        // ── HELPERS ───────────────────────────────
        const ensureSpace = (needed: number) => {
          if (doc.y + needed > doc.page.height - MARGIN - 20) doc.addPage();
        };

        const sectionTitle = (title: string) => {
          ensureSpace(36);
          doc.moveDown(0.4);
          doc.save()
            .rect(MARGIN, doc.y, CONTENT_W, 1)
            .fillColor(C_LIGHT)
            .fill()
            .restore();
          doc.font("Helvetica-Bold").fontSize(9).fillColor(C_PRIMARY)
            .text(title.toUpperCase(), MARGIN, doc.y + 4, { width: CONTENT_W });
          doc.moveDown(0.5);
        };

        const colorDot = (x: number, y: number, status: string) => {
          doc.save().circle(x + 4, y + 5, 4).fillColor(statusHex(status)).fill().restore();
        };

        // ── COVER ─────────────────────────────────
        // Green header bar
        doc.save().rect(MARGIN, MARGIN - 10, CONTENT_W, 4).fillColor(C_PRIMARY).fill().restore();
        doc.moveDown(0.2);

        doc.font("Helvetica-Bold").fontSize(22).fillColor(C_PRIMARY).text("VitalTrack", MARGIN);
        doc.font("Helvetica").fontSize(13).fillColor(C_GREY).text("Health Snapshot Report", MARGIN);
        doc.moveDown(0.3);

        // User name if available
        if (userDisplay) {
          doc.font("Helvetica-Bold").fontSize(11).fillColor(C_BLACK).text(userDisplay, MARGIN);
        }

        // Report meta
        doc.font("Helvetica").fontSize(10).fillColor(C_GREY);
        doc.text(`Generated: ${fmtDate(new Date())}`, MARGIN);
        doc.text(`Sessions tracked: ${allSessions.length}  |  Biomarkers: ${latestResults.length}  |  Latest: ${fmtDate(latestSession.testDate)}${latestSession.labName ? ` (${latestSession.labName})` : ""}`, MARGIN, doc.y, { width: CONTENT_W });
        doc.moveDown(0.6);

        // Divider
        doc.save().rect(MARGIN, doc.y, CONTENT_W, 1).fillColor("#E5E7EB").fill().restore();
        doc.moveDown(0.8);

        // ── HEALTH INTELLIGENCE ─────────────────────
        if (healthIntelligence.vitalScore.score !== null) {
          sectionTitle("Health Intelligence Summary");
          ensureSpace(118);
          const healthY = doc.y;
          const vitalScore = healthIntelligence.vitalScore;
          const momentum = healthIntelligence.momentum;
          const scoreColor = vitalScore.score >= 80 ? C_GREEN : vitalScore.score >= 70 ? C_ORANGE : C_RED;
          doc.save().roundedRect(MARGIN, healthY, CONTENT_W, 96, 8).fillColor("#F9FAFB").fill()
            .roundedRect(MARGIN, healthY, CONTENT_W, 96, 8).strokeColor("#E5E7EB").stroke().restore();

          doc.font("Helvetica-Bold").fontSize(8).fillColor(C_PRIMARY)
            .text("VITALSCORE", MARGIN + 14, healthY + 12, { characterSpacing: 0.5 });
          doc.font("Helvetica-Bold").fontSize(34).fillColor(scoreColor)
            .text(`${Math.round(vitalScore.score)}`, MARGIN + 14, healthY + 24, { width: 70 });
          doc.font("Helvetica-Bold").fontSize(14).fillColor(scoreColor)
            .text(vitalScore.grade ?? "", MARGIN + 84, healthY + 31, { width: 35 });
          doc.font("Helvetica").fontSize(9).fillColor(C_GREY)
            .text(`${vitalScore.label} • ${vitalScore.confidence} confidence • ${vitalScore.biomarkerCount} biomarkers`, MARGIN + 14, healthY + 63, { width: 210 });

          doc.font("Helvetica-Bold").fontSize(9).fillColor(C_BLACK)
            .text("Momentum", MARGIN + 245, healthY + 14);
          doc.font("Helvetica").fontSize(9).fillColor(C_GREY)
            .text(momentum.label, MARGIN + 245, healthY + 28, { width: CONTENT_W - 265 });

          const topOpportunity = healthIntelligence.opportunities[0];
          if (topOpportunity) {
            doc.font("Helvetica-Bold").fontSize(9).fillColor(C_BLACK)
              .text("Top Opportunity", MARGIN + 245, healthY + 58);
          doc.font("Helvetica").fontSize(9).fillColor(C_GREY)
            .text(`${topOpportunity.biomarkerName}: approximately +${topOpportunity.estimatedVitalScoreGain.toFixed(1)} VitalScore points`, MARGIN + 245, healthY + 72, { width: CONTENT_W - 265 });
          }

          if (healthIntelligence.selectedConditions.length > 0) {
            ensureSpace(40);
            doc.moveDown(0.6);
            doc.font("Helvetica-Bold").fontSize(9).fillColor(C_BLACK)
              .text("Selected Health Conditions", MARGIN + 14, doc.y);
            doc.font("Helvetica").fontSize(9).fillColor(C_GREY)
              .text(healthIntelligence.selectedConditions.map(c => c.conditionName).join(", "), MARGIN + 14, doc.y + 12, { width: CONTENT_W - 28 });
            doc.moveDown(0.4);
          }

          doc.y = healthY + 104 + (healthIntelligence.selectedConditions.length > 0 ? 40 : 0);
          doc.moveDown(0.4);
        }

        // ── PHENOTYPIC AGE ────────────────────────
        if (phenoAge !== null) {
          ensureSpace(70);
          const boxY = doc.y;
          doc.save().roundedRect(MARGIN, boxY, CONTENT_W, 60, 8).fillColor(C_LIGHT).fill().restore();
          doc.font("Helvetica-Bold").fontSize(8).fillColor(C_PRIMARY)
            .text("PHENOTYPIC AGE", MARGIN + 14, boxY + 10, { characterSpacing: 0.5 });
          doc.font("Helvetica-Bold").fontSize(28).fillColor(C_PRIMARY)
            .text(`${phenoAge} years`, MARGIN + 14, boxY + 22);
          doc.font("Helvetica").fontSize(9).fillColor(C_GREY)
            .text("Based on Levine PhenoAge algorithm using your latest biomarker values", MARGIN + 14, boxY + 52, { width: CONTENT_W - 28 });
          doc.y = boxY + 66;
          doc.moveDown(0.6);
        }

        // ── SYSTEM HEALTH SCORES ──────────────────
        if (scores.length > 0) {
          sectionTitle("System Health Scores");
          const colW = CONTENT_W / scores.length;
          const scoreBoxY = doc.y;
          scores.forEach((sc, i) => {
            const pct = Math.min(100, Math.max(0, Math.round(sc.score)));
            const scoreColor = pct >= 70 ? C_GREEN : pct >= 50 ? C_ORANGE : C_RED;
            const bx = MARGIN + i * colW;
            doc.save().roundedRect(bx + 4, scoreBoxY, colW - 8, 52, 6).fillColor("#F9FAFB").fill()
              .roundedRect(bx + 4, scoreBoxY, colW - 8, 52, 6).strokeColor("#E5E7EB").stroke().restore();
            doc.font("Helvetica-Bold").fontSize(20).fillColor(scoreColor)
              .text(`${pct}`, bx + 4, scoreBoxY + 10, { width: colW - 8, align: "center" });
            doc.font("Helvetica").fontSize(8).fillColor(C_GREY)
              .text(sc.category, bx + 4, scoreBoxY + 36, { width: colW - 8, align: "center" });
          });
          doc.y = scoreBoxY + 60;
          doc.moveDown(0.4);
        }

        // ── TOP CONCERNS ──────────────────────────
        const concernItems = topInsights.map((ins) => latestByBiomarker.get(ins.biomarkerName)).filter(Boolean) as (typeof allResultRows[0])[];
        if (concernItems.length > 0) {
          sectionTitle("Top Concerns");
          // Header row
          const cols = [200, 80, 80, 80];
          const headers = ["Biomarker", "Value", "Trend", "Status"];
          let cx = MARGIN;
          const headerY = doc.y;
          doc.save().rect(MARGIN, headerY, CONTENT_W, 18).fillColor("#FFF5F5").fill().restore();
          headers.forEach((h, i) => {
            doc.font("Helvetica-Bold").fontSize(9).fillColor(C_RED)
              .text(h, cx + 6, headerY + 5, { width: cols[i] - 6 });
            cx += cols[i];
          });
          doc.y = headerY + 20;

          concernItems.forEach((r) => {
            ensureSpace(22);
            const rowY = doc.y;
            const dir = trendArrow(r.biomarkerName);
            cx = MARGIN;
            colorDot(cx, rowY, r.status);
            doc.font("Helvetica-Bold").fontSize(9).fillColor(C_BLACK)
              .text(r.biomarkerName, cx + 12, rowY + 1, { width: cols[0] - 18 });
            cx += cols[0];
            doc.font("Helvetica-Bold").fontSize(9).fillColor(statusHex(r.status))
              .text(`${fmtVal(r.value)} ${r.unit ?? ""}`, cx + 6, rowY + 1, { width: cols[1] - 6 });
            cx += cols[1];
            doc.font("Helvetica-Bold").fontSize(11).fillColor(trendArrowColor(dir))
              .text(trendArrowLabel(dir), cx + 6, rowY - 1, { width: cols[2] - 6 });
            cx += cols[2];
            doc.font("Helvetica").fontSize(9).fillColor(C_GREY)
              .text(statusLabel(r.status), cx + 6, rowY + 1, { width: cols[3] - 6 });
            doc.save().rect(MARGIN, rowY + 16, CONTENT_W, 0.5).fillColor("#F0F0F0").fill().restore();
            doc.y = rowY + 18;
          });
          doc.moveDown(0.4);
        }

        // ── MOST IMPROVED ─────────────────────────
        if (mostImproved) {
          sectionTitle("Most Improved Since Last Session");
          ensureSpace(52);
          const impY = doc.y;
          doc.save().roundedRect(MARGIN, impY, CONTENT_W, 46, 6).fillColor(C_LIGHT).fill().restore();
          doc.font("Helvetica-Bold").fontSize(11).fillColor(C_BLACK)
            .text(mostImproved.name, MARGIN + 14, impY + 10);
          doc.font("Helvetica").fontSize(10).fillColor(C_GREY)
            .text(`${fmtVal(mostImproved.prev)} ${mostImproved.unit}  →  `, MARGIN + 14, impY + 28, { continued: true });
          doc.font("Helvetica-Bold").fillColor(C_GREEN)
            .text(`${fmtVal(mostImproved.curr)} ${mostImproved.unit}`);
          doc.y = impY + 52;
          doc.moveDown(0.4);
        } else if (allSessions.length < 2) {
          sectionTitle("Trends");
          ensureSpace(40);
          const noteY = doc.y;
          doc.save().roundedRect(MARGIN, noteY, CONTENT_W, 36, 6).fillColor("#FFF3E0").fill().restore();
          doc.font("Helvetica").fontSize(9).fillColor(C_ORANGE)
            .text("Trend comparisons require at least 2 test sessions. Add another session to see what has improved.", MARGIN + 12, noteY + 12, { width: CONTENT_W - 24 });
          doc.y = noteY + 40;
          doc.moveDown(0.4);
        }

        // ── ALL BIOMARKERS TABLE ──────────────────
        if (latestResults.length > 0) {
          sectionTitle(`All Tracked Biomarkers (${latestResults.length})`);

          const bmCols = [185, 65, 55, 110, 80];
          const bmHeaders = ["Biomarker", "Value", "Unit", "Range", "Trend"];

          // Table header
          ensureSpace(20);
          let hx = MARGIN;
          const tableHeaderY = doc.y;
          doc.save().rect(MARGIN, tableHeaderY, CONTENT_W, 18).fillColor(C_PRIMARY).fill().restore();
          bmHeaders.forEach((h, i) => {
            doc.font("Helvetica-Bold").fontSize(8).fillColor("#FFFFFF")
              .text(h, hx + 5, tableHeaderY + 5, { width: bmCols[i] - 5 });
            hx += bmCols[i];
          });
          doc.y = tableHeaderY + 20;

          const grouped: Record<string, typeof latestResults> = {};
          for (const r of latestResults) {
            const cat = r.biomarkerCategory ?? "Other";
            if (!grouped[cat]) grouped[cat] = [];
            grouped[cat].push(r);
          }

          for (const [cat, items] of Object.entries(grouped)) {
            // Category row
            ensureSpace(18);
            const catY = doc.y;
            doc.save().rect(MARGIN, catY, CONTENT_W, 16).fillColor("#F5F9F5").fill().restore();
            doc.font("Helvetica-Bold").fontSize(7.5).fillColor(C_PRIMARY)
              .text(cat.toUpperCase(), MARGIN + 5, catY + 5, { width: CONTENT_W - 10, characterSpacing: 0.3 });
            doc.y = catY + 18;

            for (const r of items) {
              ensureSpace(20);
              const rowY = doc.y;
              const dir = trendArrow(r.biomarkerName);
              let rx = MARGIN;
              colorDot(rx, rowY, r.status);
              doc.font("Helvetica").fontSize(8.5).fillColor(C_BLACK)
                .text(r.biomarkerName, rx + 12, rowY + 1, { width: bmCols[0] - 17 });
              rx += bmCols[0];
              doc.font("Helvetica-Bold").fontSize(8.5).fillColor(C_BLACK)
                .text(fmtVal(r.value), rx + 5, rowY + 1, { width: bmCols[1] - 5 });
              rx += bmCols[1];
              doc.font("Helvetica").fontSize(8.5).fillColor(C_GREY)
                .text(r.unit ?? "", rx + 5, rowY + 1, { width: bmCols[2] - 5 });
              rx += bmCols[2];
              const refRange = r.referenceMin != null && r.referenceMax != null
                ? `${r.referenceMin}-${r.referenceMax}`
                : r.referenceMax != null ? `<${r.referenceMax}` : r.referenceMin != null ? `>${r.referenceMin}` : "-";
              doc.font("Helvetica").fontSize(8.5).fillColor(C_GREY)
                .text(refRange, rx + 5, rowY + 1, { width: bmCols[3] - 5 });
              rx += bmCols[3];
              doc.font("Helvetica-Bold").fontSize(10).fillColor(trendArrowColor(dir))
                .text(trendArrowLabel(dir), rx + 5, rowY - 1, { width: bmCols[4] - 5 });
              doc.save().rect(MARGIN, rowY + 14, CONTENT_W, 0.5).fillColor("#F0F0F0").fill().restore();
              doc.y = rowY + 16;
            }
          }
          doc.moveDown(0.4);
        }

        // ── GOALS PROGRESS ────────────────────────
        const goalItems = enrichedGoalRows.filter((g) => g.currentValue != null || g.startValue != null);

        if (goalItems.length > 0) {
          sectionTitle("Goals Progress");
          for (const g of goalItems) {
            ensureSpace(g.notes ? 54 : 44);
            const gY = doc.y;
            const pct = Math.max(0, Math.min(100, Math.round(g.progressPercent ?? 0)));
            const barColor = g.status === "completed" || g.isComplete ? C_GREEN : pct >= 60 ? C_ORANGE : C_RED;
            const unit = g.unit ?? g.currentUnit ?? "";
            const deadline = g.deadline ? ` • Deadline: ${fmtDate(g.deadline)}` : "";
            const remaining = g.remainingDelta == null ? "—" : `${fmtVal(g.remainingDelta)} ${unit}`.trim();
            doc.font("Helvetica-Bold").fontSize(9).fillColor(C_BLACK)
              .text(g.biomarkerName, MARGIN, gY);
            doc.font("Helvetica").fontSize(8.5).fillColor(C_GREY)
              .text(`Current ${g.currentValue == null ? "—" : `${fmtVal(g.currentValue)} ${g.currentUnit ?? unit}`.trim()} → target ${fmtVal(g.targetValue)} ${unit} • Remaining ${remaining}${deadline}`, MARGIN, gY + 12, { width: 214 });
            if (g.notes) {
              doc.font("Helvetica-Oblique").fontSize(8).fillColor(C_GREY)
                .text(g.notes, MARGIN, gY + 25, { width: 214 });
            }
            const barX = MARGIN + 230;
            const barW = CONTENT_W - 230 - 42;
            doc.save().roundedRect(barX, gY + 2, barW, 7, 3.5).fillColor("#E5E7EB").fill().restore();
            if (pct > 0) {
              doc.save().roundedRect(barX, gY + 2, Math.max(6, barW * pct / 100), 7, 3.5).fillColor(barColor).fill().restore();
            }
            doc.font("Helvetica-Bold").fontSize(8).fillColor(barColor)
              .text(`${pct}%`, barX + barW + 6, gY + 3);
            doc.font("Helvetica").fontSize(7.5).fillColor(C_GREY)
              .text(g.status, barX, gY + 14, { width: barW, align: "right" });
            doc.save().rect(MARGIN, gY + (g.notes ? 42 : 32), CONTENT_W, 0.5).fillColor("#F0F0F0").fill().restore();
            doc.y = gY + (g.notes ? 46 : 36);
          }
          doc.moveDown(0.4);
        }

        // ── FOOTER ────────────────────────────────
        ensureSpace(50);
        doc.moveDown(0.8);
        doc.save().rect(MARGIN, doc.y, CONTENT_W, 0.5).fillColor("#E5E7EB").fill().restore();
        doc.moveDown(0.4);
        doc.font("Helvetica").fontSize(8).fillColor(C_GREY)
          .text(
            `VitalTrack Health Report — Generated ${fmtDate(new Date())}. This report is for personal informational purposes only and is NOT medical advice. Always consult a qualified healthcare professional before making any changes to your health regimen.`,
            MARGIN,
            doc.y,
            { width: CONTENT_W, align: "center" },
          );

        doc.end();
      });

      const pdfBuffer = Buffer.concat(chunks);
      const pdfBase64 = pdfBuffer.toString("base64");
      const filename = `VitalTrack_Report_${reportDate}.pdf`;
      res.json({ pdfBase64, filename });
    } catch (error) {
      console.error("Error generating health snapshot:", error);
      res.status(500).json({ error: "Failed to generate health snapshot" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}

function calculateStatus(
  value: number,
  refMin: number | null | undefined,
  refMax: number | null | undefined,
): string {
  if (refMin == null && refMax == null) return "normal";
  if (refMin != null && refMax != null) {
    const range = refMax - refMin;
    const criticalLow = refMin - range * 0.3;
    const criticalHigh = refMax + range * 0.3;
    if (value < criticalLow || value > criticalHigh) return "critical";
    if (value < refMin) return "low";
    if (value > refMax) return "high";
    return "normal";
  }
  if (refMin != null) {
    if (value < refMin * 0.7) return "critical";
    if (value < refMin) return "low";
    return "normal";
  }
  if (refMax != null) {
    if (value > refMax * 1.3) return "critical";
    if (value > refMax) return "high";
    return "normal";
  }
  return "normal";
}
