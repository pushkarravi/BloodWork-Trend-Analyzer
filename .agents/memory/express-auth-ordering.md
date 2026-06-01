---
name: Express auth middleware ordering
description: How route registration order interacts with authMiddleware in this Express server
---

# Express Auth Middleware Ordering

## Rule
In `server/routes.ts`, auth routes (register, login, apple) are registered BEFORE the `app.use(authMiddleware)` call. Data routes are registered AFTER it. Express processes the middleware stack in registration order, so pre-middleware routes skip auth entirely.

## Why
Express's middleware stack is order-dependent. Calling `app.use(middleware)` only affects routes registered AFTER that line in the same function.

## How to apply
- Any new public endpoint must be registered before the `app.use(authMiddleware)` block in `registerRoutes()`
- Any new protected endpoint registered after that block automatically requires a valid Bearer token via `req.userId`
- The `authMiddleware` extracts userId from JWT and sets `req.userId` (declared in the global Express namespace in `server/auth.ts`)
