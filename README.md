# VitalTrack: Personal Health Intelligence Platform

VitalTrack is more than just a bloodwork tracker; it is a **Personal Health Intelligence Platform** designed to help users move from raw data to actionable insights. By combining blood biomarker analysis with curated health conditions and lifestyle context, VitalTrack provides a holistic view of your metabolic, cardiovascular, and systemic health.

## 🚀 Key Features

### 1. Health Intelligence Layer
*   **VitalScore**: A proprietary weighted score that summarizes your overall health based on your latest lab results.
*   **Momentum Tracking**: Visualizes whether your health is improving or declining over a 6-month window.
*   **Health Opportunity Engine**: Identifies the "fastest wins"—the specific biomarkers that, if improved, would have the highest impact on your VitalScore.

### 2. Health Context Engine
*   **Curated Condition Library**: Users can select from known health conditions (e.g., Metabolic Syndrome, Iron Deficiency Anemia, Inflammation) to personalize their interpretation.
*   **Condition-Aware Insights**: Biomarker explanations are automatically adjusted based on your selected conditions, highlighting primary and secondary relevance.
*   **Structured Foundations**: Built with a first-class data model for conditions and biomarker mappings, ensuring stable and clinical-grade context without AI hallucinations.

### 3. Smart Lab Analysis
*   **Automated Interpretation**: Moves beyond "high/low" flags to explain *what* happened and *why* it matters.
*   **Trend Visualization**: Tracks biomarkers over time to identify systemic shifts before they become clinical issues.
*   **System-Based Categorization**: Groups labs into functional systems like Heart Health, Kidney Function, and Blood Health.

### 4. Professional Advocacy
*   **Doctor Report Generation**: One-tap generation of a professional PDF summary designed for clinical review, including the Health Intelligence Summary and selected conditions.

## 🛠 Tech Stack

*   **Frontend**: React Native (Expo) with TypeScript and Expo Router.
*   **Backend**: Node.js (Express) with TypeScript.
*   **Database**: PostgreSQL with Drizzle ORM.
*   **Styling**: Native Tailwind-inspired styles with a focus on high-density medical visualization.
*   **Deployment**: Fully compatible with **Replit Cloud Run** and standard Node.js environments.

## 📦 Getting Started

### Prerequisites
*   Node.js 22+
*   PostgreSQL 16+

### Installation
1.  Clone the repository:
    ```bash
    git clone https://github.com/pushkarravi/BloodWork-Trend-Analyzer.git
    cd BloodWork-Trend-Analyzer
    ```
2.  Install dependencies:
    ```bash
    npm install
    ```
3.  Set up your environment variables (see `.env.example` or Replit secrets).
4.  Push the database schema:
    ```bash
    npm run db:push
    ```

### Development
*   **Start the server**: `npm run server:dev`
*   **Start the Expo app**: `npx expo start`

### Production / Replit Deployment
VitalTrack is optimized for Replit. To build and run in production:
```bash
# Build the static Expo frontend and the backend bundle
npm run expo:static:build
npm run server:build

# Start the production server
npm run server:prod
```

## 🗺 Roadmap

- [x] **VitalScore & Momentum** (v1.1)
- [x] **Health Opportunity Engine** (v1.1)
- [x] **Health Conditions Foundation** (v1.2)
- [x] **Condition-Aware Doctor Reports** (v1.2)
- [ ] **HealthKit Lifestyle Persistence**: Syncing weight, heart rate, sleep, and activity.
- [ ] **Lifestyle-to-Biomarker Correlation**: Automated insights linking lifestyle habits to lab trends.
- [ ] **Connections Tab**: A dedicated surface for detected health relationships.
- [ ] **Ask VitalTrack**: Conversational intelligence layer over your health history.

## 📄 License
This project is licensed under the MIT License - see the LICENSE file for details.
