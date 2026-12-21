# Krikbuzz Live — Implementation Procedure (Runbook)

> **Purpose:** Exact step-by-step execution order from empty folder to verified submission. Follow phases in order; do not start the next phase until the current phase's **Exit Criteria** pass.

---

## Phase 0 — Environment & Repo Setup (Day 1 Start)
1. Initialize Git repository in `c:\Krikbuzz` on branch `main`.
2. Create a public GitHub repository and link remote origin.
3. Add a `.gitignore` covering `node_modules`, `.env`, `.env.local`, build outputs, logs, and OS files.
4. Create `.env.example` files for both API and Web apps documenting every required variable **without real secrets**.
5. Verify local tools: Node.js LTS, npm/pnpm, PostgreSQL, Redis (or cloud dev URLs), and Gemini API key.
- **Exit Criteria:** Public repo live, initial docs commit pushed, zero secrets tracked.

---

## Phase 1 — Backend Skeleton, Database & Auth (M1)
1. Scaffold `apps/api` (Express + TypeScript + Zod + Prisma/Drizzle).
2. Implement `GET /api/health` → `{ "status": "ok" }`.
3. Define database schema for `users`, `matches`, `balls`, `predictions`, `chat_messages`, and `match_summaries`.
4. Run initial migration and create a seed script that inserts:
   - Demo match (`id: "demo"`)
   - One seeded `admin` account
   - One seeded `fan` account (for convenient testing & README)
5. Implement `POST /api/auth/signup` and `POST /api/auth/login` with password hashing and Bearer JWT tokens.
6. Implement auth middleware (`requireAuth`, `requireAdmin`).
7. Implement `GET /api/matches` and `GET /api/matches/:id/balls?since=<seq>`.
- **Exit Criteria:** Signup/login return tokens, `signup` always assigns role `fan`, health check passes, seeded `demo` match appears in `/api/matches`.

---

## Phase 2 — Scoreboard Engine, Ball Simulator & WebSocket Hub (M2 + M3)
1. Build pure, testable scoreboard calculation functions:
   - Legal vs illegal ball handling (wide, no-ball)
   - Overs notation (`X.Y`)
   - Run rate calculation
   - Over completion detection
   - Write unit tests for all edge cases first.
2. Build the transactional ball writer (locks match, increments `seq`, inserts ball, updates match snapshot).
3. Build the Ball Simulator for match `demo`:
   - Generates realistic cricket deliveries (dot, 1, 2, 3, 4, 6, wide, no-ball, wicket)
   - Emits at least **1 ball every 3 seconds**, loops cleanly when innings/match finishes
   - Controlled by `RUN_SIMULATOR=true` env flag (so G1 scaling never double-emits).
4. Implement admin-only `POST /api/matches/:id/simulate` (enforces `401`/`403`).
5. Implement native WebSocket hub at `/ws?matchId=<id>&since=<seq>`:
   - Maintain room map per `matchId`
   - Implement **Buffering → DB Replay → Deduplicated Flush → Live** handoff
   - Broadcast ball messages with `"type": "ball"` and integer `"seq"` within < 1 s.
6. Implement WebSocket client helper with automatic reconnect + backoff tracking `lastSeq`.
- **Exit Criteria:** Connect two WS clients; drop one for 10 seconds; reconnect with `since=<lastSeq>` and verify **every missed ball arrives in exact ascending order with zero duplicates**.

---

## Phase 3 — Predictions & Live Leaderboard (M4)
1. Implement `POST /api/matches/:id/predictions`:
   - Validates `bucket` ∈ `["0-5", "6-10", "11+"]`
   - Checks over is not yet started (locked once first ball of target over exists)
   - Enforces single prediction per fan per `(match, innings, over)` via DB unique constraint
2. Implement over-completion scoring hook:
   - Computes actual runs for the completed over
   - Awards `10` (exact), `3` (adjacent), or `0` (opposite) points
   - Broadcasts `"type": "leaderboard"` over WebSocket
3. Implement `GET /api/matches/:id/leaderboard`.
4. Add unit/integration tests for locking, duplicate rejection, and all bucket-scoring combinations.
- **Exit Criteria:** Duplicate prediction returns `409`; started-over prediction is rejected; leaderboard updates live when an over finishes.

---

## Phase 4 — Fan Chat, Rate Limiting & AI Moderation (M5)
1. Implement sliding-window rate limiter (**5 messages per 10 seconds** per user) using Redis (with clean in-memory fallback for single-node local dev).
2. Build AI moderation service via LLM provider adapter:
   - Flags abusive/toxic/hateful text
   - Returns clear reason if blocked
   - Has fast timeout + lightweight local keyword fallback so chat stays resilient
