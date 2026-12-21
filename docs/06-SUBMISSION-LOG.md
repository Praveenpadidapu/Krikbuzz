# Krikbuzz Live — Submission Log & Tracking Sheet

> **Purpose:** Record every step, decision, test login, AI usage entry, and daily commit precisely as you build. Copy the completed summaries into the root `README.md` on Day 5.

---

## 1. Final Pre-Submission Checklist

- [x] Public GitHub repository URL added below
- [ ] Commits spread across **all 5 days** (Day 1 – Day 5)
- [ ] Zero secrets / API keys / passwords in repo or Git history
- [ ] Live frontend & API URLs work in a fresh **incognito window**
- [ ] `demo` match is always live (≥ 1 ball every 3 seconds, looping forever)
- [ ] 50 concurrent WebSocket client test passed (< 1 second delivery)
- [ ] Reconnect replay (`since=<seq>`) passed with zero missed/duplicate balls
- [ ] Root `README.md` includes: setup, `.env.example`, test logins, feature status, AI usage log
- [ ] Root `ARCHITECTURE.md` includes: diagram, data model, trade-offs, scaling analysis
- [ ] Exact required endpoint paths & JSON field names verified

**Repo URL:** https://github.com/Praveenpadidapu/Krikbuzz  
**Live Frontend URL:** `_TBD_`  
**Live API / WSS URL:** `_TBD_`  

---

## 2. Feature Status Matrix

| ID | Feature | Status | Verification Evidence | Notes |
|---|---|---|---|---|
| M1 | Auth & roles (`fan` / `admin`) | Complete (local) | Login/signup + `/simulate` RBAC (`401`/`403`) verified | `signup` forces `fan` |
| M2 | Sequenced live feed & exact scoreboard | Complete (local) | 5/5 Vitest unit tests + live wide/wicket/overs verified | `demo` simulator runs ≤ 3s, loops forever |
| M3 | WS fan-out (<1s, 50 clients) & replay | Complete | 50/50 clients received ball in **p50 34ms / max 35ms** + replay verified | Pre-serialized broadcast + replay handoff |
| M4 | Predictions (lock, unique, 10/3/0) & leaderboard | Complete (local) | 2/2 Vitest + live lock/dup/scoring (10 & 3 pts) verified | DB unique constraint + `onOverCompleted` hook |
| M5 | Fan chat, rate limit (5/10s), AI moderation (`422`) | Complete (local) | 3/3 Vitest + live Redis `[5x201, 429]` & `422` verified | Rate limit runs before LLM to prevent quota spam |
| M6a | Non-blocking AI commentary per ball | Complete (local) | WS order `['ball', 'commentary']` verified | Gemini Flash + factual fallback, never blocks feed |
| M6b | Grounded "Ask the match" with guardrails | Complete (local) | 3/3 Vitest + live top scorer & refusal verified | Fact-sheet builder + numeric grounding check |
| M7 | Mobile-first UI, states, keyboard & ARIA | Complete (local) | `next build` clean (6.9 kB initial route) | Tabbed mobile UI + 3-col desktop command centre |
| G1 | 2-instance WS hub with Redis Pub/Sub | Planned | — | — |
| G2 | AI innings summary (3 highlights) | Complete | Service + `GET /api/matches/:id/summary` wired to `inningsCompleted` | Gemini Flash + deterministic fallback |
| B1 | Offline PWA scorecard (Bonus) | Complete | `manifest.json`, `sw.js`, last scoreboard cached in `localStorage` | `next build` clean |
| B2 | Voice "Ask the match" (Bonus) | Complete | Web Speech API mic button in `AskMatchPanel` | Falls back cleanly if unsupported |
| B3 | Push notifications for wickets (Bonus) | Optional | — | — |

---

## 3. Exact Contract Verification Table

