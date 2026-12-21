import { Router } from 'express';
import { computeScorecard } from '../cricket/scorecard.js';
import type { Repository } from '../db/types.js';

export function createMatchesRouter(repo: Repository) {
  const router = Router();

  // GET /api/matches
  router.get('/', async (_req, res, next) => {
    try {
      const matches = await repo.listMatches();
      const enriched = await Promise.all(
        matches.map(async (m) => {
          const cycleBalls = await repo.getBallsForCycle(m.id, m.currentCycle);
          const sc = computeScorecard(m, cycleBalls);
          return {
            id: m.id,
            title: m.title,
            shortTitle: m.shortTitle,
            format: m.format,
            venue: m.venue,
            totalOvers: m.totalOvers,
            status: sc.status,
            teamA: m.teamA,
            teamAShort: m.teamAShort,
            teamB: m.teamB,
            teamBShort: m.teamBShort,
            tossSummary: m.tossSummary,
            currentCycle: m.currentCycle,
            scorecard: {
              currentInnings: sc.currentInnings,
              runs: sc.runs,
              wickets: sc.wickets,
              overs: sc.overs,
              runRate: sc.runRate,
              target: sc.target,
              resultText: sc.resultText,
              lastSeq: sc.lastSeq,
            },
          };
        }),
      );
      res.json({ matches: enriched });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id
  router.get('/:id', async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const cycleBalls = await repo.getBallsForCycle(match.id, match.currentCycle);
      const scorecard = computeScorecard(match, cycleBalls);
      const summaries = await repo.getInningsSummaries(match.id, match.currentCycle);
      const maxSeq = await repo.getMaxSeq(match.id);
      res.json({ match, scorecard, summaries, maxSeq });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/balls?since=<seq>
  // Required contract: { "balls": [...] } every ball strictly after seq
  router.get('/:id/balls', async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const sinceRaw = req.query.since;
      let sinceSeq = 0;
      if (sinceRaw !== undefined) {
        const parsed = Number(sinceRaw);
        if (!Number.isInteger(parsed) || parsed < 0) {
          res.status(400).json({ error: 'Query parameter "since" must be a non-negative integer' });
          return;
        }
        sinceSeq = parsed;
      }
      const limitRaw = req.query.limit;
      const limit = limitRaw ? Math.min(1000, Math.max(1, Number(limitRaw) || 500)) : 500;
      const balls = await repo.getBallsSince(match.id, sinceSeq, limit);
      res.json({ balls, since: sinceSeq, lastSeq: balls.at(-1)?.seq ?? sinceSeq });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/matches/:id/summaries (G2)
  router.get('/:id/summaries', async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const summaries = await repo.getInningsSummaries(match.id, match.currentCycle);
      res.json({ summaries });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
