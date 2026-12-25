# Argus Research Assistant 2.0

## Overview

Argus Research Assistant 2.0 is a full-stack multi-agent AI research platform that automates academic sourcing, credibility auditing, structured report synthesis, executive briefing generation, audio narration, and PDF literature analysis. User accounts, reports, chat histories, uploaded PDFs, and generated audio briefings are persisted across sessions and devices using **Supabase** (Auth, Postgres with Row-Level Security, and private Storage).

---

## Key Features

- **Multi-Agent State Orchestrator (SSE):** Runs a stateful Research → Audit → Synthesis → Briefing → TTS pipeline and streams live agent status and logs to the browser over Server-Sent Events (`/api/research/stream`).
- **Multi-Provider Sourcing & Failover (Researcher Agent):** Uses `gemini-3.5-flash` with Google Search Grounding (with `gemini-3.1-flash-lite` fallback) plus API-key rotation across comma-separated keys (`GEMINI_API_KEYS`, `GROQ_API_KEYS`, `OPENROUTER_API_KEYS`) and Groq (`openai/gpt-oss-120b` by default, configurable via `GROQ_MODEL`) / OpenRouter (`meta-llama/llama-3.3-70b-instruct`) fallbacks.
- **Automated Source Auditing (Critic Agent):** Evaluates candidate references in parallel (concurrency limit of 5), separating vetted sources from dropped sources with recorded audit reasons.
- **Interactive Research Reports (Writer Agent):** Generates 4-section GitHub-Flavored Markdown reports with:
  - **Visual Mermaid Architecture Diagrams:** Lazy-loaded, dark-themed `mermaid` flowcharts (`Diagram` / `Source` toggle, copy button, and safe fallback on syntax errors) instead of ASCII box art.
  - **Responsive GFM Tables:** Rendered with `remark-gfm` inside keyboard-scrollable containers with sticky headers and wrapped cells.
  - **Truncation Prevention:** Configures Groq `max_completion_tokens: 8192` (`reasoning_effort: "medium"` for `gpt-oss` models) and fast-fails non-retryable HTTP `400`/`404` responses.
- **Publication-Grade Executive Summaries:** Produces a structured 7-section brief (`Executive Takeaway`, `Problem Statement & Context`, `Core Mechanisms & Approaches`, `Key Findings & Comparative Insights`, `Limitations & Open Research Gaps`, `Practical Implications & Next Steps`, and `Keywords`) with full `Groq → OpenRouter → Gemini` failover and a clean Markdown fallback (`buildCleanSummaryFallback()`).
- **Audio Briefings (TTS + Seeking):** Synthesizes WAV briefings via `gemini-3.1-flash-tts-preview` (`Kore` voice) wrapped with a 44-byte RIFF/WAV header, stored in Supabase Storage and served via signed URLs with an authenticated HTTP `206` byte-range proxy (`/api/reports/:id/audio`). Falls back to browser `window.speechSynthesis` when no WAV file is stored or playback fails.
- **PDF Analyst:** Accepts uploaded PDFs as base64 `inlineData` sent directly to `gemini-2.5-flash` to extract structured literature review schemas (no local PDF parser dependency), stores PDFs in private Supabase Storage, and renders tables with `remark-gfm`.
- **Grounded Tutor Chats:** Separate persistent chatboxes for both Research Reports (`/api/research/tutor`) and PDF Analyses (`/api/pdf/tutor`), backed by `public.chat_messages`.
- **Supabase Cloud Persistence & Auth:** Email/password authentication via Supabase Auth (passwords are stored hashed by Supabase in `auth.users`, not in `public.profiles`). Every user's reports, last opened report, chat messages, PDFs, and WAV audio files are isolated with strict Row-Level Security (RLS).
- **Responsive Dark UI:** Adapts cleanly across mobile phones, tablets, laptops, and desktops with dynamic viewport height (`dvh`), scrollable tabs, collapsible mobile navigation, and dark-theme autofill handling.

---

## System Architecture & Pipeline

```mermaid
flowchart TD
    UI["React + Vite Frontend"] -->|Bearer JWT + SSE| API["Express Server (server.ts)"]

    subgraph Agents["Multi-Agent Research Pipeline"]
        O["Orchestrator"] --> R["Researcher Agent (Gemini 3.5 + Search Grounding)"]
        R --> C["Critic Agent (Parallel Audit, limit 5)"]
        C -->|Approved Sources| W["Writer Agent (Groq / OpenRouter / Gemini)"]
        W --> S["Executive Summary (7-Section Brief + Fallback)"]
        S --> T["Audio Engine (Gemini 3.1 Flash TTS, WAV)"]
    end

    API --> O
    T --> DB[("Supabase Postgres with RLS (profiles, reports, chat_messages)")]
    T --> ST[("Supabase Storage (argus-artifacts, private)")]
    API --> PDF["PDF Analyst & Tutor (Gemini 2.5 Flash)"]
    PDF --> DB
    PDF --> ST
```

### Key API Endpoints

- `GET /api/auth/config` — Public Supabase URL and publishable key bootstrap for the client.
- `GET /api/reports` — Lists the signed-in user's reports with signed audio URLs and `lastActiveReportId`.
- `PUT /api/user/last-report` — Saves the last opened report ID on `public.profiles`.
- `GET /api/reports/:id/markdown` — Returns a report's Markdown body.
- `GET /api/reports/:id/audio` — Authenticated audio proxy supporting HTTP `206` byte-range seeking.
- `GET /api/research/stream?topic=...` — SSE stream executing the multi-agent research workflow.
- `GET /api/research/suggested-topics` — Generates topic suggestions via `gemini-2.5-flash`.
- `POST /api/research/tutor` & `GET /api/research/chat-history/:id` — Research report tutor chat and history.
- `POST /api/pdf/analyze` — Analyzes an uploaded PDF via `gemini-2.5-flash` and persists the file and schema.
- `POST /api/pdf/tutor` & `GET /api/pdf/chat-history/:id` — PDF tutor chat and history.

