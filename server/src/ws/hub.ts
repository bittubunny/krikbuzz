import type { IncomingMessage, Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { Repository } from '../db/types.js';
import type { EventHandler, MatchEvent, PubSubBroker } from '../pubsub/types.js';

interface ManagedClient {
  ws: WebSocket;
  matchId: string;
  state: 'replaying' | 'live';
  lastSentSeq: number;
  buffer: MatchEvent[];
  alive: boolean;
}

/**
 * Native WebSocket Hub mounted at /ws?matchId=<id>&since=<seq>.
 *
 * REPLAY-BEFORE-LIVE GUARANTEE (M3 & Walkthrough Question #1):
 * 1. Client attaches with last known `since` seq (default 0).
 * 2. Immediately enters `state = 'replaying'` so any concurrent live events
 *    are pushed into `client.buffer` instead of overtaking replay.
 * 3. Missed balls (`seq > since`) are fetched from persistent DB in `seq ASC`.
 * 4. Missed balls are sent strictly in order, updating `lastSentSeq`.
 * 5. `client.buffer` is drained in `seq ASC`, deduplicating any ball with `seq <= lastSentSeq`.
 * 6. Client flips to `state = 'live'`. Every broadcast JSON is serialized ONCE per tick
 *    to minimize CPU under 50+ or 100k fan-out.
 */
export class WebSocketHub {
  private readonly wss: WebSocketServer;
  private readonly clientsByMatch = new Map<string, Set<ManagedClient>>();
  private readonly brokerHandlers = new Map<string, EventHandler>();
  private readonly heartbeatTimer: NodeJS.Timeout;

  constructor(
    httpServer: Server,
    private readonly repo: Repository,
    private readonly pubsub: PubSubBroker,
    private readonly instanceId: string,
  ) {
    this.wss = new WebSocketServer({
      server: httpServer,
      path: '/ws',
      perMessageDeflate: false, // lowest latency & CPU for massive fan-out
    });

    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      void this.handleConnection(ws, req);
    });

    this.heartbeatTimer = setInterval(() => {
      for (const set of this.clientsByMatch.values()) {
        for (const client of set) {
          if (!client.alive) {
            client.ws.terminate();
            continue;
          }
          client.alive = false;
          if (client.ws.readyState === WebSocket.OPEN) {
            client.ws.ping();
          }
        }
      }
    }, 25_000);
    this.heartbeatTimer.unref?.();
  }

  getConnectedCount(matchId?: string): number {
    if (matchId) return this.clientsByMatch.get(matchId)?.size ?? 0;
    let total = 0;
    for (const set of this.clientsByMatch.values()) total += set.size;
    return total;
  }

  private async ensureMatchSubscription(matchId: string): Promise<void> {
    if (this.brokerHandlers.has(matchId)) return;
    const handler: EventHandler = (event: MatchEvent) => {
      this.broadcastToMatch(matchId, event);
    };
    this.brokerHandlers.set(matchId, handler);
    await this.pubsub.subscribe(matchId, handler);
  }

  private async cleanupMatchSubscriptionIfEmpty(matchId: string): Promise<void> {
    const set = this.clientsByMatch.get(matchId);
    if (set && set.size > 0) return;
    this.clientsByMatch.delete(matchId);
    const handler = this.brokerHandlers.get(matchId);
    if (handler) {
      this.brokerHandlers.delete(matchId);
      await this.pubsub.unsubscribe(matchId, handler);
    }
  }

  private sendRaw(client: ManagedClient, json: string): void {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(json);
    }
  }

  private broadcastToMatch(matchId: string, event: MatchEvent): void {
    const set = this.clientsByMatch.get(matchId);
    if (!set || set.size === 0) return;

    // Serialize ONCE for all connected clients on this node!
    const serialized = JSON.stringify(event);

    for (const client of set) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (client.state === 'replaying') {
        client.buffer.push(event);
        continue;
      }
      if (event.type === 'ball') {
        if (event.seq <= client.lastSentSeq) continue; // strict dedup
        client.lastSentSeq = event.seq;
      }
      client.ws.send(serialized);
    }
  }

  private async handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
    const host = req.headers.host || 'localhost';
    let url: URL;
    try {
      url = new URL(req.url || '/ws', `http://${host}`);
    } catch {
      ws.close(1008, 'Invalid URL');
      return;
    }

    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const sinceRaw = url.searchParams.get('since');
    const sinceSeq =
      sinceRaw !== null && /^\d+$/.test(sinceRaw) ? Math.max(0, Number.parseInt(sinceRaw, 10)) : 0;

    const match = await this.repo.getMatch(matchId);
    if (!match) {
      ws.send(JSON.stringify({ type: 'error', message: `Match "${matchId}" not found` }));
      ws.close(1008, 'Match not found');
      return;
    }

    const client: ManagedClient = {
      ws,
      matchId,
      state: 'replaying',
      lastSentSeq: sinceSeq,
      buffer: [],
      alive: true,
    };

    let set = this.clientsByMatch.get(matchId);
    if (!set) {
      set = new Set();
      this.clientsByMatch.set(matchId, set);
    }
    set.add(client);

    ws.on('pong', () => {
      client.alive = true;
    });

    ws.on('close', () => {
      const matchSet = this.clientsByMatch.get(matchId);
      if (matchSet) {
        matchSet.delete(client);
        void this.cleanupMatchSubscriptionIfEmpty(matchId);
      }
    });

    ws.on('error', () => {
      ws.terminate();
    });

    // Optional client-initiated ping/resync message support
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; since?: number };
        if (msg.type === 'ping') {
          this.sendRaw(client, JSON.stringify({ type: 'pong', ts: Date.now() }));
        } else if (msg.type === 'resync' && typeof msg.since === 'number' && Number.isFinite(msg.since)) {
          void this.replayMissedBalls(client, Math.max(0, Math.floor(msg.since)));
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    await this.ensureMatchSubscription(matchId);

    // Send initial connection ack (non-ball message so ball stream starts cleanly)
    this.sendRaw(
      client,
      JSON.stringify({
        type: 'connected',
        matchId,
        since: sinceSeq,
        instanceId: this.instanceId,
        pubsubMode: this.pubsub.mode,
        ts: Date.now(),
      }),
    );

    await this.replayMissedBalls(client, sinceSeq);
  }

  private async replayMissedBalls(client: ManagedClient, sinceSeq: number): Promise<void> {
    client.state = 'replaying';
    client.lastSentSeq = sinceSeq;

    try {
      const missed = await this.repo.getBallsSince(client.matchId, sinceSeq, 1000);
      for (const ball of missed) {
        if (client.ws.readyState !== WebSocket.OPEN) return;
        if (ball.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = ball.seq;
        // Include top-level "type": "ball" and integer "seq" per Required Contract!
        this.sendRaw(
          client,
          JSON.stringify({
            type: 'ball',
            matchId: client.matchId,
            seq: ball.seq,
            replayed: true,
            ball,
            emittedAt: Date.now(),
          }),
        );
      }

      // Drain buffered live events in strict order, deduplicating any already replayed
      while (client.buffer.length > 0) {
        const batch = client.buffer.splice(0, client.buffer.length);
        batch.sort((a, b) => {
          const seqA = 'seq' in a ? a.seq : Number.MAX_SAFE_INTEGER;
          const seqB = 'seq' in b ? b.seq : Number.MAX_SAFE_INTEGER;
          return seqA - seqB;
        });
        for (const ev of batch) {
          if (client.ws.readyState !== WebSocket.OPEN) return;
          if (ev.type === 'ball') {
            if (ev.seq <= client.lastSentSeq) continue;
            client.lastSentSeq = ev.seq;
          }
          this.sendRaw(client, JSON.stringify(ev));
        }
      }

      client.state = 'live';
    } catch (err) {
      console.error('[WebSocketHub] Replay error:', err);
      client.state = 'live';
    }
  }

  async close(): Promise<void> {
    clearInterval(this.heartbeatTimer);
    for (const set of this.clientsByMatch.values()) {
      for (const c of set) c.ws.close(1001, 'Server shutting down');
    }
    this.clientsByMatch.clear();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
  }
}
