# What components, libraries, and tools power each Argus stage? {#argus-stack}

Argus runs on **Node.js, Express, React, `@google/genai`, and optional Groq or OpenRouter REST calls**. It does **not** use Microsoft Edge TTS, a dedicated PDF parser library, the Firebase Cloud SDK, or the Python LangGraph file.

- **TTS** uses Gemini `gemini-3.1-flash-tts-preview` (`Kore`) with a manual 44-byte WAV header, plus browser `window.speechSynthesis` fallback.[](source:srv-tts)
- **PDF extraction** sends raw base64 PDF bytes to multimodal Gemini `gemini-2.5-flash` via `inlineData` instead of `pdf-parse` or `pdfjs`.[](source:pdf-upload)
- **Auth and storage** run locally in `server.ts` using Node `crypto` and JSON/Markdown files under `saved_reports/`, behind a Firebase-shaped shim.[](source:fb-shim)
- **Python `agent_engine/graph.py`** is an unused blueprint referencing `langgraph` and `gTTS`, never spawned by the live server.[](source:py-gtts)

@answer scope="HEAD 651dcb32 · live app vs unused blueprint"
@meta locale=en repo_url=https://github.com/Omlonkar69/Argus-Research-Engine.git repo_revision=651dcb32ad9782103b6141894630b303a73365ce

@source pkg title="package.json dependencies and scripts" path=package.json lines=6:36
@source srv-auth title="Auth DB, PBKDF2, JWT, and MFA" path=server.ts lines=16:141
@source srv-keys title="Gemini retry, Groq, and OpenRouter clients" path=server.ts lines=153:382
@source srv-body title="Express 50mb JSON parser" path=server.ts lines=387:388
@source srv-sso title="Google SSO and MFA verify" path=server.ts lines=391:680
@source srv-audio title="Audio route and WAV header helper" path=server.ts lines=777:892
@source srv-critic title="Critic auditSource priority chain" path=server.ts lines=905:946
@source srv-stream title="SSE research loop and fallbacks" path=server.ts lines=1144:1441
@source srv-writer title="Writer and Briefing Summary synthesis" path=server.ts lines=1476:1618
@source srv-tts title="Audio Engine TTS and artifact writes" path=server.ts lines=1621:1721
@source srv-pdf title="PDF analyze inlineData and writes" path=server.ts lines=1827:1966
@source srv-tutor title="PDF and Research Tutor endpoints" path=server.ts lines=1970:2268
@source srv-vite title="Vite dev middleware and prod server" path=server.ts lines=2286:2305
@source fb-shim title="Client Firebase Auth/Firestore shim" path=src/lib/firebase.ts lines=45:125
@source ui-sse title="App EventSource client" path=src/App.tsx lines=246:348
@source ui-audio title="ReportViewer Audio and Web Speech fallback" path=src/components/ReportViewer.tsx lines=49:295
@source pdf-upload title="PdfAnalyst FileReader base64 upload" path=src/components/PdfAnalyst.tsx lines=80:120
@source py-req title="Python blueprint dependencies" path=agent_engine/requirements.txt lines=1:4
@source py-gtts title="Unused LangGraph gTTS node" path=agent_engine/graph.py lines=180:215

## Did Argus use Microsoft Edge TTS or a PDF parser? {#corrections}

@callout level=warning title="Direct check against the repository"
No Microsoft Edge TTS package or reference exists anywhere in the repository or Git history. The live server uses Gemini `gemini-3.1-flash-tts-preview` with voice `Kore`, while the unused Python blueprint imports `gTTS`.
PDF extraction does not use `pdf-parse`, `pdfjs`, or OCR. `PdfAnalyst.tsx` base64-encodes the file with `FileReader`, and `server.ts` passes it straight to `gemini-2.5-flash` as multimodal `inlineData`.

