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
- Color-coded status indicators (green=optimal, yellow=borderline, red=critical)
- Historical trend charts for each biomarker
- Phenotypic age calculation using Levine PhenoAge algorithm
- AI-generated daily health action plans
- Educational content library organized by biomarker category
- Timeline view with sorting and filtering

## Project Structure
```
app/
  (tabs)/
    _layout.tsx       - Tab navigation (5 tabs: Dashboard, Timeline, Add, Plan, Learn)
    index.tsx         - Dashboard screen
    timeline.tsx      - Timeline view with sorting/filtering
    add.tsx           - Add results (scan, upload, manual entry)
    plan.tsx          - AI action plan with progress tracking
    learn.tsx         - Educational content library
  biomarker/[name].tsx - Biomarker detail with trend chart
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
  routes.ts           - API routes (sessions, results, AI endpoints)
  storage.ts          - Database storage layer
  db.ts               - Database connection
  unit-conversion.ts  - Unit conversion utility (mg/dL↔mmol/L, ng/mL↔µg/L, etc.)
  biomarker-matcher.ts - Canonical biomarker name matching via aliases
  seed-biomarkers.ts  - Seed script for canonical_biomarkers table

shared/
  schema.ts           - Drizzle database schema (users, sessions, results, canonical_biomarkers)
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
- POST /api/sessions - Create session with results
- DELETE /api/sessions/:id - Delete session
- GET /api/results - Get all results
- GET /api/results/biomarker/:name - Get results for specific biomarker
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

## Dependencies
- @expo-google-fonts/inter - Custom typography
- expo-image-picker - Camera and photo library access
- expo-document-picker - PDF file selection
- expo-secure-store - Encrypted storage
- expo-crypto - Secure ID generation
- react-native-svg - SVG charts
- @google/genai - Gemini AI integration
