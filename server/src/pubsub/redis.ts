import { Redis } from 'ioredis';
import type { EventHandler, MatchEvent, PubSubBroker } from './types.js';

/**
 * Production Redis Pub/Sub broker (G1):
 * Uses two dedicated connections (publisher + subscriber) so every API/WS
 * instance fans out balls, commentary, chat, leaderboards, and summaries to
 * all connected clients across any number of horizontally scaled nodes.
 */
export class RedisPubSub implements PubSubBroker {
  readonly mode = 'redis' as const;
  private readonly pub: Redis;
  private readonly sub: Redis;
  private readonly handlers = new Map<string, Set<EventHandler>>();

  constructor(redisUrl: string) {
    this.pub = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: false,
      enableReadyCheck: true,
    });
    this.sub = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: false,
      enableReadyCheck: true,
    });

    this.sub.on('message', (channel: string, raw: string) => {
      const set = this.handlers.get(channel);
      if (!set || set.size === 0) return;
      try {
        const event = JSON.parse(raw) as MatchEvent;
        for (const handler of set) {
          handler(event);
        }
      } catch (err) {
        console.error('[RedisPubSub] Failed to parse event:', err);
      }
    });

    this.pub.on('error', (err) => console.error('[RedisPubSub:pub] error:', err.message));
    this.sub.on('error', (err) => console.error('[RedisPubSub:sub] error:', err.message));
  }

  private channel(matchId: string): string {
    return `match:${matchId}:events`;
  }

  getPublisherClient(): Redis {
    return this.pub;
  }

  async publish(matchId: string, event: MatchEvent): Promise<void> {
    await this.pub.publish(this.channel(matchId), JSON.stringify(event));
  }

  async subscribe(matchId: string, handler: EventHandler): Promise<void> {
    const ch = this.channel(matchId);
    let set = this.handlers.get(ch);
    const needsSub = !set;
    if (!set) {
      set = new Set();
      this.handlers.set(ch, set);
    }
    set.add(handler);
    if (needsSub) {
      await this.sub.subscribe(ch);
    }
  }

  async unsubscribe(matchId: string, handler: EventHandler): Promise<void> {
    const ch = this.channel(matchId);
    const set = this.handlers.get(ch);
    if (!set) return;
    set.delete(handler);
    if (set.size === 0) {
      this.handlers.delete(ch);
      await this.sub.unsubscribe(ch);
    }
  }

  async close(): Promise<void> {
    this.handlers.clear();
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}
