# VitalTrack: Personal Health Intelligence Platform

**VitalTrack** is a **Personal Health Intelligence Platform** designed to help users move from raw data to actionable insights. By combining **blood biomarker analysis with curated health conditions and lifestyle context**, VitalTrack provides a holistic view of your metabolic, cardiovascular, and systemic health.

Most people receive blood test results as disconnected PDFs, portal screenshots, and isolated numbers. 

VitalTrack transforms biomarker data into a longitudinal **health intelligence system** that helps users understand trends, identify risks, track progress, and uncover opportunities for improvement over time.

By combining **blood biomarker analysis with curated health conditions, lifestyle context, trend analysis, and AI-assisted explanations**, VitalTrack helps users move from raw data to actionable health insights.

---

## Why VitalTrack?

Traditional lab reports answer:

> "Is this value inside the reference range?"

VitalTrack answers:

* How is my health changing over time?
* Which biomarkers matter most right now?
* What is driving my overall health score?
* Which improvements would have the greatest impact?
* What should I discuss with my physician?

---

## Core Intelligence Layer

### VitalScore™

A composite health score designed to measure overall health trajectory rather than isolated lab values.

VitalScore incorporates:

* Biomarker status
* Trend direction
* Personal baseline deviation
* System-level health scores
* Risk prioritization

The goal is not simply to measure where you are today, but how your health is evolving over time.

### Momentum Tracking

Measures whether your overall health is improving or declining based on recent biomarker trends.

Examples:

* Improving +6
* Stable 0
* Declining -3

### Health Opportunity Engine

Identifies the biomarkers that offer the greatest potential improvement to your overall health.

Example:

* +4 VitalScore points → Improve Triglycerides
* +3 VitalScore points → Lower LDL
* +2 VitalScore points → Increase Vitamin D

---

## Health Context Engine

VitalTrack combines biomarkers with structured health context to provide more meaningful interpretations.

### Curated Condition Library

Users can select known health conditions such as:

* Metabolic Syndrome
* Iron Deficiency Anemia
* Chronic Inflammation
* Prediabetes
* Hyperlipidemia

### Condition-Aware Insights

Biomarker explanations adapt based on selected health conditions.

Example:

An elevated Ferritin result may be interpreted differently for someone with inflammation versus someone with iron overload.

### Structured-First Architecture

VitalTrack prioritizes deterministic health models and structured knowledge before AI generation, reducing hallucination risk and improving consistency.

---

## Smart Lab Analysis

### Automated Lab Extraction

Upload:

* Photos
* Screenshots
* PDFs
* Multi-page reports

Gemini AI extracts biomarker values automatically.

### Canonical Biomarker Engine

Supports:

* Biomarker alias matching
* Unit normalization
* Reference range preservation
* Cross-lab consistency

### Derived Metrics

Automatically computes:

* TG / HDL Ratio
* Non-HDL Cholesterol
* Estimated Average Glucose

### Trend Analysis

Tracks biomarker changes over time using longitudinal analysis.

Each biomarker is classified as:

* Improving
* Stable
* Worsening

### Personalized Baselines

Creates user-specific reference ranges from historical data.

### Outlier Detection

Flags unusual results that differ significantly from personal history.

---

## System Health Scores

VitalTrack groups biomarkers into functional health systems.

Current systems include:

* Cardiometabolic Health
* Glycemic Health
* Inflammatory Health

Each system receives its own score and trend direction.

---

## AI Features

### Health Story

Narrative summary of recent health changes and trends.

### Biomarker Explanations

Plain-language explanations answering:

* What happened?
* Why does it matter?
* What factors may influence it?

### Action Plans

Personalized daily health recommendations based on current biomarker patterns and trends.

---

## Professional Advocacy

### Doctor Report Generation

Generate a physician-friendly PDF summary containing:

* Biomarker results
* Trends
* Risk indicators
* VitalScore
* Health opportunities
* Condition context

Designed to make medical appointments more productive.

---

## Architecture

```text
Lab Reports / Manual Entry
            ↓
Canonical Biomarker Engine
            ↓
Derived Metrics Engine
            ↓
Trend + Baseline Analysis
            ↓
Risk Scoring Engine
            ↓
System Health Scores
            ↓
VitalScore + Momentum
            ↓
Insights / Reports / Action Plans
```

---

## Design Principles

VitalTrack follows a few core principles:

* Longitudinal analysis over point-in-time measurements
* Deterministic calculations before AI generation
* Explainability over black-box scoring
* User-owned health data
* Actionable insights over information overload

AI is used to explain and contextualize health information, not to diagnose conditions or replace professional medical advice.

---

## Tech Stack

### Frontend

* React Native (Expo)
* TypeScript
* Expo Router

### Backend

* Node.js
* Express
* TypeScript

### Database

* PostgreSQL
* Drizzle ORM

### AI

* Google Gemini

### Deployment

* Replit Cloud Run
* Standard Node.js environments

---

## Getting Started

### Prerequisites

* Node.js 22+
* PostgreSQL 16+

### Installation

```bash
git clone https://github.com/pushkarravi/BloodWork-Trend-Analyzer.git

cd BloodWork-Trend-Analyzer

npm install
```

Configure environment variables:

```bash
cp .env.example .env
```

Push database schema:

```bash
npm run db:push
```

### Development

Start backend:

```bash
npm run server:dev
```

Start Expo:

```bash
npx expo start
```

---

## Production Deployment

Build frontend and backend:

```bash
npm run expo:static:build

npm run server:build
```

Run production server:

```bash
npm run server:prod
```

---

## Roadmap (TBD)

### Health Data Expansion

* [ ] HealthKit integration
* [ ] Wearable data ingestion
* [ ] Additional biomarker support

### Intelligence Layer

* [ ] Lifestyle-to-biomarker correlations
* [ ] Health relationship detection
* [ ] Predictive trend forecasting
* [ ] Lab completeness scoring

### Conversational Health

* [ ] Ask VitalTrack
* [ ] Context-aware health exploration
* [ ] MCP-powered health intelligence tools

---

## Disclaimer

VitalTrack is intended for educational and informational purposes only. It is not a medical device and does not provide diagnosis, treatment, or medical advice. Users should consult qualified healthcare professionals regarding medical decisions.

---

## License

This project is licensed under the MIT License. See the LICENSE file for details.
