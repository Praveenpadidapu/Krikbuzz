# Krikbuzz Live

A mobile-first, real-time cricket match centre with WebSocket live scores, reliable `since=<seq>` reconnect replay, non-blocking AI commentary, over predictions & live leaderboard, AI-moderated fan chat, and grounded **"Ask the match"** Q&A.

---

## Quick Start (Local Development)

### Prerequisites
- Node.js `v20+` (verified on `v22.15.1`)
- Docker Desktop (for PostgreSQL 16 & Redis 7)

### 1. Install dependencies & configure env
```bash
npm install
cp .env.example .env
```
*(Add your own `GEMINI_API_KEY` to `.env` for live Gemini responses; without it, deterministic factual fallbacks keep every feature running safely.)*

### 2. Start PostgreSQL & Redis
```bash
npm run db:up
```
> **Note:** Docker Postgres is mapped to host port **`5439`** by default to avoid conflicts with local Postgres services on `5432`/`5433`.

### 3. Run migrations & seed test accounts
```bash
npm run db:migrate
npm run db:seed
```

### 4. Start the API (with always-live `demo` simulator) and Web client
In terminal 1:
```bash
npm run build:api
npm run dev:api
```
In terminal 2:
```bash
npm run dev:web
```
Open **`http://localhost:3000`** (API at `http://localhost:4000`, WebSocket at `ws://localhost:4000/ws?matchId=demo&since=0`).

---

## Environment Variables (`.env.example`)

See [.env.example](.env.example) for all configuration keys:
- `DATABASE_URL` — PostgreSQL connection string
- `REDIS_URL` — Redis connection string (rate limiting & optional multi-instance scaling)
- `JWT_SECRET`, `JWT_EXPIRES_IN` — Bearer token signing
- `RUN_SIMULATOR`, `SIMULATOR_INTERVAL_MS` — Enable `demo` match simulator on **one** leader instance (`<= 3000ms`)
- `GEMINI_API_KEY`, `GEMINI_MODEL` — LLM provider (defaults to `gemini-2.5-flash`)
- `CORS_ORIGIN` — Allowed frontend origin(s)
- `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL` — Optional frontend overrides for deployment

---

## Test Logins (Seeded by `apps/api/prisma/seed.ts`)

| Role | Email | Password |
|---|---|---|
| `admin` | `admin@krikbuzz.live` | `Admin@12345` |
| `fan` | `fan@krikbuzz.live` | `Fan@12345` |

> Public `POST /api/auth/signup` always assigns the `fan` role server-side (ignoring any client-supplied role).

---

## Feature Status

| ID | Feature | Status | Details |
|---|---|---|---|
| M1 | Auth & roles (`fan` / `admin`) | Complete | bcryptjs + JWT Bearer tokens; `signup` forces `fan`; `/simulate` enforces `401`/`403` |
| M2 | Sequenced live feed & scoreboard | Complete | Atomic `seq`, legal balls only (wides/no-balls excluded), `X.Y` overs, safe run rate, infinite `demo` loop |
| M3 | Realtime WS hub & reconnect replay | Complete | Native `/ws?matchId=<id>&since=<seq>`, buffering → DB replay → deduped flush → live |
| M4 | Predictions & live leaderboard | Complete | `0-5`, `6-10`, `11+`, locked when over starts, DB unique constraint, 10/3/0 scoring, live WS push |
| M5 | Fan chat, rate limit & moderation | Complete | Realtime WS chat, Redis sliding window (`5 / 10s` → `429`), AI + rule moderation (`422`) |
| M6a | Non-blocking AI commentary | Complete | Generated asynchronously *after* ball broadcast; WS `"type": "commentary"` patch |
| M6b | Grounded "Ask the match" | Complete | Deterministic SQL/ball fact sheet, out-of-scope refusal, numeric grounding guard |
| M7 | Mobile-first UI & accessibility | Complete | Responsive 4-tab mobile / 3-col desktop, loading/empty/error states, `aria-live`, keyboard ESC |
| G2 | AI innings summary (3 highlights) | Complete | Async summary persisted on innings completion; `GET /api/matches/:id/summary` |
| Bonus | Offline PWA scorecard | Complete | `manifest.json`, `sw.js`, cached last known score snapshot |
| Bonus | Voice "Ask the match" | Complete | Web Speech API microphone button in `AskMatchPanel` |

---

## Required API & WebSocket Contract

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` `{ email, password, name }` → `{ token, user }`
- `POST /api/auth/login` `{ email, password }` → `{ token, user }`
- `GET /api/matches`
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls: [...] }`
- `WS /ws?matchId=<id>&since=<seq>` — `"type": "ball"`, strictly increasing integer `"seq"`
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }`
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` `{ text }` (`429` rate limit, `422` moderation)
- `POST /api/matches/:id/ask` `{ question }` → `{ answer }`
- `POST /api/matches/:id/simulate` (**admin only**)

---

## Verification & Load Test Results

```bash
npm run test:api       # 13/13 Vitest unit tests (4 suites)
npm run build:api      # Clean TypeScript build
npm run build:web      # Clean Next.js production build
node tests/ws-load-test.mjs
```

**50-Client Concurrent WebSocket Test (`tests/ws-load-test.mjs`):**
- Connected: **50 / 50**
- Delivered: **50 / 50**
- `p50`: **`34 ms`** | `p95`: **`35 ms`** | `max`: **`35 ms`** (target: `< 1000 ms`)

---

## AI Usage Log

| Tool / Model | Purpose | Where Used | Verification |
|---|---|---|---|
| Antigravity (Gemini) | Planning docs, architecture, implementation scaffolding, unit & E2E verification | `docs/`, `apps/api/`, `apps/web/`, `tests/` | Reviewed against contract, unit tests, live API/WS & load tests |
| Gemini Flash API (`gemini-2.5-flash`) | Runtime ball commentary, chat moderation, grounded Q&A, innings highlights | `apps/api/src/services/` | Deterministic fallbacks, `422` block tests, numeric grounding guard |
