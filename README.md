# Krikbuzz Live — Real-Time Cricket Match Centre with Grounded AI

> Built for the **Krikbuzz Live** Full-Stack Competition (all Mandatory **M1–M7**, Good-to-Have **G1–G2**, and all **3 Bonus** features implemented and verified).

---

## Highlights & Feature Matrix

| Requirement | Status | Implementation |
|---|---|---|
| **M1 Auth & Roles** | Complete | `scrypt` salted hashing + timing-safe verify, HS256 JWT Bearer tokens, server-enforced `fan`/`admin` roles (signup always assigns `fan`). |
| **M2 Live Feed & Scorecard** | Complete | Strictly monotonic `seq` per match, legal-ball overs (`0.5` → `1.0`), CRR/RRR, extras breakdown (wides/no-balls/byes/leg-byes), batting & bowling cards, fall of wickets. |
| **M3 Realtime WebSocket** | Complete | Native `ws` hub at `/ws?matchId=<id>&since=<seq>` with **replay-before-live buffering & deduplication**. Verified **50/50 clients in max 13ms**. |
| **M4 Predictions & Leaderboard** | Complete | Buckets `0-5`, `6-10`, `11+`, locked immediately when the over begins, DB-enforced unique pick per fan per over, scored `10` (exact) / `3` (adjacent) / `0`, live leaderboard pushed over WS. |
| **M5 Fan Chat** | Complete | Realtime match chat, sliding-window **5 messages / 10 seconds** rate limit (`HTTP 429`), two-stage **AI moderation** blocking abuse/threats/leetspeak/scams (`HTTP 422`). |
| **M6 Grounded AI** | Complete | (a) Async non-blocking 1-line ball commentary from ball data only. (b) **Ask the Match** answers strictly from stored DB facts with a **numeric citation verifier** and refusal guardrails. |
| **M7 Product Quality** | Complete | Mobile-first responsive dark stadium UI, tabular numerals, skeleton/empty/error states, ARIA `tablist`/`live` regions, keyboard focus rings, reduced-motion support. |
| **G1 Redis Horizontal Scaling** | Complete | `RedisPubSub` (`ioredis`) dual-connection broker + `docker-compose.yml` (Postgres + Redis + `api-1` + `api-2` + Nginx WS gateway) + `npm run cluster`. |
| **G2 AI Innings Summary** | Complete | Non-blocking 3-highlight recap generated, persisted, and broadcast over WS when an innings finishes. |
| **Bonus 1: Wicket Push Alerts** | Complete | Standard Web Push (`web-push` + VAPID) subscription endpoints + service worker OS notifications + in-app live wicket toasts. |
| **Bonus 2: Offline PWA Scorecard** | Complete | `manifest.webmanifest` + `sw.js` network-first API cache + `localStorage` snapshot hydration + offline banner. |
| **Bonus 3: Voice Ask the Match** | Complete | Web Speech API (`SpeechRecognition`) mic input with live transcript + optional Text-to-Speech answer readout. |

---

## Quick Start (Zero External Dependencies)

Requires **Node.js `>= 22.5`** (tested on Node `v24.6.0` using built-in `node:sqlite`).

```bash
npm install
npm run build
npm start
```

Open **http://localhost:4000** — the always-live `demo` match (India vs Australia) starts immediately, bowling 1 delivery every **2.5 seconds** and looping forever while keeping `seq` strictly monotonic.

For development with hot-reload:
```bash
npm run dev
# Client: http://localhost:5173 (proxies /api and /ws to :4000)
```

