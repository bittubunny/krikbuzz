import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import { isPredictionOverLocked } from '../cricket/predictions.js';
import { computeScorecard } from '../cricket/scorecard.js';
import type { Repository } from '../db/types.js';

const predictionSchema = z.object({
  innings: z.union([z.literal(1), z.literal(2)]).or(z.coerce.number().int().min(1).max(2)),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

export function createPredictionsRouter(
  repo: Repository,
  requireAuth: (req: AuthenticatedRequest, res: any, next: any) => void,
) {
  const router = Router({ mergeParams: true });

  // POST /api/matches/:id/predictions { innings, over, bucket }
  router.post('/:id/predictions', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const parsed = predictionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid prediction payload. Expect { innings: 1|2, over: number, bucket: "0-5"|"6-10"|"11+" }',
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const innings = Number(parsed.data.innings) as 1 | 2;
      const overNumber = parsed.data.over;
      const bucket = parsed.data.bucket;

      const cycleBalls = await repo.getBallsForCycle(match.id, match.currentCycle);
      const scorecard = computeScorecard(match, cycleBalls);

      const lockCheck = isPredictionOverLocked(scorecard, innings, overNumber);
      if (lockCheck.locked) {
        res.status(409).json({ error: lockCheck.reason || 'Predictions for this over are locked' });
        return;
      }

      try {
        const prediction = await repo.createPrediction({
          id: crypto.randomUUID(),
          matchId: match.id,
          cycle: match.currentCycle,
          userId: req.user!.id,
          userName: req.user!.name,
          innings,
          overNumber,
          bucket,
        });
        res.status(201).json({ prediction });
      } catch (dbErr: any) {
        const msg = String(dbErr?.message || '');
        if (msg.includes('UNIQUE') || msg.includes('duplicate key') || dbErr?.code === '23505') {
          res.status(409).json({ error: 'You have already submitted a prediction for this over' });
          return;
        }
        throw dbErr;
      }
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/predictions/me
  router.get('/:id/predictions/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const predictions = await repo.getUserPredictions(match.id, match.currentCycle, req.user!.id);
      res.json({ predictions });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/leaderboard
  router.get('/:id/leaderboard', async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const scope = req.query.scope === 'all' ? undefined : match.currentCycle;
      const leaderboard = await repo.getLeaderboard(match.id, scope);
      res.json({ leaderboard, matchId: match.id, cycle: match.currentCycle });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
