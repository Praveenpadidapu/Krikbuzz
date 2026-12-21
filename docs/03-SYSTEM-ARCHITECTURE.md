# Krikbuzz Live — System Architecture & Data Model

> **Purpose:** Blueprint to guide implementation and later evolve into the root `ARCHITECTURE.md` required for submission.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Clients["Fans (Mobile & Desktop Browsers)"]
        Web["Next.js Web Client (PWA)"]
    end

    subgraph Edge["Realtime & API Layer"]
        LB["Load Balancer / Proxy (HTTPS + WSS)"]
        API1["API + WS Hub Instance 1"]
        API2["API + WS Hub Instance 2 (G1)"]
        Sim["Ball Simulator (leader only: demo match)"]
    end

    subgraph Data["State & Messaging"]
        PG["PostgreSQL (Source of Truth)"]
        Redis["Redis (Pub/Sub + Rate Limits)"]
    end

    subgraph AI["AI Services (Async / Guarded)"]
        LLM["Gemini / LLM Provider Adapter"]
    end

    Web -->|"REST /api/*"| LB
    Web <-->|"WSS /ws?matchId=id&since=seq"| LB
    LB --> API1
    LB --> API2
    Sim -->|"1 ball / <=3s"| API1
    API1 --> PG
    API2 --> PG
    API1 <--> Redis
    API2 <--> Redis
    API1 -.->|"async commentary / moderation / grounded Q&A"| LLM
    API2 -.->|"moderation / grounded Q&A"| LLM
```

### Core Architectural Principles
1. **PostgreSQL is the single source of truth.** Every ball, prediction, chat message, and user is durably written before broadcasting.
2. **Live feed never waits on AI.** Ball delivery commits and fans out immediately; commentary arrives asynchronously via a patch event.
3. **Replay before live.** Reconnecting clients receive missed balls from PostgreSQL in strict `seq` order before receiving live WebSocket events.
4. **Single simulator leader.** When running 2 instances (G1), only one instance enables `RUN_SIMULATOR=true` so `demo` balls are never duplicated.

---

## 2. Critical Flows

### 2.1 Live Ball Delivery + Non-Blocking AI Commentary

```mermaid
sequenceDiagram
    participant Sim as Ball Simulator
    participant API as API + Scoreboard Engine
    participant DB as PostgreSQL
    participant Pub as Redis Pub/Sub
    participant WS as WS Hub (All Instances)
    participant Fan as Connected Clients
    participant LLM as AI Provider (Async)

    Sim->>API: Generate next delivery (match: demo)
    API->>DB: TX: lock match, seq = lastSeq + 1, insert ball, update scoreboard
    DB-->>API: Committed ball (seq = N)
    API->>Pub: Publish event { type: "ball", seq: N, ... }
    Pub->>WS: Deliver to all subscribed match rooms
    WS-->>Fan: Send ball immediately (< 1s target)

    opt Over Completed
        API->>DB: Score pending predictions for over (10 / 3 / 0 pts)
        API->>Pub: Publish { type: "leaderboard", ... }
        Pub->>WS: Broadcast updated leaderboard
    end

    API-->>LLM: Async job: generate 1-line commentary from ball data only
    LLM-->>API: Commentary text (or fallback template on error)
    API->>DB: Update ball.commentary where seq = N
    API->>Pub: Publish { type: "commentary", seq: N, commentary }
    Pub->>WS: Patch ball commentary in UI
```

### 2.2 Reconnecting Fan Catch-Up (`since=<seq>`)

```mermaid
sequenceDiagram
    participant Fan as Reconnecting Client (lastSeq = 40)
    participant WS as WS Hub
    participant DB as PostgreSQL

    Fan->>WS: Connect /ws?matchId=demo&since=40
    Note over WS: 1. Put socket in BUFFERING state (capture live events)
    WS->>DB: Query balls WHERE matchId='demo' AND seq > 40 ORDER BY seq ASC
    DB-->>WS: Missed balls [41, 42, 43]
    WS-->>Fan: Send 41, 42, 43 in strict ascending order
    Note over WS: 2. Flush buffered live events with seq > 43 (deduplicated)
    WS-->>Fan: Send 44 (if it arrived during replay)
    Note over WS: 3. Switch socket to LIVE state
    WS-->>Fan: Stream 45, 46, ... in real time
```

> **Guarantee:** Zero missed balls and zero out-of-order deliveries during reconnect handoff. The client also ignores any ball with `seq <= lastSeenSeq` as defense-in-depth.

### 2.3 Fan Chat with Rate Limit & AI Moderation

```mermaid
sequenceDiagram
    participant Fan as Authenticated Client
    participant API as Chat Endpoint
    participant Redis as Redis Rate Limiter
    participant LLM as AI Moderator
    participant DB as PostgreSQL
    participant WS as WS Hub

    Fan->>API: POST /api/matches/:id/chat { text }
    API->>Redis: Check sliding window (5 msgs / 10 s per user)
    alt Limit exceeded
        API-->>Fan: HTTP 429 Too Many Requests
    end
    API->>LLM: Classify message safety (abusive / toxic?)
    alt Flagged abusive
        API-->>Fan: HTTP 422 Unprocessable Entity (blocked, not saved/broadcast)
    else Safe
        API->>DB: Insert chat message
        API->>WS: Publish { type: "chat", ... }
        API-->>Fan: HTTP 201 Created
    end