| Assumed tool | Actual implementation | Where in repo |
| --- | --- | --- |
| Microsoft Edge TTS | `gemini-3.1-flash-tts-preview` (`Kore`) + `window.speechSynthesis` {caution:No Edge TTS} | `server.ts:1662`, `ReportViewer.tsx:49` |
| Dedicated PDF parser | Browser `FileReader` base64 + `gemini-2.5-flash` `inlineData` {good:Multimodal} | `PdfAnalyst.tsx:82`, `server.ts:1918` |
| Firebase Cloud SDK | Local REST shim calling Express `/api/*` {caution:Shim only} | `src/lib/firebase.ts:45` |
| Python LangGraph engine | Unused blueprint (`langgraph`, `gTTS`, `pydantic`) {bad:Not invoked} | `agent_engine/graph.py:200` |

## Which tool owns each stage? {#stage-map}

@architecture id=stack-map title="Libraries and models mapped by stage"
| role frontend | Browser UI |
| role backend | Node.js Server |
| role security | Auth & Crypto |
| role database | Local FS Store |
| role external | External AI API |
| ui | React 19 + Vite UI | frontend | source:ui-sse |
| shim | firebase.ts REST shim | security | source:fb-shim |
| api | Express + Vite server | backend | source:srv-vite |
| auth | crypto PBKDF2 + JWT | security | source:srv-auth |
| pipe | SSE + limitConcurrency | backend | source:srv-stream |
| pdf | base64 inlineData API | backend | source:srv-pdf |
| tts | addWavHeader + range | backend | source:srv-audio |
| fs | saved_reports/ via fs | database | source:srv-tts |
| gem | Gemini API (@google/genai) | external | source:srv-keys |
| alt | Groq & OpenRouter fetch | external | source:srv-critic |
| ui > shim | auth & reports |
| shim > api | Bearer JWT | security |
| ui > api | EventSource & base64 | emphasis |
| api > auth | PBKDF2 & Map MFA | security |
| api > pipe | SSE pipeline | emphasis |
| api > pdf | 50mb JSON PDF |
| api > tts | 206 audio/wav |
| auth > fs | users_db.json |
| pipe > fs | json, md, .mp3 | emphasis |
| pdf > fs | .pdf, _chat.json |
| tts > fs | read PCM/WAV |
| pipe > gem | search & TTS Kore | emphasis |
| pipe > alt | critic & writer | dashed |
| pdf > gem | PDF extraction | emphasis |
| pdf > alt | primary tutor Q&A | dashed |

@steps id=stack-steps
| ui | React 19 + Vite UI | Renders workspace, Markdown reports (`react-markdown`), Lucide icons, and opens `EventSource` SSE streams. | stack-map | ui |
| api | Express + Vite server | Serves Vite middleware in dev or `dist/` in prod, parses 50 MB JSON payloads, and loads `.env.local` via `dotenv`. | stack-map | api |
| pipe | SSE + limitConcurrency | Coordinates Researcher search retries, up to 5 concurrent Critic audits, Writer, Summary, and TTS without LangGraph. | stack-map | pipe |
| pdf | base64 inlineData API | Stores uploaded `.pdf` bytes and sends base64 `inlineData` to Gemini 2.5 Flash for schema extraction. | stack-map | pdf |
| tts | addWavHeader + range | Wraps 24 kHz 16-bit mono PCM in a 44-byte RIFF/WAV header and streams byte ranges as `audio/wav`. | stack-map | tts |

## Frontend UI, styling, and build toolchain {#frontend-stack}

All browser dependencies live in `package.json`.[](source:pkg) Note that `motion` is listed as a dependency but is not imported in any `src/` file.

