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
| M1 | Auth & roles (`fan` / `admin`) | Planned | — | — |
| M2 | Sequenced live feed & exact scoreboard | Planned | — | — |
| M3 | WS fan-out (<1s, 50 clients) & replay | Planned | — | — |
| M4 | Predictions (lock, unique, 10/3/0) & leaderboard | Planned | — | — |
| M5 | Fan chat, rate limit (5/10s), AI moderation (`422`) | Planned | — | — |
| M6a | Non-blocking AI commentary per ball | Planned | — | — |
| M6b | Grounded "Ask the match" with guardrails | Planned | — | — |
| M7 | Mobile-first UI, states, keyboard & ARIA | Planned | — | — |
| G1 | 2-instance WS hub with Redis Pub/Sub | Planned | — | — |
| G2 | AI innings summary (3 highlights) | Planned | — | — |
| B1 | Offline PWA scorecard (Bonus) | Planned | — | — |
| B2 | Voice "Ask the match" (Bonus) | Planned | — | — |
| B3 | Push notifications for wickets (Bonus) | Optional | — | — |

---

## 3. Exact Contract Verification Table

| Endpoint / Protocol | Method | Verified? | Notes |
|---|---|---|---|
| `/api/health` | `GET` | [ ] | Returns `{ "status": "ok" }` |
| `/api/auth/signup` | `POST` | [ ] | `{email, password, name}` → `{token, user}` |
| `/api/auth/login` | `POST` | [ ] | `{email, password}` → `{token, user}` |
| `/api/matches` | `GET` | [ ] | Includes `demo` |
| `/api/matches/:id/balls?since=<seq>` | `GET` | [ ] | `{ "balls": [...] }` ascending |
| `/ws?matchId=<id>&since=<seq>` | `WS` | [ ] | `"type": "ball"`, increasing int `"seq"` |
| `/api/matches/:id/predictions` | `POST` | [ ] | `{innings, over, bucket}` |
| `/api/matches/:id/leaderboard` | `GET` | [ ] | Ranked fan scores |
| `/api/matches/:id/chat` | `POST` | [ ] | `{text}` — `429` rate limit, `422` moderation |
| `/api/matches/:id/ask` | `POST` | [ ] | `{question}` → `{ "answer": "..." }` |
| `/api/matches/:id/simulate` | `POST` | [ ] | Admin only (`401`/`403` enforced) |

---

## 4. Test Logins Registry (Update on Day 1)

| Role | Email | Password | Seeded By |
|---|---|---|---|
| `admin` | `_TBD_` | `_TBD (never commit real prod secret)_` | Seed script |
| `fan` | `_TBD_` | `_TBD_` | Seed script |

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
- **Date:** `_TBD_`
- **Completed:**
  - _Record completed items_
- **Commits:** `_short-hash — message_`
- **Issues / Decisions:** `_none_`

### Day 2 — Ball Simulator, Scoreboard & WS Hub
- **Date:** `_TBD_`
- **Completed:**
  - _Record completed items_
- **Commits:** `_short-hash — message_`
- **Issues / Decisions:** `_none_`

### Day 3 — Predictions, Leaderboard & Moderated Chat
- **Date:** `_TBD_`
- **Completed:**
  - _Record completed items_
- **Commits:** `_short-hash — message_`
- **Issues / Decisions:** `_none_`

### Day 4 — AI Features, Mobile UI & G1/G2
- **Date:** `_TBD_`
- **Completed:**
  - _Record completed items_
- **Commits:** `_short-hash — message_`
- **Issues / Decisions:** `_none_`

### Day 5 — Testing, Bonus, Deployment & Final Audit
- **Date:** `_TBD_`
- **Completed:**
  - _Record completed items_
- **Commits:** `_short-hash — message_`
- **50-Client WS Test Result:** `_p50 / p95 / max ms, replay pass/fail_`
- **Incognito Live Check:** `_pass/fail_`

---

## 7. Walkthrough Q&A Cheat Sheet (Fill in Final Metrics Before Demo)

1. **How does a reconnecting fan get missed balls?**
   - _Summarize exact buffering → DB query (`seq > since`) → deduplicated flush → live switch._
2. **How do you stop the AI from inventing stats?**
   - _Summarize SQL fact-sheet builder, strict prompt, refusal rule, and numeric verification._
3. **What breaks first at 100,000 fans?**
   - _Summarize single-node WS memory/serialization, reconnect thundering herd, DB contention, and LLM rate limits + mitigations._
