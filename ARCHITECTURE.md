# Krikbuzz Live — Architecture

## 1. System Overview

Krikbuzz Live is a Next.js web client backed by an Express API. PostgreSQL is the source of truth for users, matches, deliveries, and product data. A shared server-side simulator and the admin scoring controls use the same delivery-writing path.

```mermaid
flowchart LR
    Fan["Fan"] --> Web
    Admin["Admin"] --> Web

    subgraph Client["Next.js Web Client"]
        Web["Mobile-first UI / PWA"]
        WebState["Polling merge + match state"]
        Web <--> WebState
    end

    subgraph API["Express API and Realtime Server"]
        Routes["REST routes + Zod validation"]
        Auth["JWT cookie authentication + role guards"]
        Scoring["Transactional delivery writer"]
        Simulator["Single shared simulator (1–3 s)"]
        AdminOps["Admin management + audit"]
        Hub["Native WebSocket hub (/ws)"]
        Ask["Ask the match"]
        Commentary["Async commentary / innings summaries"]
        Moderation["Local chat rules"]
    end

    subgraph Storage["Persistence and Rate Limiting"]
        PG[("PostgreSQL / Prisma")]
        Redis[("Redis sliding-window limiter")]
        MemoryLimiter["In-memory limiter fallback"]
    end

    Gemini["Gemini API (optional)"]
    OpenAI["OpenAI moderation (optional)"]

    Web -->|"REST /api/*"| Routes
    Web <-->|"WS /ws?matchId=<id>&since=<seq>"| Hub
    Routes --> Auth
    Routes --> PG
    Routes <--> Redis
    Redis -. "unavailable" .-> MemoryLimiter
    Simulator --> Scoring
    AdminOps --> Scoring
    Scoring -->|"transaction"| PG
    Scoring -->|"after commit"| Hub
    Scoring -. "fire-and-forget" .-> Commentary
    Commentary -. "ball facts only" .-> Gemini
    Ask -->|"stored match facts"| PG
    Ask -. "optional grounded generation" .-> Gemini
    Moderation -. "optional provider check" .-> OpenAI
    Routes --> AdminOps
```

### Runtime boundaries

- **Web client:** Home dashboard, match centre, Matches, Series, Ask AI, More, and admin console. Live match updates are merged into existing client state; the dashboard uses polling.
- **API:** Express REST endpoints, authentication, validation, match operations, the WebSocket hub, and one shared simulator process.
- **Database:** PostgreSQL via Prisma. Persisted deliveries and match state are authoritative.
- **Rate limiting:** Redis sliding windows when available; the API falls back to process-local memory limits.
- **Optional AI providers:** Gemini is used for commentary, innings highlights, and Ask the match. OpenAI is used only for optional chat moderation; local moderation rules always run.

## 2. Critical Flows

### 2.1 Authentication and admin authorization

1. Signup validates input, hashes the password, and assigns the `fan` role on the server.
2. Login creates a signed session in an HttpOnly, SameSite cookie.
3. Admin accounts are provisioned through the seed process; `SEED_ADMIN_PASSWORD` must be supplied locally.
4. The `/admin` page checks the authenticated user role, and admin API routes enforce the role independently. Unauthenticated admin requests return `401`; authenticated fans receive `403`.
5. Admin mutations are recorded in `audit_log`.

### 2.2 Ball writing and realtime delivery

1. The shared simulator (when enabled) or an authorized admin submits a delivery to the same scoring service.
2. A database transaction writes the delivery, assigns the next per-match `seq`, and updates innings and scoreboard state.
3. After commit, the WebSocket hub broadcasts the ball to clients subscribed to that match.
4. The simulator schedules deliveries randomly between 1 and 3 seconds; configure `RUN_SIMULATOR=true` on only one API instance.
5. `cycle` is an internal full-match simulation counter. It increments after the second innings completes so later simulated cycles do not mix innings, summaries, or predictions with prior cycles.

### 2.3 Reconnect replay (`since=<seq>`)

1. A client opens `/ws?matchId=demo&since=<lastSeq>`.
2. The hub registers the socket in buffering mode before querying PostgreSQL.
3. It reads balls with a greater `seq` in ascending order and sends them to the client.
4. It flushes any live events buffered during replay, deduplicating by sequence, then switches the socket to live mode.
5. The client also deduplicates received sequence numbers.

### 2.4 AI and chat safeguards

- **Commentary:** The ball is committed and broadcast before commentary generation starts. Gemini receives only that delivery's facts. Missing keys, timeouts, and provider errors use deterministic commentary.
- **Ask the match:** The API derives a fact sheet from stored match data. Gemini, when configured, receives only those facts; unsupported questions and answers containing ungrounded numbers fall back to deterministic responses.
- **Chat moderation:** Local length, link, spam, and abuse rules always run. If enabled and configured, OpenAI moderation is an additional check; provider errors fall back to local rules.