| Component / library | Used for | Why / caveat |
| --- | --- | --- |
| `react` 19 & `react-dom` | Root SPA and state management | Drives auth, research stream UI, PDF analyst, and report tabs. |
| `lucide-react` | UI icons | Replaces custom icon SVGs across navigation and controls. |
| `react-markdown` | Markdown report & chat rendering | Renders portfolios, PDF schemas, and tutor replies with custom styles. |
| `tailwindcss` v4 + `@tailwindcss/vite` | Utility styling | Compiles theme tokens and responsive layouts inside Vite. |
| `vite` 6 | Dev middleware and frontend build | Mounted by `server.ts` in dev; bundles static assets to `dist/` for prod. |
| `typescript` & `tsx` & `esbuild` | Type-checking, dev run, server bundle | `tsx server.ts` runs dev; `esbuild` emits `dist/server.cjs`. |
| `motion` 12 | Animation library (unused) | Listed in `package.json` but not imported anywhere in `src/`. {caution:Unused} |

## Auth, session, and security layer {#auth-stack}

Security relies on built-in Node `crypto` and local files rather than external identity providers at `HEAD`.[](source:srv-auth)

| Component / library | Used for | Why / caveat |
| --- | --- | --- |
| `src/lib/firebase.ts` | Client auth & report bridge | Mimics Firebase Auth/Firestore calls over `fetch()` to `/api/*`.[](source:fb-shim) |
| `crypto.pbkdf2Sync` | Password hashing | Salted SHA-512 (1000 iterations) stored in `users_db.json`. |
| `crypto.createHmac` | HS256 JWT signing/verification | Avoids adding `jsonwebtoken`; defaults secret to `argus-secret-key-321`. |
| `mfaSessions` (`Map`) | Simulated SMS MFA codes | In-memory 5-min TTL; logs codes to stdout and accepts `123456`/`000000`.[](source:srv-sso) |
| `localStorage` | Holds `argus_auth_token` | At `HEAD`, line 45 clears the token on load to show login first. |
| `/api/auth/google-sso` | Email-only SSO endpoint | Auto-registers any email without token checks at `HEAD`. {caution:Unverified at HEAD} |

## Research sourcing, Critic audit, and Writer {#pipeline-stack}

Orchestration runs in plain async TypeScript inside `GET /api/research/stream`.[](source:srv-stream)

| Component / library | Used for | Why / caveat |
| --- | --- | --- |
| Browser `EventSource` | Live telemetry & log streaming | Keeps UI updated with `log`, `state`, `raw_research`, `critic_review`, and `complete`.[](source:ui-sse) |
| `@google/genai` (`gemini-3.5-flash`) | Grounded search via `googleSearch` | Primary source discovery; falls back to `gemini-3.1-flash-lite` on retry.[](source:srv-keys) |
| Native `fetch()` (Groq) | `llama-3.3-70b-versatile` completions | Preferred over Gemini for Critic, Writer, and Summary when `GROQ_API_KEY` is set.[](source:srv-critic) |
| Native `fetch()` (OpenRouter) | `meta-llama/llama-3.3-70b-instruct` | Second priority when `OPENROUTER_API_KEY` is set and Groq is unset/fails.[](source:srv-writer) |
| `limitConcurrency(5)` | Bounded parallel Critic audits | Prevents flooding LLM APIs while evaluating gathered links. |
| `globalRuns` array | Adaptive rush-mode rate limiter | Enforces hourly/daily quotas when 3+ distinct users run within an hour. |
| `generateAdaptiveLocalReport()` | Local template fallback | Produces a 4-section report and summary if every LLM call fails. |

## Text-to-speech and audio playback {#tts-stack}

No third-party TTS package (`edge-tts`, `node-gtts`) is installed. Audio is produced by Gemini TTS and wrapped manually as WAV.[](source:srv-tts)

