import type { Express, Request, Response } from "express";
import { createServer, type Server } from "node:http";
import { GoogleGenAI } from "@google/genai";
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
import { authMiddleware, signToken } from "./auth";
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
      let appleUserId: string;
      let verifiedEmail: string | null = null;
      try {
        const { payload } = await jwtVerify(identityToken, appleJWKS, {
          issuer: "https://appleid.apple.com",
          audience: "com.vitaltrack",
        });
        if (!payload.sub) throw new Error("Missing sub claim");
        appleUserId = payload.sub;
        verifiedEmail =
          typeof payload.email === "string"
            ? payload.email.trim().toLowerCase()
            : null;
      } catch (err) {
        console.error("Apple identity token verification failed:", err);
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
      const id = parseInt(req.params.id);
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

      const allResults = await storage.getResultsBySession(session.id);
      res.status(201).json({ ...session, results: allResults });
    } catch (error) {
      console.error("Error creating session:", error);
      res.status(500).json({ error: "Failed to create session" });
    }
  });

  app.delete("/api/sessions/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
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
    "biomarkers": ["string"]
  }
]`;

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
      const narrative = await getLatestHealthStory(req.userId);
      if (!narrative) {
        return res.status(404).json({ error: "No health story available yet" });
      }
      res.json({ narrative });
    } catch (error) {
      console.error("Error fetching health story:", error);
      res.status(500).json({ error: "Failed to fetch health story" });
    }
  });

  app.patch("/api/results/:id/confirm-outlier", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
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
      const id = parseInt(req.params.id);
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
      res.json(explanation);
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
      const id = parseInt(req.params.id);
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
      const id = parseInt(req.params.id);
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

  app.get("/api/goals", async (req: Request, res: Response) => {
    try {
      const all = await db
        .select()
        .from(goals)
        .where(eq(goals.userId, req.userId))
        .orderBy(desc(goals.createdAt));
      res.json(all);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch goals" });
    }
  });

  app.post("/api/goals", async (req: Request, res: Response) => {
    try {
      const { biomarkerName, targetValue, direction } = req.body;
      if (!biomarkerName || targetValue == null || !direction) {
        return res.status(400).json({ error: "biomarkerName, targetValue, and direction are required" });
      }
      if (direction !== "increase" && direction !== "decrease") {
        return res.status(400).json({ error: "direction must be 'increase' or 'decrease'" });
      }
      const [created] = await db
        .insert(goals)
        .values({
          userId: req.userId,
          biomarkerName,
          targetValue: parseFloat(targetValue),
          direction: direction as "increase" | "decrease",
        })
        .returning();
      res.status(201).json(created);
    } catch (error) {
      res.status(500).json({ error: "Failed to create goal" });
    }
  });

  app.delete("/api/goals/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await db.delete(goals).where(and(eq(goals.id, id), eq(goals.userId, req.userId)));
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ error: "Failed to delete goal" });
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
