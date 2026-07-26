---
name: Expo Go SDK package alignment
description: Why native-module flows silently fail on physical devices when expo-* JS packages don't match Expo Go's SDK, and how to verify/repair the dependency tree
---

# Expo Go SDK / package alignment

## The rule
All `expo-*` and RN packages must match the versions the installed `expo` SDK expects (Metro prints an "expected version" warning list at startup; `npx expo install --check` validates). Never `npm install <expo-pkg>@latest` — use `npx expo install`.

**Why:** Expo Go ships fixed native modules for its SDK. A JS package from a newer SDK (e.g. apple-auth 56.x vs expected 8.x) talks to native code that doesn't match: native UI completes but JS gets nothing usable back. Web is unaffected (no native side), which masks the bug — device-only silent failures.

**How to apply:** Treat Metro's "should be updated for best compatibility" warning block as an error, not noise. After dependency changes, confirm the warning block is gone.

## Silent-failure debugging pattern (device vs server)
- Backend request logs + DB rows tell you which side failed: no log line + no row = request never left the client.
- `console.log` on the device streams into the Metro workflow log — breadcrumbs in the auth flow show exactly where it breaks on the next user attempt.
- iOS **drops `Alert.alert` fired while a native sheet is dismissing** (e.g. Apple Sign In). Defer error alerts ~700ms (`setTimeout`) or errors are invisible. `InteractionManager` does NOT track native sheet dismissal — setTimeout is the reliable option.

## Broken dependency tree traps
- A regenerated package-lock can silently drop transitive deps (seen: `expo-asset`, `babel-preset-expo` gone from lockfile AND node_modules) while `npx expo install --check` still says "up to date". Verify by curling the bundle: `curl "http://localhost:8081/node_modules/expo-router/entry.bundle?platform=ios&dev=true"` — a tiny JSON output is a TransformError.
- Metro transformer workers cache missing-module failures — restart the frontend workflow after installing babel/transform deps.
- `patch-package` postinstall: rebase the patch file whenever the patched package's version bumps (`npx patch-package <pkg>` then delete the old patch), or installs emit warnings/fail later.
- The `patches/expo-asset+*.patch` (https scheme for dev-server asset URLs) is required until Expo 55 — do not delete it.
