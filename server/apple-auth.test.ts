/**
 * Tests for POST /api/auth/apple
 *
 * Covers:
 *  - production audience (com.vitaltrack) is accepted
 *  - Expo Go audience (host.exp.Exponent) is accepted in non-production
 *  - Expo Go audience is rejected in production (NODE_ENV=production)
 *  - A completely wrong audience is rejected with 400
 *  - Missing identityToken returns 400
 *
 * jose and the DB layer are fully mocked so no network or DB access is required.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import request from "supertest";

// ── env vars that server modules require at import time ──────────────────────
process.env.SESSION_SECRET = "test-secret-for-unit-tests-only";
process.env.DATABASE_URL = "postgres://test/test"; // prevents db.ts from throwing

// ── Mock the DB before any server module is imported ────────────────────────
const mockUser = { id: "user-123", email: "test@example.com", appleId: "apple-sub-abc" };

const mockWhere = vi.fn().mockResolvedValue([]);       // select: no existing user by default
const mockFrom  = vi.fn().mockReturnValue({ where: mockWhere });
const mockSelect = vi.fn().mockReturnValue({ from: mockFrom });

const mockReturning = vi.fn().mockResolvedValue([mockUser]);
const mockValues    = vi.fn().mockReturnValue({ returning: mockReturning });
const mockInsert    = vi.fn().mockReturnValue({ values: mockValues });

vi.mock("./db", () => ({
  db: {
    select: mockSelect,
    insert: mockInsert,
  },
}));

// ── Mock GoogleGenAI (heavy dep, not needed for auth tests) ──────────────────
vi.mock("@google/genai", () => ({
  GoogleGenAI: function MockGenAI() { return {}; },
}));

// ── Mock pdfkit ──────────────────────────────────────────────────────────────
vi.mock("pdfkit", () => ({ default: vi.fn() }));

// ── Mock all server helper modules so they don't need real data ──────────────
vi.mock("./storage",              () => ({ storage: {} }));
vi.mock("./biomarker-matcher",    () => ({ matchCanonicalBiomarker: vi.fn() }));
vi.mock("./unit-conversion",      () => ({ convertToStandardUnit: vi.fn() }));
vi.mock("./derived-metrics",      () => ({ computeDerivedMetrics: vi.fn() }));
vi.mock("./trend-engine",         () => ({ calculateTrends: vi.fn() }));
vi.mock("./system-scores",        () => ({ computeSystemScores: vi.fn() }));
vi.mock("./risk-scores",          () => ({ computeRiskScores: vi.fn() }));
vi.mock("./baselines",            () => ({ computeBaselines: vi.fn(), detectOutliers: vi.fn() }));
vi.mock("./change-events",        () => ({ detectChangeEvents: vi.fn() }));
vi.mock("./health-story",         () => ({ generateHealthStory: vi.fn(), getLatestHealthStory: vi.fn() }));
vi.mock("./health-intelligence",  () => ({ getHealthIntelligence: vi.fn() }));
vi.mock("./health-conditions",    () => ({
  getConditionCatalog: vi.fn(),
  getConditionContextForBiomarker: vi.fn(),
  getUserHealthConditions: vi.fn(),
  replaceUserHealthConditions: vi.fn(),
}));
vi.mock("./timeline-narrative",   () => ({ generateTimelineNarrative: vi.fn(), getAllTimelineNarratives: vi.fn() }));
vi.mock("./ai-explanation",       () => ({ getOrCreateExplanation: vi.fn(), getSystemCategory: vi.fn() }));

// ── Mock jose ────────────────────────────────────────────────────────────────
// jwtVerify will be controlled per-test via `mockJwtVerify`.
// createRemoteJWKSet just returns a sentinel we can pass through.

const MOCK_JWKS = Symbol("mockJWKS");

const mockJwtVerify = vi.fn();

vi.mock("jose", () => ({
  createRemoteJWKSet: vi.fn(() => MOCK_JWKS),
  jwtVerify: (...args: unknown[]) => mockJwtVerify(...args),
}));

// ── Import the route registrar *after* all mocks are in place ────────────────
const { registerRoutes } = await import("./routes");

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Build a fresh express app with routes registered. */
async function buildApp() {
  const app = express();
  app.use(express.json());
  await registerRoutes(app);
  return app;
}

/**
 * Configure mockJwtVerify so that it succeeds for exactly the given audience
 * and throws for any other.
 */
