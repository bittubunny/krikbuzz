import { EventEmitter } from 'node:events';
import type { EventHandler, MatchEvent, PubSubBroker } from './types.js';

/**
 * Shared in-process Pub/Sub broker used when REDIS_URL is not configured.
 * Also supports passing a shared EventEmitter across multiple server instances
 * in tests to verify exact cross-instance fan-out semantics without Docker.
 */
export class InMemoryPubSub implements PubSubBroker {
  readonly mode = 'memory' as const;
  private readonly bus: EventEmitter;

  constructor(sharedEmitter?: EventEmitter) {
    this.bus = sharedEmitter ?? new EventEmitter();
    this.bus.setMaxListeners(0);
  }

  private channel(matchId: string): string {
    return `match:${matchId}:events`;
  }

  async publish(matchId: string, event: MatchEvent): Promise<void> {
    this.bus.emit(this.channel(matchId), event);
  }

  async subscribe(matchId: string, handler: EventHandler): Promise<void> {
    this.bus.on(this.channel(matchId), handler);
  }

  async unsubscribe(matchId: string, handler: EventHandler): Promise<void> {
    this.bus.off(this.channel(matchId), handler);
  }

  async close(): Promise<void> {
    // Only clear listeners if we own the emitter; caller handles shared cleanup
    this.bus.removeAllListeners();
  }
}