## 3. Data Model

| Model / table | Responsibility and important constraints |
|---|---|
| `User` / `users` | Email, password hash, role (`fan` or `admin`), suspension and chat mute/ban state. Email is unique; signup defaults to `fan`. |
| `Series` / `series` | Tournament name, season, format, dates, status, and team names. A series has matches and points-table rows. |
| `Match` / `matches` | Teams, series, venue, scheduled time, status, result, innings, `lastSeq`, and `cycle`. A match owns its balls, summaries, predictions, chat, favorites, and moderation flags. |
| `InningsState` / `innings_states` | Current batting pair, bowler, rotation indexes, and completion state. Unique by `(matchId, cycle, innings)`. |
| `Ball` / `balls` | Immutable delivery facts and running score snapshot. Unique by `(matchId, seq)`; indexed by `(matchId, cycle, innings, overNumber)`. |
| `Prediction` / `predictions` | Fan's over-runs bucket and scoring result. Unique by `(matchId, userId, cycle, innings, overNumber)`. |
| `ChatMessage` / `chat_messages` | Persisted match chat tied to a user and match; indexed by match and creation time. |
| `Favorite` / `favorites` | User-to-match favorites. Unique by `(userId, matchId)`; user and match deletion cascades. |
| `PointsTableEntry` / `points_table_entries` | Played/won/lost/tied/no-result, points, and net run rate per series team. Unique by `(seriesId, teamName)`. |
| `Team`, `Player` / `teams`, `players` | Admin-managed teams and roster entries; a player's team is optional. |
| `MatchSummary` / `match_summaries` | Three innings highlights, unique by `(matchId, cycle, innings)`. |
| `ModerationFlag` / `moderation_flags` | Flagged chat text, source/reason, resolution state, and user/match references. |
| `AppSetting` / `app_settings` | Global simulator status/interval, AI feature switches, and fan announcement. Uses the `global` row. |
| `AuditLog` / `audit_log` | Admin id, action, entity, entity id, and timestamp. Admin deletion is restricted while audit records reference the admin. |

Series and matches are separate entities. Seeded fixtures and results are illustrative demo data, not official cricket feeds.

## 4. Design Trade-offs

- **PostgreSQL and Prisma:** Relational constraints and transactions fit match ownership, per-match sequence assignment, prediction uniqueness, auditability, and delivery-derived scorecards. The trade-off is that schema changes require migrations.
- **Native WebSockets:** The small `/ws?matchId=<id>&since=<seq>` contract supports ordered replay without Socket.IO protocol overhead. The application owns reconnect buffering and deduplication.
- **REST plus WebSockets:** REST provides snapshots and management actions; WebSockets carry match events. Dashboard polling is merged into existing state rather than replacing the page.
- **Redis with memory fallback:** Redis supports cross-process rate limits. The in-memory fallback keeps local chat available but is process-local and is not a distributed limit.
- **Single simulator instance:** One shared ticker avoids duplicate demo balls. `RUN_SIMULATOR=true` must not be enabled on multiple API instances; there is no distributed leader election.
- **Optional AI with deterministic fallbacks:** Provider calls are bounded by timeouts and can be disabled. This reduces outage impact and helps keep match facts grounded, at the cost of less expressive output when providers are unavailable.
- **Synthetic demo data:** Seeded series and matches make the product testable without an external score provider. They must not be represented as official or live-world fixtures.
- **PWA scope:** The manifest, icon, and service worker provide an app shell and basic caching, not complete offline match operation or push notifications.

## 5. Scaling Considerations

The current implementation is a prototype, not a validated 100,000-fan deployment. Likely pressure points and future options:

| Pressure point | Why it matters | Possible next step |
|---|---|---|
| One WebSocket process | Socket memory and fan-out CPU are bounded by one process. | Add a WS cluster and cross-instance pub/sub such as Redis Pub/Sub or NATS. |
| Reconnect bursts | Replay queries can create concentrated database reads. | Cache a bounded recent-ball window and add client reconnect jitter. |
| Database reads/writes | Scorecard, replay, prediction, and chat activity share PostgreSQL. | Add pooling, read replicas, and measured caching for derived views. |
| Provider quotas and latency | Optional AI calls have external quotas and response time. | Keep commentary asynchronous, cache safe repeat Q&A, and monitor provider budgets. |
| Bandwidth | Frequent live events multiply by the number of connected fans. | Measure payload size and egress, then compact event payloads if needed. |
