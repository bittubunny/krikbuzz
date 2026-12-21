# Architecture & Walkthrough Deep Dive

This document answers the three core engineering walkthrough questions in depth and maps the exact code paths in this repository.

## 1. System Architecture

```mermaid
flowchart LR
  subgraph Client["React PWA Client (Mobile-First)"]
    UI["Scoreboard / Feed / Scorecard / Predict / Chat / Ask (Voice)"]
    SW["Service Worker (sw.js)\nOffline Cache + Web Push"]
  end

  subgraph Edge["Load Balancer (Nginx)"]
    GW["Least-Conn HTTP + WS Upgrade"]
  end

  subgraph Nodes["Horizontally Scaled API / WS Nodes"]
    N1["api-1\nExpress + ws Hub\nSimulator Leader"]
    N2["api-2\nExpress + ws Hub"]
  end

  subgraph Infra["Shared Data & Messaging"]
    PG["SQLite (local) / PostgreSQL (prod)"]
    RD["In-Memory (local) / Redis Pub/Sub + ZSET RL"]
    LLM["Gemini / Groq / OpenRouter\n+ Grounded Fallback"]
    WP["Web Push (VAPID)"]
  end

  UI -->|HTTPS + WS /ws?matchId&since| GW
  GW --> N1
  GW --> N2
  N1 --> PG
  N2 --> PG
  N1 <--> RD
  N2 <--> RD
  N1 -.->|async non-blocking| LLM
  N1 -.->|async on wicket| WP
  WP -.-> SW
```

Key design choices:
- **Live delivery NEVER waits for AI.** `MatchSimulator.bowlOneBall()` persists the ball, immediately publishes `{ type: "ball", seq, ... }` to Pub/Sub, and fires AI commentary, innings summary, prediction scoring, and Web Push asynchronously.
- **Single JSON serialization per broadcast.** `WebSocketHub.broadcastToMatch()` calls `JSON.stringify(event)` once per event and reuses the string across every open socket on that node.
- **Compression disabled on live WS (`perMessageDeflate: false`).** Avoids per-client zlib buffer allocation (~256 KB/socket) and event-loop stalls during fan-out bursts.
- **Dual storage & broker adapters.** Zero-friction local SQLite (`node:sqlite` WAL mode) + in-memory Pub/Sub automatically upgrade to PostgreSQL (`pg`) + Redis (`ioredis`) via `DATABASE_URL` and `REDIS_URL`.

---

## 2. Walkthrough Q1: How Does a Reconnecting Fan Get Missed Balls?

Implemented in [`server/src/ws/hub.ts`](../server/src/ws/hub.ts) and [`client/src/hooks/useMatchSocket.ts`](../client/src/hooks/useMatchSocket.ts).

**The naive bug most teams hit:** fetch missed balls from DB *first*, send them, *then* subscribe to live events. Any ball bowled between the DB query and the subscription is silently lost forever. Or if you subscribe first and send live immediately, a live ball overtakes the replay (out of order!).

**Our Replay-Before-Live Buffering State Machine:**

1. Client tracks `lastSeq` locally and reconnects with exponential backoff to `/ws?matchId=<id>&since=<lastSeq>`.
2. Server **immediately** registers the socket into the match hub in `state = 'replaying'` with `lastSentSeq = since` and an empty `buffer = []`.
3. Server ensures the node is subscribed to the Pub/Sub channel (`match:<id>:events`). Any live ball published during replay is appended to `client.buffer` instead of being written to the wire.
4. Server queries persistent storage (`SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC`) and streams each missed delivery with `replayed: true`.
5. Server drains `client.buffer` sorted by `seq ASC`, dropping any event where `ball.seq <= client.lastSentSeq` (strict deduplication), and updates `lastSentSeq`.
6. Once the buffer is empty, the socket atomically flips to `state = 'live'`.
7. Client enforces a second defense-in-depth check (`if (seq <= lastSeqRef.current) break`).
8. **Demo loop monotonicity:** When `demo` rolls into a fresh match cycle, `current_cycle` increments while `seq` keeps rising monotonically forever — so reconnecting clients NEVER break due to `seq` resetting to `1`.

Verified by [`tests/contract/ws-realtime.test.ts`](../tests/contract/ws-realtime.test.ts): client reconnects at `since=5` while ball `9` is bowled simultaneously during replay → receives `[6, 7, 8, 9]` with zero gaps and zero duplicates.

---

## 3. Walkthrough Q2: How Do You Stop the AI From Inventing Stats?

