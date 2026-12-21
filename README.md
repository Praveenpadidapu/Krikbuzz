# Krikbuzz Live

A mobile-first cricket match-centre prototype with WebSocket score updates and reconnect replay, a simulated demo match, delivery-derived scorecards, and grounded **"Ask the match"** Q&A. See [Current implementation and limitations](#current-implementation-and-limitations) before treating prototype data or feature status as production-ready.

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
In Windows PowerShell, use `Copy-Item .env.example .env`.
`GEMINI_API_KEY` enables provider-backed commentary and AI responses. Chat works without an AI key using local moderation rules; optionally set `MODERATION_API_KEY` or `OPENAI_API_KEY` to enable OpenAI moderation.
Before seeding, set a unique `SEED_ADMIN_PASSWORD` in `.env`; there is no built-in admin password. Set `SEED_FAN_PASSWORD` only if you also want a seeded fan account.

### 2. Start PostgreSQL & Redis
```bash
npm run db:up
```
> **Note:** Docker Postgres is mapped to host port **`5439`** by default to avoid conflicts with local Postgres services on `5432`/`5433`.

### 3. Run migrations & seed demo data and optional local test accounts

The seed requires `SEED_ADMIN_PASSWORD`. Set a unique local password in `.env` before running it. A fan test account is created only when `SEED_FAN_PASSWORD` is set.

```bash
npm run db:migrate
npm run db:seed
```

### 4. Start the API (with the shared `demo` simulator) and Web client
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
- `JWT_SECRET`, `JWT_EXPIRES_IN` — Signed, HttpOnly cookie session
- `RUN_SIMULATOR` — Enable the shared `demo` simulator on **one** API instance; a ball is emitted at least once every 3 seconds
- `GEMINI_API_KEY`, `GEMINI_MODEL` — LLM provider (defaults to `gemini-2.5-flash`)
- `MODERATION_API_KEY` or `OPENAI_API_KEY` — Optional OpenAI chat moderation; local rules remain active as fallback
- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` — Seed-created admin account; a password must be supplied and there is no built-in default
- `SEED_FAN_EMAIL`, `SEED_FAN_PASSWORD` — Optional seeded fan account, created only when its password is supplied
- `CORS_ORIGIN` — Allowed frontend origin(s)
- `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL` — Optional frontend overrides for deployment

---

## Admin Access and Test Logins

The seed script creates the local admin test account with `SEED_ADMIN_EMAIL` (default `admin@krikbuzz.live`) and the password you chose for `SEED_ADMIN_PASSWORD`. The test login is therefore:

| Test account | Email | Password |
|---|---|---|
| Admin | Value of `SEED_ADMIN_EMAIL` | Value you set for `SEED_ADMIN_PASSWORD` in `.env` |
| Fan (optional) | Value of `SEED_FAN_EMAIL` | Value you set for `SEED_FAN_PASSWORD` in `.env` |

No default account passwords are shipped. After running `npm run db:seed`, log in through the app with those local values. The fan account is created only if `SEED_FAN_PASSWORD` is set. Public `POST /api/auth/signup` always assigns the `fan` role server-side; the client cannot grant itself admin privileges.

Admins can open **More → Admin console**, or use the **Manage matches** and **Manage series** shortcuts on those pages. The console includes the overview, simulator and ball controls, match/series/team/player management, moderation, user roles and suspensions, prediction tools, AI settings, announcements, and audit history. Admin routes check the role on the server: unauthenticated calls return `401`, and fan calls return `403`.

---

## Current Implementation and Limitations

| ID | Feature | Status | Details |
|---|---|---|---|
| API auth | Available | Signup/login use bcrypt-hashed passwords and signed HttpOnly, SameSite cookies. Public signup assigns `fan`; API admin routes and the `/admin` page check the current database role. |
| Sequenced score feed | Available for the demo | Deliveries persist with increasing sequence numbers; scoreboard values count legal balls only. The shared server-side simulator emits deliveries randomly every 1–3 seconds (no more than 3 seconds between scheduled deliveries). Demo data is simulated, not real-world cricket. |
| WebSocket replay | Available | `/ws?matchId=<id>&since=<seq>` replays missed balls in ascending sequence before buffered live updates. |
| Scorecard | Available, delivery-derived | Both innings, batting and bowling figures, extras, fall of wickets, and chase figures are derived from stored balls. Sample fixture results and player data are illustrative. |
| Predictions | Available | Fans can predict an over bucket before the over starts; the API locks predictions at over start, scores completed overs, and serves the live leaderboard. |
| Fan chat | Available | Logged-in users can post; messages are stored and fanned out live. Local moderation works without a provider, OpenAI moderation is optional, and a per-user limiter allows one message per two seconds. |
| AI commentary / innings summaries | Available with limits | Commentary generation is asynchronous so it does not block delivery broadcast; provider-backed output requires `GEMINI_API_KEY`. |
| Ask the match | Available with limits | Deterministic answers use recorded ball data and decline unsupported questions; provider-backed responses require configuration. Voice input depends on browser Web Speech support and requires review before submission. |
| Matches and series | Available with sample data | Matches are grouped by live/upcoming/completed. Four illustrative series provide separate fixture lists and standings; completed matches expose both innings and results. |
| Favorites | Available | Authenticated fans can save matches, with favorites persisted to their account and optimistic UI updates. |
| Admin console | Available | Admins can view service metrics, control the shared simulator (1–3 second interval) and score manually, manage series/matches/teams/players, review flagged chat, search and suspend users, manage roles, inspect/reset prediction leaderboards, toggle AI features, publish fan announcements, and review audited writes. Admin shortcuts appear on Matches and Series; all management endpoints enforce admin role server-side. |
| Home dashboard | Available | Home shows live/today/upcoming/completed counts, favorites and prediction stats when signed in, a leading scorer, active series, recent events, and an over-runs chart. Data merges by polling without replacing the page. |
| Mobile interface | Available | Responsive Home, Matches, Series, Ask AI, More, match-centre and admin views use a calm black/white/orange palette, compact controls, safe-area navigation, and no global live-match strip. Empty/error states and keyboard focus indicators are included. |
| PWA | Shell only | A web manifest, icon, and service worker are present. The worker caches the app shell and GET responses; this is not a complete offline scorecard, background sync, or push-notification implementation. |

Remaining gaps include external/live match ingestion, verified official fixture data, provider-independent voice input, push alerts, and production deployment validation. Seeded fixtures and results are illustrative; do not present them as official cricket data.

---

## Required API & WebSocket Contract

- `GET /api/health` → `{ "status": "ok" }`
- `GET /api/dashboard` — public match summary with personalized favorites/prediction data when signed in
- `GET /api/announcement` — current fan announcement, if any
- `POST /api/auth/signup` `{ email, password, name }` → `{ user }` and sets an HttpOnly session cookie
- `POST /api/auth/login` `{ email, password }` → `{ user }` and sets an HttpOnly session cookie
- `POST /api/auth/logout` — clears the session cookie
- `GET /api/auth/me` — current authenticated user and server-assigned role
- `GET /api/matches`
- `GET /api/series` and `GET /api/series/:id` — series, fixtures, and standings
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls: [...] }`
- `WS /ws?matchId=<id>&since=<seq>` — `"type": "ball"`, strictly increasing integer `"seq"`
- `GET /api/matches/:id/scorecard` — both innings and delivery-derived scorecard data
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }`
- `GET /api/matches/:id/leaderboard`
- `GET /api/favorites`, `POST /api/favorites`, `DELETE /api/favorites` — authenticated account favorites
- `GET /api/matches/:id/chat` and `POST /api/matches/:id/chat` `{ text }` (`401` unauthenticated, `429` rate limit, `422` moderation)
- `POST /api/matches/:id/ask` `{ question }` → `{ answer }`
- `/api/admin/*` — admin-only management routes (401 unauthenticated, 403 non-admin), including `/dashboard`, `/settings`, `/simulator/{start,pause,stop}`, moderation flags, user suspension, and prediction leaderboard reset

---

## Verification

```bash
npm run test:api
npm run typecheck:api
npm run typecheck:web
npm run build:web
```

The API unit tests and API/web type-checks are the primary local checks. A production web build should not be run alongside the active Next.js dev server because both use the same `.next` directory.

The optional script:

```bash
node tests/ws-load-test.mjs
```

opens a configurable number of WebSocket clients and measures delivery of one controlled ball. It is not a sustained, reconnect, or multi-over load test; no performance result is claimed here.

---

## AI Usage Log

| Tool / Model | Purpose | Where Used | Verification |
|---|---|---|---|
| Gemini API (optional) | Provider-backed one-line commentary, grounded Ask the match answers, and completed-innings highlights | `apps/api/src/services/aiCommentary.ts`, `apps/api/src/services/askMatch.ts`, `apps/api/src/services/inningsSummary.ts` | Requires `GEMINI_API_KEY`; commentary and summaries fall back to deterministic output, Ask the match falls back to stored-data answers, and ungrounded answer numbers are rejected. |
| OpenAI moderation (optional) | Additional chat-content moderation | `apps/api/src/services/moderation.ts` | Uses `MODERATION_API_KEY` or `OPENAI_API_KEY`; local rules always run first and remain the fallback when the key is absent or the provider fails. |
