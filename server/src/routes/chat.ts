import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { moderateChatMessage } from '../ai/moderation.js';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import type { Repository } from '../db/types.js';
import type { PubSubBroker } from '../pubsub/types.js';
import type { SlidingWindowRateLimiter } from '../ratelimit/sliding.js';

const chatSchema = z.object({
  text: z.string().trim().min(1).max(500),
});

export function createChatRouter(
  repo: Repository,
  pubsub: PubSubBroker,
  rateLimiter: SlidingWindowRateLimiter,
  instanceId: string,
  requireAuth: (req: AuthenticatedRequest, res: any, next: any) => void,
) {
  const router = Router({ mergeParams: true });

  // GET /api/matches/:id/chat
  router.get('/:id/chat', async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      const messages = await repo.getRecentChatMessages(match.id, limit);
      res.json({ messages });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/matches/:id/chat { text }
  // Rate limit: 5 messages per 10 seconds -> HTTP 429
  // AI moderation: blocks abuse/threats/spam -> HTTP 422
  router.post('/:id/chat', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Message text must be between 1 and 500 characters' });
        return;
      }

      // Check sliding-window rate limit FIRST (5 messages / 10 seconds)
      const rl = await rateLimiter.check(`chat:${match.id}:${req.user!.id}`);
      if (!rl.allowed) {
        const retrySec = Math.ceil(rl.retryAfterMs / 1000);
        res.setHeader('Retry-After', String(retrySec));
        res.status(429).json({
          error: `Rate limit exceeded: max 5 messages per 10 seconds. Try again in ${retrySec}s.`,
          retryAfterMs: rl.retryAfterMs,
        });
        return;
      }

      // Two-stage moderation (deterministic rules + LLM) -> HTTP 422 on abuse
      const moderation = await moderateChatMessage(parsed.data.text);
      if (!moderation.allowed) {
        res.status(422).json({
          error: 'Message blocked by AI moderation',
          reason: moderation.reason || 'Abusive or inappropriate content',
          provider: moderation.provider,
        });
        return;
      }

      const message = await repo.insertChatMessage({
        id: crypto.randomUUID(),
        matchId: match.id,
        userId: req.user!.id,
        userName: req.user!.name,
        userRole: req.user!.role,
        text: parsed.data.text,
      });

      await pubsub.publish(match.id, {
        type: 'chat',
        matchId: match.id,
        message,
        originInstanceId: instanceId,
        emittedAt: Date.now(),
      });

      res.status(201).json({ message, remainingInWindow: rl.remaining });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