### Test Logins & Environment Setup
Copy [`.env.example`](.env.example) to `.env` before running locally (`cp .env.example .env` or `Copy-Item .env.example .env` on Windows):
- **Live deployment:** https://krikbuzz-live-tn7c.onrender.com
- **Admin account (local default):** `admin@krikbuzz.live` / `AdminPass123!` *(overridden via `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars in production)*
- **Fan account:** Sign up directly in the UI or via `POST /api/auth/signup` — all signups receive role `fan` (enforced server-side).

### Enabling a Live LLM Provider (Optional)
Set **any one** key in `.env` — auto-detected in order:
`GEMINI_API_KEY` → `GROQ_API_KEY` (default model `openai/gpt-oss-20b`) → `OPENROUTER_API_KEY` → `OPENAI_API_KEY`.
With no key set (or on transient API timeout/rate limit), the deterministic grounded engines run automatically with zero downtime and zero hallucinations.

---

## Horizontal Scaling (G1: 2 Instances + Postgres + Redis)

**With Docker Compose:**
```bash
docker compose up --build
# Gateway (Nginx): http://localhost:4000 load-balancing api-1 & api-2 over Redis Pub/Sub
```
- Only `api-1` runs `SIMULATOR_ENABLED=true`; `api-2` receives every ball, commentary update, chat message, leaderboard update, and innings summary via **Redis Pub/Sub**.

**Without Docker (local 2-instance demo):**
```bash
npm run cluster
# Spins up api-1 (:4001) and api-2 (:4002) connected through the shared Pub/Sub interface
```

---

## Required API & WebSocket Contract

| Method | Endpoint | Auth | Notes |
|---|---|---|---|
| `GET` | `/api/health` | Public | `{ "status": "ok", "instanceId", "db", "pubsub", "llmProvider", "wsClients" }` |
| `POST` | `/api/auth/signup` | Public | `{ email, password, name }` → `201 { token, user }` (role always `fan`) |
| `POST` | `/api/auth/login` | Public | `{ email, password }` → `200 { token, user }` |
| `GET` | `/api/auth/me` | Bearer | Current authenticated user |
| `GET` | `/api/matches` | Public | Live matches including `demo` |
| `GET` | `/api/matches/:id` | Public | Match metadata, full scorecard, innings summaries, `maxSeq` |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | `{ "balls": [...] }` every ball strictly after `seq`, ASC |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | JSON frames with `"type": "ball"` and increasing integer `"seq"` |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{ innings, over, bucket: "0-5" \| "6-10" \| "11+" }` (`409` if locked or duplicate) |
| `GET` | `/api/matches/:id/leaderboard` | Public | Sorted live leaderboard |
| `GET` | `/api/matches/:id/chat` | Public | Recent match chat messages |
| `POST` | `/api/matches/:id/chat` | Bearer | `{ text }` → `201` (clean), `422` (abusive/moderated), `429` (>5 msgs/10s) |
| `POST` | `/api/matches/:id/ask` | Public | `{ question }` → `{ answer, grounded, refused, sources, provider }` |
| `POST` | `/api/matches/:id/simulate` | **Admin** | `401` unauth, `403` fan, `201` admin (`ball`, `over`, `start`, `pause`, `reset`, forced outcomes) |
| `GET` | `/api/push/public-key` | Public | VAPID public key for Web Push |
| `POST` | `/api/push/subscribe` | Optional | Save wicket push subscription |

---

## Testing & Verification

```bash
npm test              # Runs all 15 unit tests + 10 contract/WS/cluster tests
npm run test:unit     # Scorecard math, predictions, AI guardrails, moderation, security, rate limit
npm run test:contract # Full API contract + 50-client <1s WS fan-out + replay order + G1 cluster
npm run test:load     # Standalone 50-client WebSocket load & reconnect test
```

Latest verified test output:
- **Unit tests:** `15 / 15 passed` (~0.97s)
- **Contract tests:** `10 / 10 passed` (~2.58s)
- **50-client live WS fan-out:** `50 / 50 received` in **max 13ms** (SLA: `< 1000ms`)

---

## Walkthrough Quick Reference

Deep dive in [`ARCHITECTURE.md`](ARCHITECTURE.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md):
1. **How a reconnecting fan gets missed balls** → per-connection `replaying` → DB fetch → sorted buffer drain with `seq <= lastSentSeq` dedup → atomic flip to `live`.
2. **How we stop the AI from inventing stats** → canonical DB-computed `MATCH_FACTS` JSON + refusal guardrail + **post-generation numeric citation verifier** + deterministic fallback.
3. **What breaks first at 100,000 fans** → single-node WS FD/RAM/event-loop fan-out, SQLite write contention, single hot Redis channel/DB read amplification on reconnect storms, and LLM rate limits — with exact mitigation architecture.

---

## AI Usage Log

This competition permits AI assistance. Summary of how AI tools were used during development and in the running app:

| Area | How AI Was Used | Verification & Guardrails |
|---|---|---|
| **Architecture & Coding** | Used an AI coding assistant (Antigravity / Gemini) to scaffold the Express + `ws` backend, React/Vite PWA frontend, dual SQLite/Postgres repositories, Docker Compose + Render Blueprint, and unit/contract test suites. | Reviewed structure end-to-end; caught and fixed real bugs (leetspeak regex `f*ck` in moderation, async prediction-scoring race on immediate `POST /simulate` → `GET /leaderboard`, non-deterministic wides/no-balls in contract test, deprecated Groq `llama-3.1-8b-instant` model & reasoning token budget). |
| **Runtime AI (In-App)** | Groq (`openai/gpt-oss-20b`, configurable to Gemini/OpenRouter/OpenAI) generates 1-line ball commentary, "Ask the Match" responses, chat moderation decisions, and 3-highlight innings summaries. | Commentary never blocks live ball broadcast; Ask the Match runs a deterministic `MATCH_FACTS` snapshot, upfront refusal rules, and post-generation `verifyNumbersGrounded()` numeric verifier; chat moderation runs `<1ms` rule filters before LLM classification; all LLM calls fall back safely on timeout/429. |
| **Testing & Live Verification** | Generated and executed unit tests (`15/15`), API contract tests (`10/10`), local 50-client WS load test (max `10–13ms`), and live Render `wss://` 50-client test (`193ms` spread). | Verified directly against `https://krikbuzz-live-tn7c.onrender.com` and GitHub history secret scan. |