| Endpoint / Protocol | Method | Verified? | Notes |
|---|---|---|---|
| `/api/health` | `GET` | [x] | Returns `{ "status": "ok" }` |
| `/api/auth/signup` | `POST` | [x] | `{email, password, name}` → `{token, user}`; forces `fan` |
| `/api/auth/login` | `POST` | [x] | `{email, password}` → `{token, user}` |
| `/api/matches` | `GET` | [x] | Includes `demo` |
| `/api/matches/:id/balls?since=<seq>` | `GET` | [x] | `{ "balls": [...] }` ascending |
| `/ws?matchId=<id>&since=<seq>` | `WS` | [x] | `"type": "ball"`, increasing int `"seq"`; replay verified |
| `/api/matches/:id/predictions` | `POST` | [x] | `{innings, over, bucket}` — lock & duplicate `409` verified |
| `/api/matches/:id/leaderboard` | `GET` | [x] | Ranked fan scores (`10`/`3`/`0` verified) |
| `/api/matches/:id/chat` | `POST` | [x] | `{text}` — Redis `429` rate limit & `422` moderation verified |
| `/api/matches/:id/ask` | `POST` | [x] | `{question}` → `{ "answer": "..." }` grounded & refusal verified |
| `/api/matches/:id/simulate` | `POST` | [x] | Admin only (`401` unauth, `403` fan, `201` admin verified) |

---

## 4. Test Logins Registry (Update on Day 1)

| Role | Email | Password | Seeded By |
|---|---|---|---|
| `admin` | `admin@krikbuzz.live` | `Admin@12345` *(dev default via `SEED_ADMIN_PASSWORD`)* | `apps/api/prisma/seed.ts` |
| `fan` | `fan@krikbuzz.live` | `Fan@12345` *(dev default via `SEED_FAN_PASSWORD`)* | `apps/api/prisma/seed.ts` |

---

## 5. AI Usage Log (Required for Submission README)

Record every time an AI coding assistant or LLM API is used during development:

| Date | Tool / Model | Purpose | Area / Files | Human Verification Done |
|---|---|---|---|---|
| 2026-12-21 | Antigravity (Gemini) | Requirements breakdown, stack ADR, architecture blueprint, runbook, 5-day schedule | `docs/*.md` | Reviewed against exact problem statement & contract |
| _TBD_ | _e.g. Gemini API_ | _Runtime commentary / moderation / Q&A_ | _apps/api/src/ai/_ | _Guardrail tests passed_ |

---

## 6. Daily Build & Commit Log

### Day 1 — Foundations, Auth & Data Model
- **Date:** `2026-12-21`
- **Completed:**
  - Verified public repo `Praveenpadidapu/Krikbuzz`, initialized local git, pushed planning docs (`1eb968d`)
  - Added Docker Compose (Postgres 16 on port `5439` to avoid local `5432`/`5433` conflicts + Redis 7 on `6379`)
  - Scaffolded `apps/api` (Express + TypeScript + Zod + Prisma 6)
  - Applied initial migration `20261221125509_init` and seeded `demo` match, `admin`, and `fan` accounts
  - Smoke-tested `/api/health`, `/api/auth/login`, `/api/auth/signup` (role forced to `fan`), `/api/matches`, and `/api/matches/demo/balls?since=0`
- **Issues / Decisions:** Remapped Docker Postgres host port to `5439` because `5432` and `5433` were already bound locally.

### Day 2 — Ball Simulator, Scoreboard & WS Hub
- **Date:** `2026-12-21` *(scheduled to push to GitHub after 4 hours)*
- **Completed:**
  - Installed `ws`, `@types/ws`, and `vitest` in `apps/api`
  - Built pure scoreboard engine (`isLegalDelivery`, `formatOvers`, `calculateRunRate`, `getNextBallPosition`, `buildScoreboardSummary`) with 5/5 passing unit tests
  - Built transactional `ballWriter.ts` with atomic `seq` increment, innings/cycle rollover, and `onOverCompleted` hook
  - Built realistic always-live `demo` ball simulator (`RUN_SIMULATOR=true`, `SIMULATOR_INTERVAL_MS=2500`)
  - Built admin-only `POST /api/matches/:id/simulate` (`401`/`403`/`201` verified)
  - Built native `/ws?matchId=<id>&since=<seq>` hub with buffering → DB replay → deduplicated flush → live handoff (pre-serialized JSON once per broadcast)
  - Verified live end-to-end: `11/1 in 0.3` (wide + wicket math), replay `[5, 6]`, live ball `7` in `10ms`