3. Implement `POST /api/matches/:id/chat`:
   - Require auth → Check rate limit (`429`) → Run moderation (`422` if blocked) → Save to DB → Broadcast `"type": "chat"` via WS.
4. Expose recent chat history endpoint for initial page load.
- **Exit Criteria:** 6th message within 10 s returns `429`; abusive message returns `422` and does **not** appear in DB or WS stream; clean messages appear in realtime.

---

## Phase 5 — AI Commentary & Grounded "Ask the Match" (M6)
1. Implement `generateCommentary(ball)` using only the ball's structured data:
   - Trigger **asynchronously after WS ball broadcast**
   - Update DB record and broadcast `"type": "commentary"` patch event
   - Deterministic fallback text if LLM times out or hits quota.
2. Build deterministic **Match Fact Sheet** builder from PostgreSQL:
   - Score, wickets, overs, run rate
   - Batter stats table (runs, balls, 4s, 6s, SR)
   - Bowler stats table (wickets, runs, legal balls, econ)
   - Recent balls & fall of wickets
3. Implement `POST /api/matches/:id/ask`:
   - Pass only the fact sheet + question to the LLM with strict anti-hallucination instructions
   - Refuse unanswerable/off-topic questions explicitly
   - Run numeric verification check before returning `{ "answer": "..." }`.
- **Exit Criteria:** Live feed stays < 1 s even if AI key is disabled; "who is the top scorer?" matches DB exactly; "what is the weather in Mumbai?" is cleanly refused.

---

## Phase 6 — Mobile-First Web Client & UX (M7)
1. Scaffold `apps/web` (Next.js App Router + TypeScript + Tailwind CSS).
2. Build clean mobile-first match centre layout:
   - Top live scoreboard header (runs/wickets, overs, run rate, connection badge: Live / Reconnecting / Catching up)
   - Auth modal/drawer (Login / Signup)
   - Tabbed mobile views (Feed / Predict / Chat / Ask) + responsive multi-column desktop layout
3. Implement all **loading, empty, and error states**.
4. Implement **keyboard navigation & screen-reader basics**: semantic headings, button labels, focus rings, polite `aria-live` score updates.
- **Exit Criteria:** Usable at 375px phone width with zero horizontal overflow; all interactive flows work end-to-end against local API + WS.

---

## Phase 7 — Good-to-Have & Bonus Features
- **G1:** Add Redis Pub/Sub adapter to WS Hub; test running **2 API instances** locally where Instance 1 runs the simulator and Instance 2's connected clients still receive every ball.
- **G2:** Trigger async **AI innings summary (3 highlights)** at innings end and display in UI.
- **Bonus (select 1–2):**
  - Offline-ready **PWA** (manifest + service worker caching last scoreboard snapshot)
  - **Voice "Ask the match"** (Web Speech API mic button)
  - Web Push notifications for wickets (optional stretch)

---

## Phase 8 — Verification, Deployment & Submission Audit (Day 5)
1. Run full **unit + contract test suite** verifying every required endpoint & status code.
2. Run **50-client concurrent WebSocket test** against the live link measuring:
   - Ball delivery latency for all 50 clients (target: **100% under 1 second**)
   - Reconnect replay accuracy with `since=<seq>`.
3. Deploy:
   - Postgres + Redis + API/WS (always-on host, `RUN_SIMULATOR=true`)
   - Next.js Web Client (Vercel with production API & WSS env vars)
4. Verify live app in a **fresh incognito window** (signup, live updates, prediction, chat, ask, reconnect).
5. Finalize root `README.md` (setup, `.env.example`, test logins, feature status, AI usage log) and `ARCHITECTURE.md` (diagrams, data model, trade-offs).
6. Run secret scan across Git history before submitting.
- **Exit Criteria:** All items in `docs/06-SUBMISSION-LOG.md` checked off.

---

## Git Commit Discipline (Required Across 5 Days)

- Make **small, focused commits daily** (Day 1 through Day 5) with clear prefixes (`docs:`, `feat:`, `fix:`, `test:`, `chore:`).
- Update `docs/06-SUBMISSION-LOG.md` at the end of each day so submission notes and AI usage log stay accurate.
- **Never** commit `.env`, API keys, JWT secrets, or database passwords. If a secret is ever committed accidentally, rotate it immediately and clean history before submission.
