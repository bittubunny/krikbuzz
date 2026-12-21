import type { Redis } from 'ioredis';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

/**
 * Sliding window rate limiter (M5: 5 messages per 10 seconds per user per match).
 * Uses Redis sorted set atomically when Redis is configured, or in-memory Map locally.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly maxEvents: number,
    private readonly windowMs: number,
    private readonly redis?: Redis,
  ) {}

  async check(key: string, nowMs: number = Date.now()): Promise<RateLimitResult> {
    if (this.redis) {
      return this.checkRedis(key, nowMs);
    }
    return this.checkMemory(key, nowMs);
  }

  checkMemory(key: string, nowMs: number = Date.now()): RateLimitResult {
    const cutoff = nowMs - this.windowMs;
    const list = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (list.length >= this.maxEvents) {
      const oldest = list[0];
      const retryAfterMs = Math.max(100, oldest + this.windowMs - nowMs);
      this.buckets.set(key, list);
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    list.push(nowMs);
    this.buckets.set(key, list);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxEvents - list.length),
      retryAfterMs: 0,
    };
  }

  private async checkRedis(key: string, nowMs: number): Promise<RateLimitResult> {
    const r = this.redis!;
    const redisKey = `rl:${key}`;
    const cutoff = nowMs - this.windowMs;
    const member = `${nowMs}:${Math.random().toString(36).slice(2, 8)}`;

    try {
      const pipeline = r.multi();
      pipeline.zremrangebyscore(redisKey, 0, cutoff);
      pipeline.zcard(redisKey);
      pipeline.zrange(redisKey, 0, 0, 'WITHSCORES');
      const results = await pipeline.exec();
      const count = Number(results?.[1]?.[1] ?? 0);
      if (count >= this.maxEvents) {
        const range = results?.[2]?.[1] as string[] | undefined;
        const oldest = range && range[1] ? Number(range[1]) : nowMs;
        return {
          allowed: false,
          remaining: 0,
          retryAfterMs: Math.max(100, oldest + this.windowMs - nowMs),
        };
      }
      await r.multi().zadd(redisKey, nowMs, member).pexpire(redisKey, this.windowMs + 1000).exec();
      return {
        allowed: true,
        remaining: Math.max(0, this.maxEvents - count - 1),
        retryAfterMs: 0,
      };
    } catch {
      return this.checkMemory(key, nowMs);
    }
  }

  reset(key?: string): void {
    if (key) this.buckets.delete(key);
    else this.buckets.clear();
  }
}
