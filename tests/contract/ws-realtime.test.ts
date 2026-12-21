import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import WebSocket from 'ws';
import { createKrikbuzzServer, type ServerBundle } from '../../server/src/app.js';
import { SqliteRepository } from '../../server/src/db/sqlite.js';
import { InMemoryPubSub } from '../../server/src/pubsub/memory.js';

function openClient(wsUrl: string): Promise<{ ws: WebSocket; balls: Array<{ seq: number; replayed?: boolean; receivedAt: number }> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const balls: Array<{ seq: number; replayed?: boolean; receivedAt: number }> = [];
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') {
          balls.push({ seq: msg.seq, replayed: msg.replayed, receivedAt: Date.now() });
        }
      } catch {
        // ignore
      }
    });
    ws.once('open', () => resolve({ ws, balls }));
    ws.once('error', reject);
  });
}

describe('Realtime WebSocket Hub (50 concurrent clients < 1s + reconnect replay)', () => {
  let bundle: ServerBundle;
  let wsBase: string;

  before(async () => {
    const repo = new SqliteRepository(':memory:');
    await repo.init();
    bundle = await createKrikbuzzServer({
      repo,
      pubsub: new InMemoryPubSub(),
      instanceId: 'ws-load-node',
      simulatorEnabled: false,
      seedInitialBalls: 4,
    });
    await new Promise<void>((resolve) => bundle.httpServer.listen(0, '127.0.0.1', () => resolve()));
    const { port } = bundle.httpServer.address() as AddressInfo;
    wsBase = `ws://127.0.0.1:${port}`;
  });

  after(async () => {
    await bundle.close();
  });

  it('delivers every live ball to all 50 clients in under 1 second', async () => {
    const CLIENT_COUNT = 50;
    const clients = await Promise.all(
      Array.from({ length: CLIENT_COUNT }, () => openClient(`${wsBase}/ws?matchId=demo&since=4`)),
    );

    // Wait briefly so all clients flip to live
    await new Promise((r) => setTimeout(r, 80));

    const tSent = Date.now();
    const bowled = await bundle.simulator.bowlOneBall('demo', 'SIX');
    assert.ok(bowled);
    const expectedSeq = bowled.ball.seq; // 5

    // Wait until all 50 receive seq 5 (max 1000ms deadline per rubric!)
    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 1000;
      const check = () => {
        const received = clients.filter((c) => c.balls.some((b) => b.seq === expectedSeq)).length;
        if (received === CLIENT_COUNT) return resolve();
        if (Date.now() > deadline) {
          return reject(new Error(`Only ${received}/${CLIENT_COUNT} clients received seq ${expectedSeq} within 1s`));
        }
        setTimeout(check, 10);
      };
      check();
    });

    const latencies = clients.map((c) => {
      const b = c.balls.find((x) => x.seq === expectedSeq)!;
      return b.receivedAt - tSent;
    });
    const maxLat = Math.max(...latencies);
    assert.ok(maxLat < 1000, `Expected max latency < 1000ms, got ${maxLat}ms`);
    console.log(`[WS Load Test] 50/50 clients received seq=${expectedSeq} in max ${maxLat}ms`);

    clients.forEach((c) => c.ws.close());
  });

  it('replays missed balls strictly in order BEFORE live balls with zero duplicates', async () => {
    // Client previously saw up to seq 5, then disconnects while balls 6, 7, 8 are bowled
    await bundle.simulator.bowlOneBall('demo', 'DOT');
    await bundle.simulator.bowlOneBall('demo', 'ONE');
    await bundle.simulator.bowlOneBall('demo', 'FOUR');

    const reconnecting = await openClient(`${wsBase}/ws?matchId=demo&since=5`);
    // Immediately bowl a live ball (seq 9) while replay is executing!
    await bundle.simulator.bowlOneBall('demo', 'SIX');

    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 1500;
      const check = () => {
        if (reconnecting.balls.length >= 4) return resolve();
        if (Date.now() > deadline) {
          return reject(new Error(`Expected 4 balls (6,7,8,9), got ${JSON.stringify(reconnecting.balls)}`));
        }
        setTimeout(check, 15);
      };
      check();
    });

    const seqs = reconnecting.balls.map((b) => b.seq);
    assert.deepEqual(seqs, [6, 7, 8, 9]);
    assert.equal(new Set(seqs).size, 4); // zero duplicates!
    reconnecting.ws.close();
  });
});
