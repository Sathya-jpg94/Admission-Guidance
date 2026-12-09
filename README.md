# ResearchPilot AI — College Admission Guidance Portal

Full-stack React + TypeScript + Tailwind CSS + Express + SQLite3 (WAL) + Hybrid RAG (BM25 + Dense Vector + RRF) + Real-Time Gemini AI admission guidance portal.

## Quick Local Setup

1. Install Node.js 20+ (https://nodejs.org/)
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and add your Gemini API key:
   ```bash
   cp .env.example .env
   ```
   Set `GEMINI_API_KEY=your_key_here` in `.env`.
4. Start the full-stack server (port 3000):
   ```bash
   npm run dev
   ```
5. Open `http://localhost:3000` in your browser.
   - The SQLite database (`data/admissions.db`) and all college, cutoff, scholarship, and RAG index records are initialized automatically on first run.

## Production Build

```bash
npm run build
npm start
```