```

---

## 3. Data Model (Conceptual Schema)

| Table | Key Fields | Constraints & Indexes | Purpose |
|---|---|---|---|
| `users` | `id`, `email`, `password_hash`, `name`, `role` (`fan` \| `admin`), `created_at` | `UNIQUE(email)` | Authentication & RBAC |
| `matches` | `id` (e.g. `demo`), `title`, `team_a`, `team_b`, `status` (`live` \| `completed`), `innings`, `overs_limit`, `last_seq`, `cycle`, `created_at` | PK `id` | Match metadata & atomic sequence counter |
| `balls` | `id`, `match_id`, `seq`, `innings`, `over_number`, `ball_in_over`, `batter`, `bowler`, `runs_batter`, `runs_extras`, `total_runs`, `extra_type` (`none`\|`wide`\|`noball`\|`bye`\|`legbye`), `is_legal`, `is_wicket`, `wicket_type`, `commentary`, `score_runs`, `score_wickets`, `score_legal_balls`, `created_at` | `UNIQUE(match_id, seq)`, `INDEX(match_id, seq)` | Immutable delivery log, replay source, scorecard snapshot per ball |
| `predictions` | `id`, `match_id`, `user_id`, `innings`, `over_number`, `bucket` (`0-5`\|`6-10`\|`11+`), `actual_runs`, `points_awarded`, `scored_at`, `created_at` | `UNIQUE(match_id, user_id, innings, over_number)` | Guarantees 1 prediction per fan per over & fast scoring |
| `chat_messages` | `id`, `match_id`, `user_id`, `user_name`, `text`, `created_at` | `INDEX(match_id, created_at)` | Approved chat history only (blocked messages never stored) |
| `match_summaries` | `id`, `match_id`, `innings`, `highlights_json` (3 highlights), `created_at` | `UNIQUE(match_id, innings)` | G2: AI innings summary |

---

## 4. Cricket Scoreboard Math Rules

- **Legal delivery:** Any ball where `extra_type` is NOT `wide` and NOT `noball`.
- **Overs display:** `Math.floor(legalBalls / 6) + "." + (legalBalls % 6)`
  - Example: 0 legal balls = `0.0`, 6 legal balls = `1.0`, 10 legal balls = `1.4`.
- **Wide / No-ball:** Adds penalty run(s) to total runs, does **not** increment `legalBalls`.
- **Run rate:** If `legalBalls === 0`, return `0.00`; otherwise `(totalRuns / (legalBalls / 6))` rounded to 2 decimal places.
- **Over completion:** Triggered when `legalBalls % 6 === 0` after a legal delivery (or innings ends).
- **Prediction locking:** An over `K` is locked as soon as any ball with `over_number >= K` exists for that `(match_id, innings)`.
- **Prediction scoring:**
  - `0–5` → bucket `"0-5"`
  - `6–10` → bucket `"6-10"`
  - `11+` → bucket `"11+"`
  - Exact match = `10` points, adjacent bucket = `3` points, opposite = `0` points.

---

## 5. AI Grounding & Guardrails Strategy

### 5.1 Commentary (M6a)
- **Strict input:** Only structured facts from that single ball (over.ball, batter, bowler, runs, extra type, wicket, current score, required context).
- **Output constraint:** 1 crisp sentence (max ~22 words), no fabricated player histories, weather, or crowd figures.
- **Fallback:** If the LLM times out or fails, generate a deterministic factual line from the ball attributes so commentary never breaks.

### 5.2 "Ask the Match" (M6b)
1. **Deterministic Fact Sheet Builder:** Query PostgreSQL to compute exact numbers for the match:
   - Current score, wickets, overs, run rate
   - Top batters (runs, balls faced, strike rate, fours, sixes)
   - Top bowlers (wickets, runs conceded, legal balls, economy)
   - Last 6 balls & over-by-over totals
   - Wickets list with over/batter/bowler
2. **Scoped System Prompt:** Instruct the LLM to answer **only** using the provided JSON fact sheet, never estimate or extrapolate, and refuse any question whose answer is not present in the data.
3. **Out-of-Scope Refusal:** Questions about weather, venue history, off-field trivia, or future outcomes return a polite refusal explaining what the match data covers.
4. **Numeric Verification Guard:** Check numbers in the LLM response against the numbers present in the fact sheet. If an unexpected stat appears, fall back to a deterministic factual answer or refusal.

---

## 6. Scaling Analysis: What Breaks First at 100,000 Fans?

| Bottleneck | Why It Breaks First | Mitigation at Scale |
|---|---|---|
| **1. Single WS Hub process** | Holding 100k TLS WebSockets exceeds memory, file descriptor limits (`ulimit`), and single-thread JSON serialization CPU | Horizontal WS tier behind load balancer (10–20 nodes) + Redis Pub/Sub or NATS fan-out + pre-serialized JSON payload once per ball |
| **2. Reconnect storm ("thundering herd")** | After a network blip, tens of thousands reconnect at once and run `SELECT ... WHERE seq > X` | Cache recent balls (e.g., last 300 balls) in Redis sorted set / in-memory ring buffer; use randomized jitter on client reconnect backoff |
| **3. Database read/write contention** | Every chat message, prediction, and replay query hits one Postgres primary | Read replicas for leaderboards/history, Redis cache for scoreboard snapshots, connection pooling (PgBouncer), batch chat writes |
| **4. LLM API latency & cost** | Running commentary or moderation per fan request hits rate limits and costs spike | Commentary generated **once per ball** and cached/fanned out to all 100k fans; cache common "Ask the match" questions by intent + `lastSeq`; use fast classifier before LLM moderation |
| **5. Outbound bandwidth / egress** | Sending full payloads to 100k fans every 2–3 seconds saturates egress | Compact JSON payloads, WebSocket compression (`permessage-deflate` tuned carefully), CDN caching for static assets & historical REST endpoints |
