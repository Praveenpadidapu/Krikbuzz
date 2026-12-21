# Krikbuzz Live — Requirements Specification

> **Status:** Planning baseline (no application code written yet)  
> **Created:** 2026-12-21  
> **Goal:** Build a mobile-first, real-time cricket match centre with AI commentary, predictions, fan chat, grounded Q&A, and reliable catch-up on reconnect.

---

## 1. Project Overview

When a live cricket match is on, fans open the same screen simultaneously. The system must:
- Deliver score updates to every connected fan in **under 1 second**.
- Allow any fan who loses network connectivity to **catch up without missing a single ball**, in order, before resuming live updates.
- Feel alive with **ball-by-ball AI commentary**, **over-by-over predictions with a live leaderboard**, **moderated real-time fan chat**, and **grounded "Ask the match" Q&A**.
- Keep a demo match with id `demo` **always live**, driven by an internal ball simulator emitting at least **1 ball every 3 seconds**, looping continuously.

---

## 2. Evaluation Rubric (100 Points + 30 Bonus)

| Area | What Evaluators Check | Points |
|---|---|---:|
| Auth and roles | Secure auth, roles (`fan`, `admin`) enforced server-side | 10 |
| Live feed and data model | Sequenced balls, replay, correct scoreboard math | 12 |
| Realtime | **50 concurrent clients** receive every ball within **1 second**; reconnect replay works | 20 |
| Predictions and leaderboard | Locking, scoring, no double predictions | 15 |
| Fan chat | Realtime delivery, rate limiting, AI moderation (HTTP 422) | 10 |
| AI features | Grounded commentary and answers, strict guardrails | 18 |
| Engineering | Contract tests, unit tests, docs, commits across 5 days, UX | 15 |
| Bonus | Any working live bonus feature | +30 |

---

## 3. Required API & WebSocket Contract (Exact Names)

All endpoints and field names below **must remain exact** for automated grading tests.

| Method / Protocol | Path | Auth | Request Payload / Query | Expected Response |
|---|---|---|---|---|
| `GET` | `/api/health` | Public | — | `{ "status": "ok" }` |
| `POST` | `/api/auth/signup` | Public | `{ email, password, name }` | `{ "token": "...", "user": { ... } }` |
| `POST` | `/api/auth/login` | Public | `{ email, password }` | `{ "token": "...", "user": { ... } }` |
| `GET` | `/api/matches` | Public | — | List of matches (includes `demo`) |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Query param `since` (integer, default `0`) | `{ "balls": [ ... ] }` — every ball with `seq > since`, ordered ascending |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public (or optional token) | Query params `matchId`, `since` | JSON messages; every ball has `"type": "ball"` and strictly increasing integer `"seq"` |
| `POST` | `/api/matches/:id/predictions` | Bearer (`fan` / `admin`) | `{ innings, over, bucket }` where `bucket` is `"0-5"`, `"6-10"`, or `"11+"` | Saved prediction object (409/400 if locked or duplicate) |
| `GET` | `/api/matches/:id/leaderboard` | Public | — | Ranked leaderboard entries with total points |
| `POST` | `/api/matches/:id/chat` | Bearer (`fan` / `admin`) | `{ text }` | Saved message (HTTP `422` if blocked by AI moderation, `429` if rate-limited) |
| `POST` | `/api/matches/:id/ask` | Public or Bearer (TBD — verify test contract) | `{ question }` | `{ "answer": "..." }` |
| `POST` | `/api/matches/:id/simulate` | Bearer (**`admin` only**) | Action / ball override payload (optional) | Triggers simulation step/control; `401` if unauthenticated, `403` if `fan` |

> **Contract Note on Auth:** Bearer token authentication via `Authorization: Bearer <token>`. Store passwords with a strong one-way hash (never plaintext). Never allow `signup` to accept a role override from the client (always assign `fan`; seed `admin` separately).

---

## 4. Mandatory Requirements & Acceptance Criteria

### M1 — Auth and Roles (10 pts)
- Users can sign up (`email`, `password`, `name`) and log in (`email`, `password`).
- JWT/opaque Bearer token issued on signup and login.
- Roles `fan` and `admin` are stored server-side and enforced via middleware.
- `POST /api/matches/:id/simulate` strictly returns `401` for missing/invalid token and `403` for `fan`.
- Passwords hashed securely; secrets stored only in environment variables.
- **Test logins** must be documented in `README.md` (with admin credentials safe for demo/evaluator review or seeded via script).

### M2 — Live Feed & Scoreboard (12 pts)
- Every delivery is persisted in storage with a strictly increasing integer `seq` per match.
- Scoreboard calculates accurately to the ball:
  - Total **runs** (batter runs + extras)
  - Total **wickets**
  - **Overs** counting **legal balls only** (`0.1` to `0.5`, then `1.0`; wides and no-balls do not increment legal ball count)
  - **Run rate** (`runs / (legalBalls / 6)`, handled safely when `legalBalls === 0`)
- Demo match with id `demo` is always live, emitting at least 1 ball every 3 seconds, looping cleanly when a match cycle finishes (with clean reset/new cycle handling or bounded replay).

### M3 — Realtime & Reconnect Replay (20 pts)
- WebSocket hub at `/ws?matchId=<id>&since=<seq>` broadcasts every ball to all clients subscribed to `matchId` within **1 second**.
- **Stress requirement:** Must pass evaluator test with **50 concurrent clients** on the live link.
- **Reconnect guarantee:** When a client connects or reconnects with `since=<lastSeq>`, the server sends every missed ball (`seq > lastSeq`) **in ascending order** *before* delivering new live balls, with no gaps and no duplicates (deduplication buffer during catch-up handoff).
- Client automatically reconnects with backoff when network drops and passes its last received `seq`.

