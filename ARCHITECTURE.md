# Krikbuzz Live — Architecture

> Extended walkthrough notes: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## 1. System Diagram

```mermaid
flowchart LR
  subgraph Client["React PWA Client (Mobile-First)"]
    UI["Scoreboard / Ball Feed / Scorecard / Predict / Chat / Ask (Voice)"]
    SW["Service Worker (sw.js)\nOffline Cache + Web Push"]
  end

  subgraph Edge["Edge / Load Balancer"]
    GW["Render TLS Proxy / Nginx (Docker)\nHTTP + WS Upgrade"]
  end

  subgraph Nodes["Stateless API / WS Nodes"]
    N1["api-1\nExpress + native ws Hub\nDemo Simulator Leader"]
    N2["api-2 (G1 scale-out)\nExpress + native ws Hub"]
  end

  subgraph Data["Persistence, Messaging & AI"]
    DB["SQLite WAL (local) / PostgreSQL (DATABASE_URL)"]
    BUS["In-Memory Pub/Sub (local) / Redis Pub/Sub + ZSET RL (REDIS_URL)"]
    LLM["Groq openai/gpt-oss-20b\n(+ Gemini/OpenRouter/OpenAI + Grounded Fallback)"]
    WP["Web Push (VAPID)"]
  end

  UI -->|"HTTPS + WSS /ws?matchId&since"| GW
  GW --> N1
  GW --> N2
  N1 --> DB
  N2 --> DB
  N1 <--> BUS
  N2 <--> BUS
  N1 -.->|"async non-blocking"| LLM
  N1 -.->|"async on wicket"| WP
  WP -.-> SW
```

## 2. Data Model

Defined identically in [`server/src/db/sqlite.ts`](server/src/db/sqlite.ts) and [`server/src/db/postgres.ts`](server/src/db/postgres.ts):

| Table | Purpose | Key Constraints & Indexes |
|---|---|---|
| `users` | Auth accounts with `scrypt` password hashes and `role` (`fan` \| `admin`) | `PRIMARY KEY (id)`, `UNIQUE (email)`, `CHECK (role IN ('fan','admin'))` |
| `matches` | Match metadata, squad rosters (JSON), `status`, and `current_cycle` for looping demo | `PRIMARY KEY (id)` (`demo` always seeded) |
| `balls` | Append-only delivery log with strictly monotonic `seq` per match | `UNIQUE (match_id, seq)`, `INDEX (match_id, seq)`, `INDEX (match_id, cycle, seq)` |
| `predictions` | One prediction per fan per over (`0-5`, `6-10`, `11+`), scored `10`/`3`/`0` | `UNIQUE (match_id, cycle, user_id, innings, over_number)`, `CHECK (bucket IN ('0-5','6-10','11+'))` |
| `chat_messages` | Persisted moderated fan chat per match | `INDEX (match_id, created_at DESC)` |
| `innings_summaries` | G2 AI innings recap with exactly 3 grounded highlights | `UNIQUE (match_id, cycle, innings)` |
| `push_subscriptions` | Web Push VAPID endpoints for wicket notifications | `UNIQUE (endpoint)`, `INDEX (match_id)` |

## 3. Key Trade-Offs

| Decision | Trade-off Chosen | Why |
|---|---|---|
| **Native `ws` vs Socket.IO** | Native `ws` | Exact match for the required `/ws?matchId=<id>&since=<seq>` JSON contract with zero protocol overhead; `perMessageDeflate: false` + single `JSON.stringify` per tick keeps 50-client fan-out under `15ms` locally (`193ms` spread over public `wss://`). |
| **Dual SQLite / PostgreSQL adapter** | Built-in `node:sqlite` (WAL) locally, `pg` when `DATABASE_URL` is set | Zero-friction startup on Node 22.5+/24+ without native C++ builds or Docker, while cleanly upgrading to Postgres (using `pg_advisory_xact_lock` for monotonic `seq`) in multi-instance production. |
| **Monotonic `seq` + `current_cycle`** | Never reset `seq` when `demo` loops | Reconnecting clients tracking `since=<lastSeq>` never break on match reset; scorecards isolate cleanly per `cycle` and old cycles are pruned to bound storage. |
| **Async AI + grounded fallback** | Fire commentary & summary asynchronously; keep deterministic engines | Live ball fan-out is never blocked by LLM latency, rate limits (`429`), or outages; `verifyNumbersGrounded()` discards any ungrounded LLM numbers. |
| **Rate limit before moderation** | Check `5 msg / 10s` sliding window (`429`) before moderation (`422`) | Prevents abusive floods from exhausting LLM tokens/quotas while still blocking toxic messages immediately. |
| **Awaiting prediction scoring after WS publish** | Publish live ball first, then `await scoreOverPredictions()` | Keeps ball broadcast instantaneous while eliminating the race between `POST /simulate` on ball 6 and an immediate `GET /leaderboard`. |

## 4. Walkthrough Q&A

1. **How a reconnecting fan gets missed balls (`server/src/ws/hub.ts`):** Client reconnects with `since=<lastSeq>`. Server enters `replaying` state, buffers incoming live events, streams DB rows (`seq > since` ASC), drains buffer sorted by `seq` skipping `seq <= lastSentSeq`, then flips to `live`.
2. **How we stop the AI from inventing stats (`server/src/ai/ask.ts`):** Canonical `MATCH_FACTS` JSON from stored balls → upfront refusal of out-of-scope questions → strict JSON system prompt → `verifyNumbersGrounded()` post-check rejecting any number not in `MATCH_FACTS` (falling back to deterministic DB calculation).
3. **What breaks first at 100,000 fans:** (1) Single-node WS sockets/RAM/event-loop fan-out → stateless WS gateway tier with pre-serialized `Buffer` frames; (2) thundering-herd reconnect DB queries → Redis Streams/ring buffer for recent balls; (3) SQLite write lock → Postgres + PgBouncer + Redis Sorted Set leaderboards; (4) LLM RPM/cost → cache `(matchId, lastSeq, normalizedQuestion)`; (5) chat `O(N²)` egress → shard chat into virtual rooms and batch frames.
