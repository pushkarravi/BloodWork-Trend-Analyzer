---
name: Apple Sign In flow
description: Key constraints and decisions for Apple Sign In in this codebase
---

# Apple Sign In Flow

## Key constraints
- Client: `expo-apple-authentication` — email and fullName are only present on the **first sign-in**; subsequent sign-ins return null for these fields. Always handle missing email gracefully.
- Server uses `jose` (`jwtVerify` + `createRemoteJWKSet`) to verify the Apple identity token signature against Apple's public JWKS endpoint before trusting any claims.
- Audience: `"com.vitaltrack"` (the iOS bundle ID from `app.json`).
- Apple's `sub` claim is the stable user identifier — used as `users.appleId`.

## Why
Apple's identity token is a JWT signed by Apple's private keys. Without signature verification, any client can forge a token and impersonate any Apple user. The `jose` library handles JWKS key rotation transparently.

## How to apply
- Any change to the Apple auth route must keep `jwtVerify` with `{ issuer: "https://appleid.apple.com", audience: "com.vitaltrack" }`.
- If the bundle ID ever changes, update the `audience` claim to match.