### M4 — Predictions & Live Leaderboard (15 pts)
- Before each over begins, fans can predict the runs bucket for the next over: `0-5`, `6-10`, or `11+`.
- **Locking:** Once the target over starts (first ball of that over is bowled), predictions for that over are rejected by the server.
- **Uniqueness:** Strictly one prediction per fan per `(match, innings, over)` — enforced both in API logic and by a **database unique constraint**.
- **Scoring:** Evaluated automatically when the over completes:
  - Exact bucket match: **10 points**
  - Adjacent bucket match (`0-5` vs `6-10`, or `6-10` vs `11+`): **3 points**
  - Opposite bucket (`0-5` vs `11+`): **0 points**
- Leaderboard updates live when an over finishes (pushed over WebSocket and queryable via `GET /api/matches/:id/leaderboard`).

### M5 — Fan Chat, Rate Limit & AI Moderation (10 pts)
- Realtime chat scoped per match, delivered over the same WebSocket channel (distinct message `type`, e.g., `"chat"`).
- **Rate limit:** Maximum **5 messages per 10 seconds** per user (HTTP `429` with clear retry message when exceeded).
- **AI moderation:** Every message is checked before broadcast/persistence. Abusive, hateful, or toxic content is rejected with **HTTP `422`** and never broadcast to fans.
- Fail-safe policy: If LLM moderation times out, fall back to a lightweight local blocklist/rule check rather than crashing chat (and log the fallback).

### M6 — AI Commentary & Grounded "Ask the Match" (18 pts)
- **(a) Ball-by-ball commentary:**
  - Generate one concise line of commentary per ball.
  - **Input:** Only the structured ball data (batter, bowler, runs, extras, wicket, over/ball, current score).
  - **Non-blocking:** Live ball persistence and WebSocket broadcast happen **immediately**; AI commentary runs asynchronously and patches/updates the ball (broadcasting a commentary update event) so the live feed is never slowed down or blocked.
- **(b) "Ask the match":**
  - Answers natural-language questions (e.g., "Who is the top scorer?", "How many wickets has X taken?", "What is the current run rate?").
  - Grounded strictly in **stored database records / computed aggregates**.
  - **Never invent a number.** If the data does not contain the answer (e.g., weather, player biography, future prediction, unrecorded stat), explicitly refuse with a clear message explaining what the match data cannot answer.

### M7 — Product Quality & UX (15 pts share)
- Responsive, mobile-first layout (works smoothly at 360px–430px phone widths as well as desktop).
- Dedicated states for **loading**, **empty**, and **error** conditions on every panel.
- Connection status indicator (Live / Reconnecting / Catching up).
- Keyboard navigation and screen-reader basics (semantic landmarks, ARIA labels on interactive controls, `aria-live` polite announcements for score/errors without spamming).

---

## 5. Good-to-Have Requirements

| ID | Feature | Notes |
|---|---|---|
| **G1** | Scale WebSocket hub across 2 instances with Redis pub/sub | Both instances subscribe to match channels; ball simulator/API publishes once; either instance fans out to its connected clients |
| **G2** | AI innings summary with 3 highlights | Triggered asynchronously when an innings ends; persisted and displayed in UI |

---

## 6. Bonus Requirements (+30 pts)

Pick at least one once M1–M7 and tests are solid:
1. **Push notifications for wickets** (Web Push API + service worker)
2. **Offline-ready PWA** (installable manifest + service worker caching the last known scorecard for offline viewing)
3. **Voice "Ask the match"** (browser Web Speech API for mic input → `/api/matches/:id/ask` → optional speech synthesis)

> **Priority recommendation:** PWA offline scorecard + Voice "Ask the match" are lowest-friction and most reliable in live demos; Web Push for wickets adds extra wow-factor if time permits.

---

## 7. Walkthrough Questions to Prepare For

1. **How does a reconnecting fan get every missed ball without gaps or duplicates?**
   - Client tracks `lastSeq`. On reconnect, it opens `/ws?matchId=demo&since=<lastSeq>`.
   - Server subscribes the socket to a temporary per-connection buffer, queries DB for all balls with `seq > lastSeq` ordered ASC, streams those replay balls, then flushes buffered live balls whose `seq > maxReplayedSeq`, then switches to direct live streaming.
   - Client also deduplicates by `seq` as a defense-in-depth safeguard.
2. **How do you stop the AI from inventing stats?**
   - Deterministic SQL/code computes exact aggregates (top scorer, bowling figures, overs, run rate, partnerships, recent overs).
   - LLM receives only that structured fact sheet and is instructed to cite only provided values and refuse anything outside it.
   - Post-response verifier checks that numeric claims match source facts; out-of-scope questions are refused.
3. **What breaks first at 100,000 fans?**
   - Single-process WebSocket fan-out (CPU serialization + open socket memory + OS file descriptor limits).
   - Reconnect storm ("thundering herd") hitting the DB for replay queries simultaneously.
   - Database write/read pressure and LLM API rate limits/cost if not deduplicated/cached.
   - Concrete mitigations documented in `docs/03-SYSTEM-ARCHITECTURE.md`.

---

## 8. Pre-Submission Checklist

- [ ] Public GitHub repository with commits spread across **all 5 days**
- [ ] Zero secrets/keys in repo or Git history
- [ ] Live URL works in a fresh **incognito window**
- [ ] `README.md` with setup, `.env.example`, test logins, feature status, and AI usage log
- [ ] `ARCHITECTURE.md` with diagrams, data model, and trade-offs
- [ ] Exact required endpoints and field names preserved
