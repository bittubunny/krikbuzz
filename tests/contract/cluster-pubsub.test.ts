import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import WebSocket from 'ws';
import { createKrikbuzzServer, type ServerBundle } from '../../server/src/app.js';
import { SqliteRepository } from '../../server/src/db/sqlite.js';
import { InMemoryPubSub } from '../../server/src/pubsub/memory.js';

describe('G1: 2-Instance Horizontal WebSocket Scaling via Pub/Sub', () => {
  let node1: ServerBundle;
  let node2: ServerBundle;
  let repo: SqliteRepository;
  let sharedBus: EventEmitter;
  let ws2Url: string;

  before(async () => {
    repo = new SqliteRepository(':memory:');
    await repo.init();
    sharedBus = new EventEmitter();
    sharedBus.setMaxListeners(0);

    node1 = await createKrikbuzzServer({
      repo,
      pubsub: new InMemoryPubSub(sharedBus),
      instanceId: 'api-1',
      simulatorEnabled: false,
      seedInitialBalls: 2,
    });
    node2 = await createKrikbuzzServer({
      repo,
      pubsub: new InMemoryPubSub(sharedBus),
      instanceId: 'api-2',
      simulatorEnabled: false,
      seedInitialBalls: 0,
    });

    await new Promise<void>((r) => node1.httpServer.listen(0, '127.0.0.1', () => r()));
    await new Promise<void>((r) => node2.httpServer.listen(0, '127.0.0.1', () => r()));
    const { port } = node2.httpServer.address() as AddressInfo;
    ws2Url = `ws://127.0.0.1:${port}/ws?matchId=demo&since=2`;
  });

  after(async () => {
    await node1.close();
    await node2.close();
    await repo.close();
  });

  it('fans out a ball produced on api-1 to a WebSocket fan connected to api-2', async () => {
    const ws = new WebSocket(ws2Url);
    await new Promise<void>((resolve) => ws.once('open', () => resolve()));

    const received = new Promise<{ seq: number; originInstanceId: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for cross-instance ball')), 1000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball' && msg.seq === 3) {
          clearTimeout(timer);
          resolve(msg);
        }
      });
    });

    // Producer runs on api-1 ONLY
    await node1.simulator.bowlOneBall('demo', 'FOUR');
    const ballEvent = await received;
    assert.equal(ballEvent.seq, 3);
    assert.equal(ballEvent.originInstanceId, 'api-1');

    ws.close();
  });
});
