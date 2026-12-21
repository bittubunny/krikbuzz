import { Router } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import type { ForcedOutcome, MatchSimulator } from '../cricket/simulator.js';
import type { Repository } from '../db/types.js';

const simulateSchema = z
  .object({
    action: z.enum(['ball', 'over', 'start', 'pause', 'reset', 'speed']).default('ball'),
    outcome: z.enum(['DOT', 'ONE', 'TWO', 'THREE', 'FOUR', 'SIX', 'WICKET', 'WIDE', 'NO_BALL']).optional(),
    intervalMs: z.coerce.number().int().min(500).max(15000).optional(),
  })
  .optional()
  .default({ action: 'ball' });

export function createAdminRouter(
  repo: Repository,
  simulator: MatchSimulator,
  requireAdmin: (req: AuthenticatedRequest, res: any, next: any) => void,
) {
  const router = Router({ mergeParams: true });

  // POST /api/matches/:id/simulate — ADMIN ONLY (401 if unauth, 403 if fan)
  router.post('/:id/simulate', requireAdmin, async (req: AuthenticatedRequest, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const parsed = simulateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid simulate command', details: parsed.error.flatten().fieldErrors });
        return;
      }

      const { action, outcome, intervalMs } = parsed.data;

      if (action === 'pause') {
        simulator.pause(match.id);
        res.json({ ok: true, action: 'pause', simulator: simulator.getStatus(match.id) });
        return;
      }

      if (action === 'start' || action === 'speed') {
        simulator.resume(match.id, intervalMs);
        res.json({ ok: true, action, simulator: simulator.getStatus(match.id) });
        return;
      }

      if (action === 'reset') {
        const scorecard = await simulator.resetCycle(match.id);
        res.json({ ok: true, action: 'reset', scorecard, simulator: simulator.getStatus(match.id) });
        return;
      }

      if (action === 'over') {
        const bowled = [];
        for (let i = 0; i < 6; i++) {
          const result = await simulator.bowlOneBall(match.id);
          if (result) bowled.push(result.ball);
        }
        res.json({
          ok: true,
          action: 'over',
          ballsBowled: bowled.length,
          lastSeq: bowled.at(-1)?.seq ?? null,
          simulator: simulator.getStatus(match.id),
        });
        return;
      }

      // Default: bowl 1 ball immediately
      const result = await simulator.bowlOneBall(match.id, outcome as ForcedOutcome | undefined);
      if (!result) {
        res.status(409).json({ error: 'Another delivery is currently in progress for this match' });
        return;
      }
      res.status(201).json({
        ok: true,
        action: 'ball',
        ball: result.ball,
        scorecard: result.scorecard,
        simulator: simulator.getStatus(match.id),
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/simulator (admin-visible status check)
  router.get('/:id/simulator', requireAdmin, (req, res) => {
    res.json({ matchId: req.params.id, simulator: simulator.getStatus(req.params.id) });
  });

  return router;
}
