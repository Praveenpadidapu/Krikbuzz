# Krikbuzz Live — 5-Day Build Schedule

> **Rule:** Evaluators explicitly check for **commits across all 5 days**. Ship a working vertical slice early and commit incrementally every day.

---

## Schedule Overview

```mermaid
flowchart LR
    D1["Day 1\nFoundations + Auth + DB"] --> D2["Day 2\nSimulator + Scoreboard + WS Replay"]
    D2 --> D3["Day 3\nPredictions + Chat + Moderation"]
    D3 --> D4["Day 4\nAI Features + Mobile UI + G1/G2"]
    D4 --> D5["Day 5\nTests + Bonus + Deploy + Audit"]
```

---

## Day 1 — Foundations, Auth & Data Model (M1)
**Goal:** Repo live, DB schema migrated, Auth & Match APIs running locally.

| Task | Deliverable | Target |
|---|---|---|
| Initialize public GitHub repo, `.gitignore`, `.env.example`, planning docs | Clean repo + first commits | Morning |
| Scaffold `apps/api` (Express + TS + Zod + ORM) | `GET /api/health` passing | Morning |
| Create DB schema & seed script (`demo` match, `admin` & `fan` users) | Repeatable DB migration + seed | Afternoon |
| Build `signup`, `login`, Bearer JWT middleware, RBAC (`fan`/`admin`) | M1 endpoints working | Afternoon |
| Build `GET /api/matches` & `GET /api/matches/:id/balls?since=<seq>` | Core read endpoints working | Evening |
| Update `docs/06-SUBMISSION-LOG.md` & push commits | Day 1 commit history recorded | End of Day |

**End-of-Day Gate:** Health check, signup, login, RBAC, and match listing verified via HTTP requests.

---

## Day 2 — Ball Simulator, Scoreboard Math & Realtime WS Hub (M2 + M3)
**Goal:** Always-live `demo` match broadcasting sequenced balls with zero-loss reconnect replay.

| Task | Deliverable | Target |
|---|---|---|
| Build pure scoreboard calculation engine (legal balls, wides/no-balls, overs, run rate) | Unit tests covering all edge cases | Morning |
| Build transactional ball writer with atomic `seq` increment | `UNIQUE(match_id, seq)` enforced | Morning |
| Build continuous Ball Simulator for `demo` (≤ 3s interval, loops cleanly) | `demo` match always live | Afternoon |
| Build admin-only `POST /api/matches/:id/simulate` (`401`/`403` enforced) | Verified with unauth, fan, and admin | Afternoon |
| Build native `/ws?matchId=<id>&since=<seq>` hub with buffering + replay handoff | Replay-before-live verified | Evening |
| Update `docs/06-SUBMISSION-LOG.md` & push commits | Day 2 commit history recorded | End of Day |

**End-of-Day Gate:** Disconnect a WS client for 10+ seconds, reconnect with `since=<lastSeq>`, confirm every missed ball arrives in order before live ones.

---

## Day 3 — Predictions, Leaderboard & Moderated Fan Chat (M4 + M5)
**Goal:** Interactive match engagement features working end-to-end with server-side protections.

| Task | Deliverable | Target |
|---|---|---|
| Build `POST /api/matches/:id/predictions` (locking + unique constraint) | M4 write path safe against races | Morning |
| Build over-completion scoring (10 / 3 / 0 pts) + `GET /api/matches/:id/leaderboard` | Live leaderboard WS event | Afternoon |
| Build Redis-backed sliding-window rate limiter (5 msgs / 10 s) | HTTP `429` verified | Afternoon |
| Build AI moderation adapter (HTTP `422` for abuse, timeout fallback) | Blocked messages never saved/broadcast | Evening |
| Build `POST /api/matches/:id/chat` + WS chat broadcast + unit tests | M4 & M5 tests green | Evening |
| Update `docs/06-SUBMISSION-LOG.md` & push commits | Day 3 commit history recorded | End of Day |

**End-of-Day Gate:** Predictions lock when over starts; double prediction rejected; 6th chat message returns `429`; abusive message returns `422`.

---

## Day 4 — AI Commentary, Grounded Q&A, Mobile UI & G1/G2 (M6 + M7)
**Goal:** Complete full-stack experience with responsive mobile UI and grounded AI.

| Task | Deliverable | Target |
|---|---|---|
| Build async ball commentary generator + WS `"commentary"` patch event | Never blocks live ball delivery | Morning |
| Build deterministic Fact Sheet builder + `POST /api/matches/:id/ask` with guardrails | Zero hallucinated stats; clean refusals | Morning |
| Scaffold `apps/web` (Next.js + Tailwind) & connect REST + auto-reconnecting WS | Live scoreboard + ball feed | Afternoon |
| Build Predictions, Leaderboard, Chat, Ask, and Auth UI (loading/empty/error + ARIA) | Mobile-first responsive UI | Afternoon |
| Implement **G1** (Redis Pub/Sub across 2 WS instances) & **G2** (3-highlight innings summary) | Tested locally with 2 instances | Evening |
| Update `docs/06-SUBMISSION-LOG.md` & push commits | Day 4 commit history recorded | End of Day |

**End-of-Day Gate:** Full user journey works on mobile viewport (375px) with live updates, commentary, predictions, chat, and grounded Q&A.

---

## Day 5 — Testing, Bonus, Deployment & Final Audit
**Goal:** Production-ready live link verified against every evaluation criterion.

| Task | Deliverable | Target |
|---|---|---|
| Run full API contract test suite + **50-client WS latency & replay test** | Latency report < 1 s for all 50 clients | Morning |
| Add Bonus feature (PWA offline scorecard and/or Voice "Ask the match") | Working live bonus (+pts) | Morning |
| Deploy DB, Redis, always-on API/WS (`RUN_SIMULATOR=true`), and Next.js frontend | Live HTTPS + WSS URLs | Afternoon |
| Test live link in a **fresh incognito window** (including mobile viewport & reconnect) | Smoke test passed | Afternoon |
| Finalize root `README.md`, `ARCHITECTURE.md`, test logins, and AI usage log | Submission docs complete | Evening |
| Scan Git history for accidental secrets; verify all exact endpoints | Final green submission commit | End of Day |

**Final Gate:** Every checkbox in `docs/06-SUBMISSION-LOG.md` marked complete.

---

## Risk Buffer & Cut-Line Rules

If behind schedule on Day 4 evening:
1. **Protect M1–M7 first** (100% of mandatory points).
2. Keep **G1** (Redis Pub/Sub) clean and documented even if deployed as 1 active cloud instance.
3. Ship **PWA offline scorecard** or **Voice "Ask the match"** before attempting Web Push notifications (lowest debugging risk).
