# Krikbuzz Live

Krikbuzz Live is a mobile-first real-time cricket match centre. It includes a
persisted ball-by-ball feed, live scoring, WebSocket reconnect replay, over
predictions, chat moderation, grounded match Q&A, AI commentary, an admin
console, series and match views, favorites, PWA shell caching, and wicket
browser notifications.

The included `demo` match is continuously simulated. Seeded matches, players,
series, standings, and results are illustrative demo data, not verified
official cricket data.

## Technology

- Frontend: Next.js 15, React 19, Tailwind CSS
- API: Node.js, Express, TypeScript, WebSocket (`ws`)
- Database: PostgreSQL 16 with Prisma
- Cache/pub-sub: Redis 7
- AI: Gemini-compatible commentary and Q&A; OpenAI-compatible moderation
- Package management: npm workspaces

## Repository layout

- `apps/web` - mobile-first Next.js frontend
- `apps/api` - Express API, WebSocket hub, simulator, and Prisma schema
- `apps/api/prisma` - migrations and demo seed
- `tests/ws-load-test.mjs` - 50-client WebSocket latency and replay check
- `docker-compose.yml` - local PostgreSQL and Redis services

## Local setup

### Prerequisites

- Node.js 20 or newer
- npm 10 or newer
- Docker Desktop

### 1. Install and configure

```powershell
npm install
Copy-Item .env.example .env
```

Set a unique `SEED_ADMIN_PASSWORD` and optional `SEED_FAN_PASSWORD` in `.env`.
The example values are for local development only. Do not commit real API keys
or production secrets.

### 2. Start infrastructure

```powershell
npm run db:up
docker compose ps
```

PostgreSQL is exposed on port `5439` and Redis on port `6379`.

### 3. Migrate and seed

```powershell
npm run db:migrate
npm run db:seed
```

### 4. Start the services

```powershell
npm run build:api
npm run dev:api
```

In a second terminal:

```powershell
npm run dev:web
```

- Web: `http://localhost:3000`
- API: `http://localhost:4000`
- API health: `http://localhost:4000/api/health`
- WebSocket: `ws://localhost:4000/ws?matchId=demo&since=0`

## Environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis cache, rate limiting, and cross-instance event pub/sub |
| `JWT_SECRET` | JWT signing secret; use at least 32 random characters |
| `JWT_EXPIRES_IN` | Session/JWT lifetime |
| `CORS_ORIGIN` | Comma-separated allowed browser origins |
| `RUN_SIMULATOR` | Set to `true` on exactly one API instance |
| `GEMINI_API_KEY` | Optional Gemini provider key |
| `GEMINI_MODEL` | Optional Gemini model name |
| `MODERATION_API_KEY` / `OPENAI_API_KEY` | Optional moderation provider key |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Seeded admin account |
| `SEED_FAN_EMAIL` / `SEED_FAN_PASSWORD` | Optional seeded fan account |
| `NEXT_PUBLIC_API_URL` | Public API base URL in the Next.js build |
| `NEXT_PUBLIC_WS_URL` | Public WebSocket base URL in the Next.js build |

## Authentication and roles

Public signup always creates a `fan`. An existing account or an admin-managed
role can create an `admin`; the client cannot grant itself that role.

Login and signup return:

```json
{
  "token": "<jwt>",
  "user": {
    "id": "...",
    "email": "...",
    "name": "...",
    "role": "fan"
  }
}
```

Protected requests accept `Authorization: Bearer <jwt>` or the HttpOnly session
cookie. Role checks read the current database role, not the role embedded only
in a token.

## API contract

- `GET /api/health` -> `{ "status": "ok" }`
- `POST /api/auth/signup` - `{ email, password, name }`
- `POST /api/auth/login` - `{ email, password }`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/matches`
- `GET /api/series`
- `GET /api/series/:id`
- `GET /api/matches/:id/balls?since=<seq>` -> `{ "balls": [...] }`
- `GET /api/matches/:id/scorecard`
- `POST /api/matches/:id/predictions`
- `GET /api/matches/:id/predictions/me`
- `GET /api/matches/:id/leaderboard`
- `GET /api/matches/:id/chat`
- `POST /api/matches/:id/chat` - `{ "text": "..." }`
- `POST /api/matches/:id/ask` - `{ "question": "..." }`
- `POST /api/matches/:id/simulate` - admin only
- `GET /api/admin/*` and `POST /api/admin/*` - admin only

## Real-time behavior

Every delivery is stored in one transaction with an increasing match sequence
number and a delivery-derived scoreboard snapshot. The WebSocket hub:

1. Adds a client to buffering mode before querying PostgreSQL.
2. Replays missed balls with `seq > since` in ascending order.
3. Flushes live balls received during replay.
4. Streams only newer, deduplicated live events.

With `REDIS_URL` configured, match events are published across API instances
through Redis. Run exactly one simulator instance to avoid duplicate deliveries.

## Predictions

Fans predict one of `0-5`, `6-10`, or `11+` for an over. The system prevents
duplicate submissions, locks predictions once a first ball is stored, and scores
completed overs exactly once:

- Exact bucket: 10 points
- Adjacent bucket: 3 points
- Opposite bucket: 0 points

## Chat

Chat requires authentication. It allows five messages per rolling 10-second
window per fan, stores accepted messages, and broadcasts them by WebSocket.

Local moderation blocks profane, threatening, abusive, spam, repeated-text,
excess-link, and overlong messages. OpenAI moderation is optional. Provider
failures fall back to the deterministic local rules.

## AI guardrails

Ball commentary is generated asynchronously after the committed ball is
broadcast, so it does not delay live delivery. Commentary and innings summaries
use only persisted ball facts and fall back to deterministic text.

"Ask the match" first computes grounded facts from persisted deliveries. An
optional Gemini response is accepted only if every numeric token is present in
the authoritative match facts. Unsupported questions receive a refusal rather
than a guessed answer.

## Bonus features

- Web Speech voice input for "Ask the match"
- Browser notification opt-in for wickets
- PWA shell, manifest, icon, and cached GET responses
- Redis pub/sub for multi-instance WebSocket event fan-out
- Delivery-derived scorecards and innings summaries

Wicket alerts require browser notification permission. Voice input depends on
browser support and HTTPS or localhost. The PWA is an offline shell/scorecard
cache; it is not background push, sync, or installable offline write support.

## Verification

```powershell
npm run test:api
npm run typecheck:api
npm run typecheck:web
npm run build:web
```

Run the API and web development servers before the WebSocket load test:

```powershell
node tests/ws-load-test.mjs
```

The load script can override `CLIENT_COUNT`, `API_BASE`, `WS_URL`, and
`MATCH_ID`. A healthy 50-client run verifies that every client receives the
controlled ball within one second.

Do not run `npm run build:web` while the Next.js development server is using
the same `.next` directory. Stop or separate the web build process when needed.

## Deployment prerequisites

Before deploying:

1. Provision managed PostgreSQL and Redis.
2. Run Prisma migrations against the production database.
3. Set a strong unique `JWT_SECRET`.
4. Set `SEED_ADMIN_PASSWORD` securely and run the seed only once.
5. Set `CORS_ORIGIN` to the deployed web origin.
6. Set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` at web build time.
7. Set `RUN_SIMULATOR=true` on exactly one API replica.
8. Configure HTTPS and WebSocket support on the API ingress.
9. Configure provider keys only in the deployment secret store.

The API and web app should be deployed as separate services. The API needs a
stable WebSocket-capable ingress and the frontend must use the API's public
HTTPS and WSS origins.