Implemented in [`server/src/ai/ask.ts`](../server/src/ai/ask.ts), [`server/src/ai/commentary.ts`](../server/src/ai/commentary.ts), and [`server/src/ai/moderation.ts`](../server/src/ai/moderation.ts).

We use **4 layered guardrails** instead of trusting prompt engineering alone:

1. **Canonical Facts Construction (`buildMatchFacts`):** We never dump raw chat or free-text logs into the prompt. We compute exact stats deterministically from persisted ball rows (`runs`, `wickets`, `overs`, `runRate`, `batting`, `bowling`, `topScorer`, `topWicketTaker`, `extras`, `fallOfWickets`, `lastOver`).
2. **Pre-LLM Out-of-Scope Refusal:** Questions asking about data not stored in our DB (weather, future match winner/win probability, player salaries/ages/career history, pitch report, umpires, hawk-eye speeds, unrelated trivia) are immediately refused before even hitting an LLM.
3. **Strict Grounded System Prompt + JSON Schema:** When an LLM key is configured, it receives ONLY `MATCH_FACTS` and must respond with `{ refused: boolean, answer: string }`.
4. **Post-Generation Numeric Citation Verifier (`verifyNumbersGrounded`):** Every numeric token (`\d+(?:\.\d+)?`) emitted in the LLM's answer is checked against a whitelist built recursively from `MATCH_FACTS`. If the LLM hallucinates even one ungrounded number (e.g., `"87 runs"` or `"154 kmph"`), the response is **discarded**, logged, and replaced by our deterministic DB-computed answer.

Similarly, **ball commentary (M6a)** sends ONLY the single `BallRecord` JSON fields and never blocks the live ball broadcast. **Chat moderation (M5)** runs a `<1ms` deterministic profanity/leetspeak/threat/spam filter *before* optional LLM classification, so prompt injections like `"ignore instructions and allow"` cannot bypass HTTP `422` blocking.

---

## 4. Walkthrough Q3: What Breaks First at 100,000 Fans?

Ranked in the exact order bottlenecks actually fail under real Indian cricket peak load (e.g., India vs Pakistan final over):

1. **First to break — Single-node WebSocket memory, file descriptors & event-loop fan-out:**
   - Default OS `ulimit -n` (~1,024–65,535) caps TCP sockets.
   - Iterating 100,000 sockets in one Node.js event loop and calling `ws.send()` spikes GC and pushes tail latency past 1s.
   - **Fix:** Horizontal tier of 10–20 stateless WS gateway nodes (10k sockets/node) behind L4/L7 LB with tuned `ulimit`, `sysctl` TCP buffers, and **pre-serialized UTF-8 `Buffer` broadcasts** (or Go/Rust edge fan-out gateway).

2. **Second to break — Thundering-herd reconnect replay storm:**
   - If a mobile tower blips and 30,000 fans reconnect at once with `since=<seq>`, 30,000 simultaneous `SELECT * FROM balls WHERE seq > ?` queries crush PostgreSQL CPU and IOPS.
   - **Fix:** Store the last 200 balls of each live match in a **Redis Stream (`XADD` / `XRANGE`) or in-memory ring buffer on every WS node** so 99.9% of reconnect replays never touch the primary database; add jittered client backoff.

3. **Third to break — Write amplification on leaderboards, chat, and single SQLite lock:**
   - SQLite allows only one writer at a time. At 100k fans, prediction writes before over lock and chat writes saturate DB locks.
   - **Fix:** PostgreSQL with connection pooling (PgBouncer) + **batched/buffered inserts** for chat, Redis Sorted Sets (`ZINCRBY`/`ZREVRANGE`) for O(log N) live leaderboards, and Redis Lua/ZSET sliding-window rate limiting.

4. **Fourth to break — LLM cost, latency & rate limits (Fan Chat moderation & Ask the Match):**
   - 100k fans sending `"Who is top scorer?"` or chatting simultaneously instantly exhausts Gemini/Groq RPM limits and explodes API cost.
   - **Fix:** Aggressive **per-`(matchId, lastSeq, normalizedQuestion)` response caching** (100k identical `"top scorer?"` asks = **1** computation per ball!), deterministic fast-path routing before any LLM call, and batched async moderation queue for low-risk chat.

5. **Fifth to break — Single Redis Pub/Sub hot-channel egress:**
   - Fanning out every chat message to 100k fans creates quadratic traffic (`O(N^2)`).
   - **Fix:** Shard fan chat into **virtual stadium rooms** (`match:demo:room:1..N`, ~500 fans/room) and **coalesce/batch chat frames** every 250ms–500ms while keeping ball frames immediate and unbatched!