function acceptAudience(audience: string) {
  mockJwtVerify.mockImplementation(
    (_token: string, _jwks: unknown, opts: { audience: string }) => {
      if (opts.audience === audience) {
        return Promise.resolve({
          payload: { sub: "apple-sub-abc", email: "test@example.com" },
        });
      }
      return Promise.reject(new Error(`jwt audience invalid: ${opts.audience}`));
    },
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("POST /api/auth/apple", () => {
  let app: express.Express;

  beforeEach(async () => {
    vi.clearAllMocks();
    // Default: select returns no existing user → insert creates one
    mockWhere.mockResolvedValue([]);
    mockReturning.mockResolvedValue([mockUser]);
    // Build app (NODE_ENV is managed per-test where needed)
    app = await buildApp();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── Missing token ──────────────────────────────────────────────────────────

  it("returns 400 when identityToken is missing", async () => {
    const res = await request(app).post("/api/auth/apple").send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/identity token is required/i);
  });

  // ── Production audience ────────────────────────────────────────────────────

  it("accepts a token with the production audience (com.vitaltrack)", async () => {
    acceptAudience("com.vitaltrack");

    const res = await request(app)
      .post("/api/auth/apple")
      .send({ identityToken: "mock.identity.token" });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("token");
    expect(res.body.user).toMatchObject({ id: mockUser.id, email: mockUser.email });

    // Verify the JWKS sentinel is passed through correctly
    expect(mockJwtVerify).toHaveBeenCalledWith(
      "mock.identity.token",
      MOCK_JWKS,
      expect.objectContaining({ audience: "com.vitaltrack", issuer: "https://appleid.apple.com" }),
    );
  });

  // ── Expo Go audience (non-production) ─────────────────────────────────────

  it("accepts a token with the Expo Go audience (host.exp.Exponent) in development", async () => {
    // Production audience fails; Expo Go audience succeeds
    acceptAudience("host.exp.Exponent");

    const res = await request(app)
      .post("/api/auth/apple")
      .send({ identityToken: "mock.expo.token" });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("token");

    // The loop must have tried com.vitaltrack first (and failed), then
    // host.exp.Exponent (and succeeded).
    const calls = mockJwtVerify.mock.calls.map((c) => (c[2] as { audience: string }).audience);
    expect(calls).toContain("com.vitaltrack");
    expect(calls).toContain("host.exp.Exponent");
    expect(calls.indexOf("com.vitaltrack")).toBeLessThan(calls.indexOf("host.exp.Exponent"));
  });

  // ── Expo Go audience blocked in production ────────────────────────────────

  it("rejects a token that only matches host.exp.Exponent in production (NODE_ENV=production)", async () => {
    // Only the Expo Go audience would pass; the production bundle ID always fails.
    // We set NODE_ENV=production for the duration of the request so the route
    // handler builds its acceptedAudiences list without host.exp.Exponent.
    acceptAudience("host.exp.Exponent");

    const savedEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    let res: Awaited<ReturnType<typeof request>["post"]>;
    try {
      res = await request(app)
        .post("/api/auth/apple")
        .send({ identityToken: "mock.expo.token" });
    } finally {
      process.env.NODE_ENV = savedEnv;
    }

    expect(res!.status).toBe(400);
    expect(res!.body.error).toMatch(/invalid apple identity token/i);

    // Confirm host.exp.Exponent was never tried
    const triedAudiences = mockJwtVerify.mock.calls.map(
      (c) => (c[2] as { audience: string }).audience,
    );
    expect(triedAudiences).not.toContain("host.exp.Exponent");
  });

  // ── Completely wrong audience ──────────────────────────────────────────────

  it("returns 400 when the token's audience does not match any accepted value", async () => {
    // All audience checks fail
    mockJwtVerify.mockRejectedValue(new Error("jwt audience invalid"));

    const res = await request(app)
      .post("/api/auth/apple")
      .send({ identityToken: "bad.audience.token" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/invalid apple identity token/i);
  });

  // ── Existing user returned (no insert) ────────────────────────────────────

  it("returns a token for an already-registered Apple user without creating a new one", async () => {
    acceptAudience("com.vitaltrack");
    // Simulate existing user found in DB
    mockWhere.mockResolvedValue([mockUser]);

    const res = await request(app)
      .post("/api/auth/apple")
      .send({ identityToken: "mock.identity.token" });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("token");
    // Insert should NOT have been called
    expect(mockInsert).not.toHaveBeenCalled();
  });
});
