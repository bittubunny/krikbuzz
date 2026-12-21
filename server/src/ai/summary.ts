import crypto from 'node:crypto';
import type { InningsScorecard } from '../cricket/scorecard.js';
import type { InningsSummaryRecord, MatchRecord } from '../db/types.js';
import { callLLM } from './provider.js';

/**
 * G2: Generates an innings summary with exactly 3 grounded highlights
 * when an innings ends. Non-blocking; persisted and broadcast via WS.
 */
export async function generateInningsSummary(
  match: MatchRecord,
  cycle: number,
  inn: InningsScorecard,
): Promise<Omit<InningsSummaryRecord, 'createdAt'>> {
  const score = `${inn.runs}/${inn.wickets} (${inn.overs})`;
  const topBat = [...inn.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowl = [...inn.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const biggestOver = [...inn.overSummaries].sort((a, b) => b.runs - a.runs)[0];

  const defaultHighlights: [string, string, string] = [
    topBat
      ? `${topBat.name} led the batting with ${topBat.runs} off ${topBat.balls} balls (${topBat.fours} fours, ${topBat.sixes} sixes, SR ${topBat.strikeRate}).`
      : `${inn.battingTeam} scored ${inn.runs} runs in ${inn.overs} overs at a run rate of ${inn.runRate}.`,
    topBowl && topBowl.wickets > 0
      ? `${topBowl.name} topped the bowling chart with ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs (econ ${topBowl.economy}).`
      : `${inn.bowlingTeam} conceded ${inn.extras.total} extras across ${inn.overs} overs.`,
    biggestOver
      ? `Momentum peaked in Over ${biggestOver.overNumber}, which yielded ${biggestOver.runs} runs (${biggestOver.events.join(' ')}); total boundaries: ${inn.fours} fours and ${inn.sixes} sixes.`
      : `Innings featured ${inn.fours} fours, ${inn.sixes} sixes, and ${inn.extras.total} extras.`,
  ];

  const defaultHeadline =
    inn.innings === 1
      ? `${inn.battingTeam} post ${score} — target set at ${inn.runs + 1}`
      : `${inn.battingTeam} finish on ${score} (${inn.completionReason?.replace('_', ' ') || 'innings complete'})`;

  const facts = {
    battingTeam: inn.battingTeam,
    bowlingTeam: inn.bowlingTeam,
    innings: inn.innings,
    score,
    runRate: inn.runRate,
    fours: inn.fours,
    sixes: inn.sixes,
    extras: inn.extras.total,
    topBatter: topBat ? { name: topBat.name, runs: topBat.runs, balls: topBat.balls, sr: topBat.strikeRate } : null,
    topBowler: topBowl ? { name: topBowl.name, wickets: topBowl.wickets, runs: topBowl.runs, overs: topBowl.overs } : null,
    biggestOver: biggestOver ? { overNumber: biggestOver.overNumber, runs: biggestOver.runs } : null,
  };

  const llmRes = await callLLM({
    system:
      'Write a crisp cricket innings recap strictly from the JSON facts. Return JSON: {"headline": "short <= 14 words", "highlights": ["point 1", "point 2", "point 3"]}. Never invent numbers not in the JSON.',
    user: JSON.stringify(facts),
    maxTokens: 200,
    temperature: 0.25,
    timeoutMs: 6000,
    jsonMode: true,
  });

  if (llmRes?.text) {
    try {
      const parsed = JSON.parse(llmRes.text) as { headline?: string; highlights?: string[] };
      if (parsed.headline && Array.isArray(parsed.highlights) && parsed.highlights.length === 3) {
        return {
          id: crypto.randomUUID(),
          matchId: match.id,
          cycle,
          innings: inn.innings,
          battingTeam: inn.battingTeam,
          score,
          headline: parsed.headline.trim(),
          highlights: [
            String(parsed.highlights[0]).trim(),
            String(parsed.highlights[1]).trim(),
            String(parsed.highlights[2]).trim(),
          ],
          provider: llmRes.provider,
        };
      }
    } catch {
      // Fallback to deterministic summary
    }
  }

  return {
    id: crypto.randomUUID(),
    matchId: match.id,
    cycle,
    innings: inn.innings,
    battingTeam: inn.battingTeam,
    score,
    headline: defaultHeadline,
    highlights: defaultHighlights,
    provider: 'grounded-fallback',
  };
}
