---
name: Apple Sign In flow
description: How Apple Sign In works in this codebase and known limitations
---

# Apple Sign In Flow

## Implementation
- Client: `expo-apple-authentication` — `AppleAuthentication.signInAsync()` returns `credential.identityToken` (Apple JWT), `credential.email` (only on first sign-in!), `credential.fullName` (only on first sign-in!)
- Server: `POST /api/auth/apple` in `server/routes.ts`
  - Decodes the Apple JWT payload manually (base64url decode of the middle segment)
  - Verifies `iss === "https://appleid.apple.com"` and `exp` not expired
  - Uses `sub` (Apple's stable user ID) to find/create the user via `users.appleId`
  - **Does NOT verify the JWT signature** — TODO for production

## Production Gap
Apple's identity token signature must be verified against Apple's public keys at `https://appleid.apple.com/auth/keys`. Without this, a malicious client could forge the token. Use `apple-signin-auth` npm package or fetch JWKS manually for production.

## Email linking
If the Apple sub is new but the email matches an existing email/password account, the Apple ID is linked to that account automatically.
