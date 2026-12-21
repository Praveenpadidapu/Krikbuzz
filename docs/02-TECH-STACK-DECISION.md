# Krikbuzz Live — Tech Stack Decision (ADR)

> **Decision Date:** 2026-12-21  
> **Context:** 5-day build timeline, 50 concurrent WebSocket client latency test (< 1 s), reconnect replay guarantee, AI integration, public live deployment, solo/small-team velocity.

---

## 1. Recommended Stack (Summary)

| Layer | Chosen Technology | Primary Reason |
|---|---|---|
| **Frontend** | **Next.js (App Router) + React + TypeScript + Tailwind CSS** | Mobile-first UI, fast development, clean PWA support, easy deployment |
| **Backend API** | **Node.js (LTS) + Express + TypeScript** | Lightweight, predictable routing for exact contract endpoints, shares TS types with frontend |
| **Realtime Hub** | **Native WebSockets (`ws`)** | Matches required `/ws?matchId=<id>&since=<seq>` directly with minimal overhead and low latency |
| **Database** | **PostgreSQL** (with Prisma or Drizzle ORM) | ACID transactions for sequence numbers, unique constraints for predictions, accurate SQL aggregations for Q&A grounding |
| **Pub/Sub & Rate Limit** | **Redis** (ioredis) | Clean G1 scaling across 2 WS instances + atomic sliding-window chat rate limiting (5 msgs / 10 s) |
| **AI / LLM** | **Google Gemini API** (provider-abstracted) | Fast Flash model for async commentary, moderation, and grounded Q&A; low latency & free/low-cost tier |
| **Validation** | **Zod** | Strict request/response validation matching the required API contract |
| **Auth** | **JWT (`jsonwebtoken`) + `bcryptjs`** | Stateless Bearer token auth with server-side role enforcement |
| **Testing** | **Vitest + Supertest + `ws` load test script** | Fast unit tests, exact contract tests, automated 50-client latency & replay verification |
| **Hosting** | **Vercel (Frontend)** + **Render / Railway / Fly.io (API, WS, Postgres, Redis)** | Always-on server required for `demo` simulator and persistent WebSockets |

---

## 2. Why This Stack Wins for Krikbuzz Live

### Why Native `ws` instead of Socket.IO?
- The grading contract explicitly requires `WebSocket at /ws?matchId=<id>&since=<seq>` with JSON messages containing `"type": "ball"` and integer `"seq"`.
- Automated grading clients almost certainly use a **standard WebSocket client** (not a Socket.IO client). Socket.IO uses a custom framing/handshake protocol that breaks standard WS clients.
- Native `ws` is lightweight, faster for fan-out, and trivial to test with 50 concurrent clients.

### Why PostgreSQL instead of MongoDB?
- Cricket scoreboards, predictions, and leaderboards are inherently **relational and transactional**:
  - Strictly increasing ball sequence numbers per match (`seq`).
  - Unique constraint on `(match_id, user_id, innings, over)` preventing double predictions even under race conditions.
  - Exact SQL aggregations (`SUM`, `COUNT`, `GROUP BY`, `FILTER`) for **Ask the match** grounding — zero drift between stored balls and AI facts.
- With Prisma or Drizzle, schema migrations are clean, repeatable, and easy to document in `ARCHITECTURE.md`.

### Why Node.js (Express + TypeScript) instead of Python (FastAPI) or Java (Spring Boot)?
- **Single language across frontend and backend** reduces context switching and enables shared contract types (especially helpful on a 5-day sprint).
- Node's event loop handles I/O-heavy WebSocket fan-out and async LLM calls naturally with low memory footprint.
- Faster cold-start and simpler deployment than Spring Boot; smoother native WS + shared types workflow with Next.js than FastAPI.

### Why Separate Frontend & Always-On Backend?
- **Do not** deploy the WebSocket hub or ball simulator to serverless functions (e.g., Vercel Functions), because serverless functions sleep/terminate and cannot hold persistent WebSockets or run an always-on 3-second simulator loop.
- Deploy **Next.js frontend** on Vercel (fast global CDN, HTTPS, great mobile performance).
- Deploy **Express + `ws` + Ball Simulator** on an always-on host (Railway, Render paid/active instance, or Fly.io) with managed PostgreSQL and Redis.

### Why Gemini API (with a Provider Adapter)?
- Very fast response times on Flash-tier models for per-ball commentary and chat moderation.
- Wrap all LLM calls behind an internal `aiProvider` interface so switching to Groq, OpenRouter, or a fallback model requires only an environment variable change.
- **Crucial:** Never let LLM latency block the ball feed or crash the app if rate-limited or offline.

---

## 3. Repository Structure (Planned Monorepo)

Keeping everything in one public repo makes commits across the 5 days cohesive and easy for evaluators to review:

- `docs/` — Planning, requirements, architecture, procedure, schedule, submission log (this folder)
- `apps/web/` — Next.js mobile-first web client (scoreboard, ball feed, predictions, leaderboard, chat, Ask the match, PWA)
- `apps/api/` — Express API, native `ws` hub, ball simulator, scoreboard engine, AI service, database schema & migrations
- `packages/shared/` (optional) — Shared TypeScript types, bucket enums, and validation schemas
- `tests/` (or per-app test dirs) — Unit tests, API contract tests, 50-client WebSocket load & reconnect replay test
- `README.md` — Final setup guide, `.env.example` reference, test logins, feature status, AI usage log
- `ARCHITECTURE.md` — Final architecture doc with diagrams, data model, and scaling trade-offs

---

## 4. Key Trade-offs Recorded

| Decision | Benefit | Trade-off | Mitigation |
|---|---|---|---|
| **Monorepo** | Unified 5-day commit history, shared types | Slightly more initial setup | Keep structure flat (`apps/web`, `apps/api`) |
| **PostgreSQL** | Strong consistency & exact SQL math | Needs managed DB host | Use Railway/Render/Neon free/low-cost Postgres |
| **JWT Bearer Auth** | Simple stateless auth matching required contract | Revocation takes token expiry | Short expiry + clean logout clearing client token |
| **Async AI commentary** | Live feed stays < 1 s regardless of LLM speed | Commentary arrives 0.5–2 s after ball | Render ball instantly with placeholder, then live-patch commentary event |
| **Redis Pub/Sub (G1)** | Enables 2+ WS instances cleanly | Extra dependency for local dev | Make Redis optional in dev via adapter (in-memory fallback), required for multi-instance mode |
| **Local simulator in API** | Zero extra service to deploy for `demo` | Tied to API leader instance | Add leader flag (`RUN_SIMULATOR=true`) so only 1 instance emits balls when scaling to 2 instances |

---

## 5. Local Development Tooling Prerequisites

Before starting Day 1 coding, ensure installed:
- Node.js LTS (v20+ or v22+)
- Package manager (`pnpm` or `npm`)
- Git + GitHub CLI (optional)
- PostgreSQL (local install or Docker / Neon dev DB)
- Redis (local / Docker / Upstash dev instance — needed for G1 & distributed rate limiting)
- Gemini API key (or Groq / OpenRouter key) stored **only** in `.env` (never committed)
