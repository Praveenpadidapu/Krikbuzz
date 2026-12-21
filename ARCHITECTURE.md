# Krikbuzz Live — Architecture

## 1. System Overview

```mermaid
flowchart LR
    subgraph Client["Mobile-First Web Client (PWA)"]
        Web["Next.js App Router + Tailwind + sw.js"]
    end

    subgraph API["Always-On API & Realtime Server"]
        Express["Express REST API + Zod + JWT RBAC"]
        Hub["Native WebSocket Hub (/ws)"]
        Sim["Ball Simulator (demo, <=3s loop)"]
    end

    subgraph Data["Persistent & Fast State"]
        PG["PostgreSQL 16 (Prisma)"]
        Redis["Redis 7 (Sliding-Window Rate Limit)"]
    end

    subgraph AI["Guarded AI Services"]
        Gemini["Gemini Flash + Deterministic Fallbacks"]
    end

    Web -->|"REST /api/*"| Express
    Web <-->|"WSS /ws?matchId=id&since=seq"| Hub
    Sim -->|"recordDelivery()"| PG
    Express --> PG
    Express <--> Redis
    PG -->|"after commit"| Hub
    Hub -.->|"async fire-and-forget"| Gemini
    Express -.->|"moderation / grounded Q&A"| Gemini
```

---

## 2. Critical Design Flows

### 2.1 Zero-Loss Reconnect Replay (`since=<seq>`)
1. Client opens `/ws?matchId=demo&since=<lastSeq>`.
2. Hub registers the socket in **`buffering`** mode *before* querying the database.
3. Hub queries PostgreSQL for all balls with `seq > lastSeq ORDER BY seq ASC` and sends them in order.
4. Hub flushes any live balls buffered during the DB query whose `seq > lastSentSeq` (ascending, deduplicated).
5. Hub transitions the socket to **`live`** mode.
6. The client also tracks `seenSeqsRef` to deduplicate as defense-in-depth.

### 2.2 Non-Blocking AI Commentary
- Every ball commits to PostgreSQL and fans out immediately via `wsHub.broadcastBall(...)` with JSON pre-serialized **once per match broadcast**.
- Commentary generation runs asynchronously afterward via `void generateAndBroadcastCommentary(ball)`, updating PostgreSQL and sending a lightweight `{ type: "commentary", matchId, seq, commentary }` patch event.
- If Gemini is slow, rate-limited, or unconfigured, a deterministic factual line derived strictly from that ball's data is emitted instead.

### 2.3 Grounded "Ask the Match" (Anti-Hallucination)
1. **Out-of-scope gate:** Questions about weather, venue history, biographies, or future outcomes are refused immediately.
2. **Deterministic Fact Sheet:** Exact batting, bowling, over, wicket, and run-rate aggregates are computed directly from stored balls in PostgreSQL.
3. **Scoped prompt + numeric guard:** When Gemini is enabled, it receives only the JSON fact sheet. Before returning the answer, `responseNumbersGrounded()` verifies every numeric token appears in the source fact sheet; otherwise the deterministic answer is returned.

---

## 3. Data Model (Prisma / PostgreSQL)

| Table | Key Fields | Key Constraints |
|---|---|---|
| `users` | `id`, `email`, `password_hash`, `name`, `role` (`fan` \| `admin`) | `UNIQUE(email)` |
| `matches` | `id`, `title`, `team_a`, `team_b`, `status`, `innings`, `overs_limit`, `last_seq`, `cycle` | PK `id` |
| `balls` | `match_id`, `seq`, `innings`, `over_number`, `ball_in_over`, `batter`, `bowler`, `runs_batter`, `runs_extras`, `total_runs`, `extra_type`, `is_legal`, `is_wicket`, `commentary`, `score_runs`, `score_wickets`, `score_legal_balls` | `UNIQUE(match_id, seq)` |
| `predictions` | `match_id`, `user_id`, `innings`, `over_number`, `bucket`, `actual_runs`, `points_awarded`, `scored_at` | `UNIQUE(match_id, user_id, innings, over_number)` |
| `chat_messages` | `id`, `match_id`, `user_id`, `user_name`, `text`, `created_at` | `INDEX(match_id, created_at)` |
| `match_summaries` | `match_id`, `innings`, `highlights_json` | `UNIQUE(match_id, innings)` |

---

## 4. Key Trade-offs

- **Native `ws` vs Socket.IO:** Native WebSockets match the exact `/ws?matchId=<id>&since=<seq>` contract with minimal framing overhead and work with any standard WS client.
- **PostgreSQL vs MongoDB:** Relational ACID transactions guarantee gap-free `seq` increments, race-safe unique prediction constraints, and exact SQL/ball aggregations.
- **Rate limit before AI moderation:** Protects Gemini API quota from abuse floods; abusive messages still return `422` and are never stored or broadcast.
- **Pre-serialized broadcasts:** Each ball payload is serialized once and pushed to all open sockets in the room (34–35 ms across 50 concurrent clients).
- **Single-leader simulator:** Controlled by `RUN_SIMULATOR=true` so scaling to 2 instances never duplicates `demo` deliveries.

---

## 5. What Breaks First at 100,000 Fans?

| Bottleneck | Why It Breaks First | Mitigation |
|---|---|---|
| Single WS hub process | Socket memory, OS file descriptors, and single-thread fan-out CPU | Horizontal WS cluster + Redis Pub/Sub / NATS fan-out |
| Reconnect storm | Thousands reconnecting at once hammer Postgres with `seq > X` queries | Cache recent balls in Redis ring buffer + jittered client backoff |
| Database contention | Concurrent reads (leaderboard/replay) + chat writes saturate primary | Read replicas, PgBouncer pooling, cached scoreboard snapshots |
| LLM cost & rate limits | Per-fan requests hit quotas immediately | Commentary generated once per ball; cache Q&A responses by `(intent, lastSeq)` |
| Egress bandwidth | Broadcasting verbose JSON every 2–3s to 100k clients | Compact event payloads & edge/CDN caching for static/REST endpoints |
