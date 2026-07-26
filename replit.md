# VitalTrack - Blood Work Tracking App

## Overview
A comprehensive mobile health tracking app for iOS that helps users track and analyze blood work results over time. Features AI-powered lab report scanning, phenotypic age calculation, personalized action plans, and educational content about biomarkers.

## Architecture
- **Frontend**: Expo (React Native) with Expo Router for file-based routing
- **Backend**: Express.js server on port 5000
- **Database**: PostgreSQL via Drizzle ORM
- **AI**: Gemini AI via Replit AI Integrations for lab report parsing, action plans, and biomarker education

## Key Features
- Manual blood work entry with 1000+ biomarker database
- Photo/image scan of lab reports with AI-powered OCR extraction
- Multi-PDF upload with merge or separate session options
- Color-coded status indicators (green=optimal, yellow=borderline, red=critical)
- Historical trend charts for each biomarker
- Derived metrics engine (TG/HDL ratio, Non-HDL cholesterol, Estimated Avg Glucose)
- Trend detection engine (improving/worsening/stable classification via linear regression)
- Relationship graph engine (biomarker_relationships table with 8 seeded correlations)
- System health scores engine (Cardiometabolic / Glycemic / Inflammatory category scoring)
- Risk scoring engine (deviation × 0.5 + trend slope × 0.3 + relationship weight × 0.2, top 5 ranked)
- AI explanation service (Gemini structured JSON output with caching, only regenerates on new session)
- Insights tab: top 3 priority biomarkers + system scores
- Biomarker detail: system category label + risk score + expandable "Why this matters" AI explanation
- Phenotypic age calculation using Levine PhenoAge algorithm
- AI-generated daily health action plans with custom notes
- Educational content library organized by biomarker category
- Timeline view with sorting and filtering

## Project Structure
```
app/
  (tabs)/
    _layout.tsx       - Tab navigation (6 tabs: Dashboard, Timeline, Add, Insights, Plan, Learn)
    index.tsx         - Dashboard screen
    timeline.tsx      - Timeline view with sorting/filtering
    add.tsx           - Add results (scan, upload, manual entry)
    plan.tsx          - AI action plan with progress tracking + custom notes
    insights.tsx      - Insights tab with risk-ranked biomarkers + system health scores
    learn.tsx         - Educational content library
  biomarker/[name].tsx - Biomarker detail with trend badge, system category, risk score, AI explanation
  session/[id].tsx     - Test session detail view
  _layout.tsx          - Root layout with Stack navigation

components/
  StatusBadge.tsx     - Color-coded status indicator
  BiomarkerCard.tsx   - Biomarker result card
  TrendChart.tsx      - SVG-based trend chart component
  ErrorBoundary.tsx   - Error boundary wrapper
  ErrorFallback.tsx   - Error fallback UI

constants/
  colors.ts           - Theme colors
  biomarkers.ts       - 1000+ biomarker reference data

server/
  index.ts            - Express server setup
  routes.ts           - API routes (sessions, results, trends, AI endpoints)
  storage.ts          - Database storage layer
  db.ts               - Database connection
  unit-conversion.ts  - Unit conversion utility (mg/dL↔mmol/L, ng/mL↔µg/L, etc.)
  biomarker-matcher.ts - Canonical biomarker name matching via aliases
  derived-metrics.ts  - Derived metrics engine (computes synthetic biomarkers)
  trend-engine.ts     - Trend calculation engine (linear regression + classification)
  seed-biomarkers.ts  - Seed script for canonical_biomarkers table
  seed-derived-metrics.ts - Seed script for derived_metrics definitions

shared/
  schema.ts           - Drizzle database schema (users, sessions, results, canonical_biomarkers, derived_metrics, trend_snapshots)
```

## Color Palette
- Primary: #1B5E3F (deep health green)
- Secondary: #E8F5E9 (soft mint)
- Warning: #FFA726 (amber orange)
- Critical: #EF5350 (coral red)
- Success: #66BB6A (fresh green)
- Background: #FAFAFA (off-white)
- Text: #1A1A1A (near black)

