import { Router } from 'express';
import { z } from 'zod';
import { askTheMatch } from '../ai/ask.js';
import { computeScorecard } from '../cricket/scorecard.js';
import type { Repository } from '../db/types.js';

const askSchema = z.object({
  question: z.string().trim().min(2).max(300),
});

export function createAskRouter(repo: Repository) {
  const router = Router({ mergeParams: true });

  // POST /api/matches/:id/ask { question } -> { answer, grounded, refused, sources, provider }
  router.post('/:id/ask', async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const parsed = askSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide a question (2 to 300 characters)' });
        return;
      }

      const cycleBalls = await repo.getBallsForCycle(match.id, match.currentCycle);
      const scorecard = computeScorecard(match, cycleBalls);
      const result = await askTheMatch(parsed.data.question, match, scorecard, cycleBalls);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
