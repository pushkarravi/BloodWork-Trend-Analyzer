---
name: Auth security invariants
description: Rules for JWT secret handling, per-user data isolation, and IDOR prevention in this codebase
---

# Auth Security Invariants

## JWT Secret
- `auth.ts` calls `process.exit(1)` at module load if `SESSION_SECRET` is absent. Never add a fallback default — fail fast so a misconfigured deploy is immediately obvious.
- **Why:** A known fallback secret lets anyone forge tokens against any deployment that ships without the env var set.

## Per-user data isolation
- Every derived table (`trend_snapshots`, `system_scores`, `insight_scores`, `personal_baselines`, `change_events` via its parent session) carries a `userId` column.
- Every compute engine (`calculateTrends`, `computeSystemScores`, `computeRiskScores`, `computeBaselines`, `detectOutliers`, `detectChangeEvents`) requires an explicit `userId` arg and uses it in all queries.
- Every data-read route passes `req.userId` and filters results to that user.
- **Why:** Without userId scoping, any authenticated user can read another user's historical data and derived metrics.

## detectChangeEvents cross-user isolation
- `detectChangeEvents(sessionId, userId)` filters `allSessions` by `userId` before finding `prevSessionId` and `priorSessionIds`. Without this, a user's new session could be compared against a different user's prior session, leaking biomarker values in event descriptions.
- **How to apply:** Always pass `req.userId` (or the session's `userId`) when calling `detectChangeEvents`. Same pattern applies to any engine that looks up "the session before this one."

## IDOR prevention on result mutations
- `PATCH /api/results/:id/confirm-outlier` and `dismiss-outlier` enforce ownership via a subquery: the result's `session_id` must belong to a session owned by `req.userId`. Returns 404 (not 403) on mismatch to avoid confirming existence.
- **Why:** Without ownership check, any authenticated user can mutate another user's results by guessing/enumerating result IDs.