## API Endpoints
- GET /api/sessions - List all test sessions
- GET /api/sessions/:id - Get session with results
- POST /api/sessions - Create session with results (triggers derived metrics + trend calculations)
- DELETE /api/sessions/:id - Delete session
- GET /api/results - Get all results (includes derived metrics with isDerived flag)
- GET /api/results/biomarker/:name - Get results for specific biomarker
- GET /api/trends - Get all trend snapshots
- GET /api/trends/:biomarkerName - Get trend for specific biomarker
- POST /api/parse-lab-report - AI-powered lab report image parsing
- POST /api/action-plan - Generate AI health action plan
- POST /api/biomarker-info - Get educational info about a biomarker
- POST /api/phenotypic-age - Calculate phenotypic age

## Canonical Biomarker Normalization (Phase 1)
- `canonical_biomarkers` table with 20 seeded biomarkers, each with aliases for fuzzy matching
- Unit conversion utility supporting: mg/dL↔mmol/L (glucose, cholesterol, triglycerides), ng/mL↔µg/L, g/dL↔g/L, %↔mmol/mol (HbA1c)
- Session save logic maps biomarker names to canonical entries via alias matching, converts to standard units
- Results store both raw (rawValue, rawUnit) and normalized (normalizedValue, normalizedUnit) values
- Seed script: `npx tsx server/seed-biomarkers.ts`

## Derived Metrics Engine (Phase 2)
- `derived_metrics` table defines synthetic biomarkers with required inputs, formula keys, and risk thresholds
- 3 seeded metrics: TG/HDL Ratio, Non-HDL Cholesterol, Estimated Avg Glucose
- `computeDerivedMetrics(sessionId)` runs after every session save
- Derived results stored in blood_test_results with isDerived=true, category "Derived Metrics"
- Seed script: `npx tsx server/seed-derived-metrics.ts`

## Trend Engine (Phase 3)
- `trend_snapshots` table stores per-biomarker trend data (slope, percentChange, classification)
- `calculateTrends(sessionId)` runs after every session save
- Uses linear regression on last 5 data points per biomarker
- Classification: improving (moving toward optimal), worsening (moving away), stable (<5% change)
- Frontend shows trend badges on biomarker detail and trend icons on dashboard

## Building for a Physical iPhone (Apple Sign In)

Apple Sign In cannot work in Expo Go because the native shell is Expo Go's bundle ID, not `com.vitaltrack`. Apple's servers reject the credential before it reaches your app. The fix is a **development build** — a custom native binary compiled from this project with the correct bundle ID installed directly on your iPhone.

### One-time setup (do this once per machine)

1. **Install EAS CLI globally** (already done in this project's environment):
   ```
   npm install -g eas-cli
   ```

2. **Log in to your Expo account**:
   ```
   eas login
   ```

3. **Link this project to your Expo account**:
   ```
   eas init
   ```
   This writes an `extra.eas.projectId` into `app.json`. Commit that change.

4. **Apple Developer portal** — In your Apple Developer account at [developer.apple.com](https://developer.apple.com):
   - Go to **Certificates, Identifiers & Profiles → Identifiers**
   - Find or create the App ID `com.vitaltrack`
   - Enable the **Sign In with Apple** capability
   - Save changes

5. *(Optional)* Add your Apple Team ID to `app.json` under `expo.ios.teamId` — EAS can auto-detect it from your credentials, so this is only needed if the build fails to find it.

### Building

```bash
eas build --platform ios --profile development
```

EAS will:
- Auto-manage your signing certificate and provisioning profile (answer **Y** when prompted)
- Build the app in the cloud (~10–20 min)
- Provide a QR code / link to install the `.ipa` on your iPhone

### Installing on your iPhone

- Open the EAS build link on your iPhone and tap **Install**
- Trust the developer profile in **Settings → General → VPN & Device Management**
- Open **VitalTrack** (not Expo Go) — it will connect to your running Metro server

### Running Metro (same as before)

The Metro workflow in Replit still starts with `npm run expo:dev`. Your VitalTrack dev client app will connect to it automatically via the QR code or the `exp://` URL shown in the terminal. Hot reloading works exactly like Expo Go.

### Rebuilding

You only need to rebuild when you change **native** code (add/remove packages with native modules, change `app.json` entitlements). Pure JS/TypeScript changes hot-reload without a rebuild.

```bash
eas build --platform ios --profile development
```

## Dependencies
- @expo-google-fonts/inter - Custom typography
- expo-image-picker - Camera and photo library access
- expo-document-picker - PDF file selection
- expo-secure-store - Encrypted storage
- expo-crypto - Secure ID generation
- react-native-svg - SVG charts
- @google/genai - Gemini AI integration
