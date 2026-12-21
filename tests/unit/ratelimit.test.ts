import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SlidingWindowRateLimiter } from '../../server/src/ratelimit/sliding.js';

describe('SlidingWindowRateLimiter (5 messages / 10 seconds)', () => {
  it('allows exactly 5 messages in 10s, blocks the 6th, and recovers after window slides', async () => {
    const rl = new SlidingWindowRateLimiter(5, 10_000);
    const t0 = 1_000_000;

    for (let i = 0; i < 5; i++) {
      const r = await rl.check('u1', t0 + i * 100);
      assert.equal(r.allowed, true);
    }

    const sixth = await rl.check('u1', t0 + 500);
    assert.equal(sixth.allowed, false);
    assert.ok(sixth.retryAfterMs > 0);

    // Independent user is unaffected
    assert.equal((await rl.check('u2', t0 + 500)).allowed, true);

    // After 10 seconds elapse from first message, window slides open
    const after = await rl.check('u1', t0 + 10_001);
    assert.equal(after.allowed, true);
  });
});