| Component / library | Used for | Why / caveat |
| --- | --- | --- |
| `gemini-3.5-flash` (vocal prompt) | Conversational script rewrite | Turns structured Markdown into smooth 2-to-3 minute narration text. |
| `sanitizeForSpeech()` regex | Strip Markdown and schema labels | Prevents speaking `#`, `*`, links, or metadata tags aloud. |
| `gemini-3.1-flash-tts-preview` | Neural TTS (`Kore`, `Modality.AUDIO`) | Single-call synthesis returning base64 raw 16-bit PCM audio. {good:Live TTS} |
| `addWavHeader()` | 44-byte RIFF/WAV framing (24 kHz) | Lets HTML5 `<audio>` play raw PCM; written to a `.mp3` filename.[](source:srv-audio) |
| HTTP `206` range handler | Seeking and audio streaming | Reads `<id>.mp3`, adds WAV header if missing, serves `audio/wav`. |
| `window.speechSynthesis` | Browser Web Speech API fallback | Speaks `speechText` locally when `hasAudio` is false or playback fails.[](source:ui-audio) |

## PDF text extraction and interactive tutors {#pdf-stack}

Express raises its JSON body limit to `50mb` so base64 PDFs travel inside ordinary POST requests.[](source:srv-body)

| Component / library | Used for | Why / caveat |
| --- | --- | --- |
| `FileReader.readAsDataURL()` | Browser PDF encoding | Converts selected PDF to base64 without multipart middleware like `multer`.[](source:pdf-upload) |
| `express.json({ limit: "50mb" })` | Receives base64 PDF JSON | UI label says `Max 25MB`; base64 adds ~33% overhead inside JSON. |
| `gemini-2.5-flash` (`inlineData`) | Direct PDF extraction & fallback tutor | Extracts the 16-field literature review schema straight from PDF bytes.[](source:srv-pdf) |
| Groq / OpenRouter `fetch()` | Primary PDF & research tutor Q&A | Gets extracted text plus chat history only; raw PDF attaches only on Gemini fallback.[](source:srv-tutor) |
| `generateMockPdfAnalysis()` & `generateMockTutorReply()` | Offline mock fallbacks | Keep PDF demo flows responsive when API keys are missing or fail. |

## Persistence, runtime config, and unused blueprint {#infra-stack}

All durable state lives on local disk under `saved_reports/`, managed synchronously with Node `fs` and `path`.[](source:srv-vite)

| Component / library | Used for | Why / caveat |
| --- | --- | --- |
| `express` 4 & `dotenv` | HTTP API server & `.env.local` loader | Listens on `0.0.0.0:3000`; serves Vite in dev or `dist/` in prod. |
| Node `fs` & `path` | Local file persistence | Writes `users_db.json`, `<id>.json`, `.md`, `_summary.md`, `.mp3`, `.pdf`, `_chat.json`. |
| `agent_engine/graph.py` | Unused Python blueprint | Defines `langgraph` `StateGraph` + `gTTS` (`speech_slice` undefined); never called.[](source:py-req) |

@callout level=note title="Uncommitted working-tree additions (not at HEAD)"
Seven staged files have uncommitted changes beyond `651dcb32`: `.env.example`, `index.html`, `server.ts`, `src/App.tsx`, `src/components/AuthPage.tsx`, `src/components/ReportViewer.tsx`, and `src/lib/firebase.ts`. Those edits add Google Identity Services (`accounts.google.com/gsi/client`, `/api/auth/config`, `/api/auth/google` verified via `oauth2.googleapis.com/tokeninfo`), comment out clearing `argus_auth_token` on load, and add `localStorage` report caching plus audio player fixes.

## Companion diagrams in this folder {#related-diagrams}

Open these sibling HTML files in the same directory for visual walkthroughs:

| Diagram file | What it shows |
| --- | --- |
| `system-architecture.html` | Full component map, trust boundaries, stage tools, and live runtime wiring. |
| `research-pipeline-flow.html` | Every guard, retry loop, fallback tier, and outcome for `GET /api/research/stream`. |
| `research-sse-sequence.html` | Live SSE event timeline and HTTP `206` WAV byte-range streaming. |
| `data-and-pdf-flow.html` | Payload lineage from PDF and tutor requests into `saved_reports/`. |
