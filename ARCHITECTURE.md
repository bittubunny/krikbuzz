# Krikbuzz Live — Architecture Overview

> Full deep dive: see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Core Architecture
- **Client (`client/`):** Mobile-first React + Vite + TypeScript + Tailwind PWA with offline scorecard caching (`client/public/sw.js`), Web Push wicket alerts (`client/src/hooks/usePush.ts`), and Voice "Ask the match" (`client/src/hooks/useVoice.ts`).
- **Server (`server/`):** Express REST API + native `ws` WebSocket hub (`server/src/ws/hub.ts`) + always-live looping ball simulator (`server/src/cricket/simulator.ts`) + dual SQLite/PostgreSQL repository (`server/src/db/`).
- **Scaling & Realtime (`server/src/pubsub/`):** In-memory Pub/Sub locally, dual-connection Redis Pub/Sub (`ioredis`) in production (`docker-compose.yml` + `nginx.conf` for 2 instances).
- **Grounded AI (`server/src/ai/`):** Groq (`openai/gpt-oss-20b`) / Gemini / OpenRouter / OpenAI-compatible client with non-blocking ball commentary, deterministic factual fallback, numeric citation verifier, refusal guardrails, two-stage chat moderation (`HTTP 422`), and 3-highlight innings summaries.

## Walkthrough Cheat Sheet
1. **Reconnecting fan missed balls (`server/src/ws/hub.ts`):** Client reconnects to `/ws?matchId=<id>&since=<lastSeq>`. Server enters `replaying` state, buffers incoming live events, replays DB balls (`seq > since` ASC), drains the buffer sorted by `seq` while dropping duplicates (`seq <= lastSentSeq`), then flips to `live`.
2. **Preventing hallucinated AI stats (`server/src/ai/ask.ts`):** Builds a canonical `MATCH_FACTS` JSON snapshot from stored DB balls, refuses out-of-scope questions upfront, prompts strictly for grounded JSON, and runs `verifyNumbersGrounded()` to reject any LLM number not in `MATCH_FACTS` (falling back to the deterministic engine).
3. **What breaks first at 100,000 fans:** (1) Single-node WS sockets/RAM/event-loop fan-out → shard across stateless WS gateways with pre-serialized `Buffer` frames; (2) thundering-herd reconnect DB queries → serve recent balls from Redis Streams/ring buffer; (3) SQLite write lock → Postgres + PgBouncer + Redis Sorted Set leaderboards; (4) LLM RPM/cost → cache `(matchId, lastSeq, normalizedQuestion)`; (5) chat fan-out `O(N²)` → shard into virtual rooms and batch chat frames.