- **Issues / Decisions:** Excluded `src/**/__tests__/**` from `tsconfig.json` build and added `vitest.config.ts` so compiled JS tests aren't executed by Vitest.

### Day 3 — Predictions, Leaderboard & Moderated Chat
- **Date:** `2026-12-21`
- **Completed:**
  - Installed `ioredis` and added lazy Redis client with in-memory fallback (`src/lib/redis.ts`)
  - Built predictions engine (`runsToBucket`, `scorePrediction` 10/3/0, `getLeaderboard`, `scoreOverPredictions`) + `onOverCompleted` hook
  - Built `POST /api/matches/:id/predictions` (locking + `P2002` duplicate protection `409`), `GET /predictions/me`, and `GET /leaderboard`
  - Built Redis sliding-window rate limiter (`5 msgs / 10 s` → `429`) with in-memory fallback
  - Built layered moderation (`local_rule` + Gemini Flash classifier → `422`) that never stores/broadcasts blocked messages
  - Built `GET` & `POST /api/matches/:id/chat` with live WS `"type": "chat"` broadcast
  - Verified: 10/10 Vitest unit tests + live lock, duplicate, 10/3 scoring, `422` moderation, and `[201x5, 429]` rate limit
- **Issues / Decisions:** Rate limiting intentionally runs before AI moderation so abusive spam cannot exhaust Gemini API quota.

### Day 4 — AI Features, Mobile UI & G1/G2
- **Date:** `2026-12-21`
- **Completed:**
  - Built non-blocking `aiCommentary.ts` (Gemini Flash + strict ball-only fallback) emitting WS `"type": "commentary"` *after* `"type": "ball"`
  - Built deterministic `matchFacts.ts` + grounded `askMatch.ts` (refuses out-of-scope questions + numeric grounding guard) and `POST /api/matches/:id/ask`
  - Scaffolded `apps/web` (Next.js App Router + React 19 + TypeScript + Tailwind CSS)
  - Built auto-reconnecting `useMatchSocket` hook (`since=<lastSeq>` + client deduplication)
  - Built accessible mobile-first UI: `ScoreboardHeader` (`aria-live`), `BallFeed`, `PredictionsPanel`, `ChatPanel`, `AskMatchPanel`, `AuthModal`
  - Verified: **13/13** API Vitest unit tests, `next build` passed, live `['ball', 'commentary']` + Ask top scorer + refusal verified
- **Issues / Decisions:** Noted Next.js `15.2.4` security advisory (CVE-2025-66478) to patch during Phase 5 hardening before deployment.

### Day 5 — Testing, Bonus, Deployment & Final Audit
- **Date:** `2026-12-21`
- **Completed:**
  - Added `tests/ws-load-test.mjs` and verified **50/50 concurrent WebSocket clients** receiving live balls in **p50 34ms / p95 35ms / max 35ms** (`< 1000ms`)
  - Added **G2** (`inningsSummary.ts` + `GET /api/matches/:id/summary`)
  - Added **Bonus B1** (PWA `manifest.json`, `sw.js`, offline score cache) and **Bonus B2** (Voice "Ask the match" mic button)
  - Wrote root `README.md` and `ARCHITECTURE.md` with diagrams, data model, trade-offs, test logins, AI usage log, and real metrics
  - Removed `apps/web/tsconfig.tsbuildinfo` from git tracking and added `*.tsbuildinfo` to `.gitignore`
- **50-Client WS Test Result:** `{"clients":50,"received":50,"p50Ms":34,"p95Ms":35,"maxMs":35,"passedUnder1s":true}`
- **Incognito Live Check:** `_Run after deploying to Vercel + Railway/Render_`

---

## 7. Walkthrough Q&A Cheat Sheet (Fill in Final Metrics Before Demo)

1. **How does a reconnecting fan get missed balls?**
   - _Summarize exact buffering → DB query (`seq > since`) → deduplicated flush → live switch._
2. **How do you stop the AI from inventing stats?**
   - _Summarize SQL fact-sheet builder, strict prompt, refusal rule, and numeric verification._
3. **What breaks first at 100,000 fans?**
   - _Summarize single-node WS memory/serialization, reconnect thundering herd, DB contention, and LLM rate limits + mitigations._
