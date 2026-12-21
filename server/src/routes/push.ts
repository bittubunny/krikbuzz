import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import type { Repository } from '../db/types.js';
import type { WebPushService } from '../push/webpush.js';

const subscribeSchema = z.object({
  matchId: z.string().min(1).max(64).default('demo'),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }),
});

export function createPushRouter(
  repo: Repository,
  webPush: WebPushService,
  optionalAuth: (req: AuthenticatedRequest, res: any, next: any) => void,
) {
  const router = Router();

  router.get('/public-key', (_req, res) => {
    const publicKey = webPush.getPublicKey();
    if (!publicKey) {
      res.status(503).json({ error: 'Web Push is not configured' });
      return;
    }
    res.json({ publicKey });
  });

  router.post('/subscribe', optionalAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = subscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid push subscription' });
        return;
      }
      await repo.upsertPushSubscription({
        id: crypto.randomUUID(),
        endpoint: parsed.data.subscription.endpoint,
        p256dh: parsed.data.subscription.keys.p256dh,
        auth: parsed.data.subscription.keys.auth,
        userId: req.user?.id ?? null,
        matchId: parsed.data.matchId,
      });
      res.status(201).json({ subscribed: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/unsubscribe', async (req, res, next) => {
    try {
      const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
      if (!endpoint) {
        res.status(400).json({ error: 'endpoint is required' });
        return;
      }
      await repo.deletePushSubscription(endpoint);
      res.json({ subscribed: false });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
