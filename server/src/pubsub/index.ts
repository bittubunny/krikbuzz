import { InMemoryPubSub } from './memory.js';
import { RedisPubSub } from './redis.js';
import type { PubSubBroker } from './types.js';

export type { MatchEvent, PubSubBroker, EventHandler } from './types.js';
export { InMemoryPubSub, RedisPubSub };

export function createPubSub(redisUrl?: string): PubSubBroker {
  if (redisUrl) {
    console.log('[PubSub] Using Redis pub/sub for horizontal WebSocket scaling');
    return new RedisPubSub(redisUrl);
  }
  console.log('[PubSub] Using in-memory pub/sub (set REDIS_URL to scale across instances)');
  return new InMemoryPubSub();
}