---

## Database & Storage Schema

Defined in [`supabase/migrations/0001_argus_persistence.sql`](supabase/migrations/0001_argus_persistence.sql):

- `public.profiles` — User display metadata (`id`, `email`, `display_name`, `avatar_url`, `last_active_report_id`).
- `public.reports` — Research portfolios (`type = 'research'`) and PDF analyses (`type = 'pdf_analysis'`), including vetted/removed sources, Markdown, executive summary, speech text, and storage paths.
- `public.chat_messages` — Persistent user/model turns for Research and PDF tutor chats.
- `argus-artifacts` (private Storage bucket) — Stores generated `.wav` audio briefings and uploaded `.pdf` documents.

---

## Getting Started

### Prerequisites

- **Node.js** v18 or higher (with `npm`)
- A **Supabase** project with the migration in `supabase/migrations/0001_argus_persistence.sql` applied
- **Google Gemini API** key (required for search grounding, PDF analysis, and TTS)
- **Groq** and/or **OpenRouter** API keys (optional; recommended for fast Writer/Summary synthesis and fallback)

### Installation & Configuration

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env.local` from `.env.example` and configure your keys:
   ```env
   GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
   # Optional multi-key rotation (comma-separated)
   # GEMINI_API_KEYS="KEY1,KEY2"

   GROQ_API_KEY="YOUR_GROQ_API_KEY"
   # Optional override (defaults to openai/gpt-oss-120b)
   # GROQ_MODEL="openai/gpt-oss-120b"

   OPENROUTER_API_KEY="YOUR_OPENROUTER_API_KEY"

   APP_URL="http://localhost:3000"

   SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
   SUPABASE_PUBLISHABLE_KEY="YOUR_SUPABASE_PUBLISHABLE_KEY"
   ```

3. *(Optional)* To import legacy local reports from `saved_reports/` into Supabase, set `SUPABASE_SECRET_KEY` **temporarily on your local machine only** (never commit or expose it in client/production environments) and run:
   ```bash
   npm run migrate:supabase
   ```

### Running Locally

Start both the Express API and Vite dev server (defaults to `PORT=3000`):

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Scripts

- `npm run dev` — Starts `server.ts` with `tsx` (Express + Vite middleware).
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`).
- `npm run build` — Builds the Vite client (`dist/`) and bundles the server (`dist/server.cjs`) via `esbuild`.
- `npm start` — Runs the production server (`node dist/server.cjs`).
- `npm run migrate:supabase` — Migrates legacy local files from `saved_reports/` to Supabase.

---

## Deploying (Render)

1. Push updates to the connected GitHub repository to trigger an automatic redeploy on Render (when Auto-Deploy is enabled).
2. Configure environment variables on Render:
   - `NODE_ENV=production`
   - `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (do **not** set `SUPABASE_SECRET_KEY` on Render)
   - `GEMINI_API_KEY` (or `GEMINI_API_KEYS`)
   - `GROQ_API_KEY` (or `GROQ_API_KEYS`) and optional `GROQ_MODEL`
   - `OPENROUTER_API_KEY` (or `OPENROUTER_API_KEYS`)
   - `APP_URL` set to your deployed Render URL (Render injects `PORT` automatically)
3. Add your deployed URL to **Supabase → Authentication → URL Configuration** (`Site URL` and `Redirect URLs`).
4. If new signups hit Supabase's built-in email rate limit (`429 email rate limit exceeded`), disable **Confirm email** for development/testing or configure a custom SMTP provider in Supabase Auth.

---

## Project Structure

```text
├── server.ts                         # Express server, SSE multi-agent pipeline, API routes, TTS, Supabase integration
├── index.html                        # HTML entry point
├── package.json                      # Scripts and dependencies (React 19, Vite 6, Express, Supabase, Mermaid, remark-gfm)
├── vite.config.ts                    # Vite build config
├── .env.example                      # Environment variable template
├── scripts/
│   └── migrate-saved-reports.ts      # One-time importer for legacy local saved_reports/ data
├── supabase/
│   └── migrations/
│       └── 0001_argus_persistence.sql # Postgres tables, indexes, triggers, RLS policies, and storage setup
└── src/
    ├── main.tsx                      # React entry point
    ├── App.tsx                       # App shell, responsive sidebar, SSE research runner, report selection
    ├── index.css                     # Tailwind v4 theme, responsive table/Mermaid styles, autofill/tab styling
    ├── types.ts                      # Shared TypeScript interfaces
    ├── lib/
    │   └── supabase.ts               # Browser Supabase client and auth token helpers
    └── components/
        ├── AuthPage.tsx              # Email/password login, signup, and password reset UI
        ├── ReportViewer.tsx          # Report, Executive Summary, Tutor, Sources Audit, audio player, exports
        ├── MermaidDiagram.tsx        # Lazy-loaded interactive Mermaid diagram renderer with source toggle & copy
        └── PdfAnalyst.tsx            # PDF upload, Gemini schema extraction viewer, and PDF tutor chat
```

---

## Notes on Legacy Files

- Legacy `src/lib/firebase.ts`, `agent_engine/`, `assets/`, `metadata.json`, and archive files have been removed from the active project.
- `saved_reports/` is gitignored and no longer used at runtime; keep it only if you still need a local backup prior to running `npm run migrate:supabase`.
- Google OAuth buttons have been removed from the UI in favor of Supabase email/password authentication.
