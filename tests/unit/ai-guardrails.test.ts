import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { askTheMatch, buildMatchFacts, verifyNumbersGrounded } from '../../server/src/ai/ask.js';
import { generateDeterministicCommentary } from '../../server/src/ai/commentary.js';
import { checkDeterministicModeration } from '../../server/src/ai/moderation.js';
import { generateInningsSummary } from '../../server/src/ai/summary.js';
import { buildSeedMatches } from '../../server/src/cricket/roster.js';
import { computeScorecard } from '../../server/src/cricket/scorecard.js';
import type { BallRecord } from '../../server/src/db/types.js';

describe('AI guardrails, commentary, moderation, and summary', () => {
  const match = buildSeedMatches()[0];
  const sampleBalls: BallRecord[] = [
    {
      id: 'b1',
      matchId: 'demo',
      cycle: 1,
      seq: 1,
      innings: 1,
      overNumber: 1,
      ballInOver: 1,
      isLegal: true,
      batterId: 'ind-1',
      batterName: 'Rohit Sharma',
      nonStrikerId: 'ind-2',
      nonStrikerName: 'Shubman Gill',
      bowlerId: 'aus-9',
      bowlerName: 'Mitchell Starc',
      runsOffBat: 6,
      extras: 0,
      extraType: 'none',
      totalRuns: 6,
      isBoundary: false,
      isSix: true,
      isWicket: false,
      wicketType: null,
      dismissedBatterId: null,
      dismissedBatterName: null,
      fielderName: null,
      eventLabel: '6',
      commentary: null,
      commentaryProvider: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'b2',
      matchId: 'demo',
      cycle: 1,
      seq: 2,
      innings: 1,
      overNumber: 1,
      ballInOver: 2,
      isLegal: true,
      batterId: 'ind-1',
      batterName: 'Rohit Sharma',
      nonStrikerId: 'ind-2',
      nonStrikerName: 'Shubman Gill',
      bowlerId: 'aus-9',
      bowlerName: 'Mitchell Starc',
      runsOffBat: 4,
      extras: 0,
      extraType: 'none',
      totalRuns: 4,
      isBoundary: true,
      isSix: false,
      isWicket: false,
      wicketType: null,
      dismissedBatterId: null,
      dismissedBatterName: null,
      fielderName: null,
      eventLabel: '4',
      commentary: null,
      commentaryProvider: null,
      createdAt: new Date().toISOString(),
    },
  ];
  const sc = computeScorecard(match, sampleBalls);

  it('generates grounded one-line commentary strictly from ball data', () => {
    const line = generateDeterministicCommentary(sampleBalls[0]);
    assert.ok(line.includes('Rohit Sharma'));
    assert.ok(line.includes('Mitchell Starc'));
    assert.ok(line.includes('6') || /SIX/i.test(line));
    assert.ok(!line.includes('\n'));
  });

  it('numeric citation verifier rejects hallucinated numbers', () => {
    const facts = buildMatchFacts(match, sc);
    const valid = verifyNumbersGrounded('Rohit Sharma has scored 10 runs off 2 balls.', facts);
    assert.equal(valid.ok, true);

    const hallucinated = verifyNumbersGrounded('Rohit Sharma smashed 87 runs at 154 kmph!', facts);
    assert.equal(hallucinated.ok, false);
    assert.ok(hallucinated.ungrounded.includes('87'));
    assert.ok(hallucinated.ungrounded.includes('154'));
  });

  it('Ask the match answers accurately from DB and refuses unanswerable questions', async () => {
    const ans = await askTheMatch('Who is the top scorer?', match, sc, sampleBalls);
    assert.equal(ans.refused, false);
    assert.equal(ans.grounded, true);
    assert.ok(ans.answer.includes('Rohit Sharma'));
    assert.ok(ans.answer.includes('10'));

    const refused = await askTheMatch('What is the weather forecast in Mumbai?', match, sc, sampleBalls);
    assert.equal(refused.refused, true);

    const refusedPred = await askTheMatch('Who will win this match?', match, sc, sampleBalls);
    assert.equal(refusedPred.refused, true);
  });

  it('moderation blocks abuse, threats, leetspeak, and spam while allowing sports banter', () => {
    assert.equal(checkDeterministicModeration('What a massive six by Rohit!!').allowed, true);
    assert.equal(checkDeterministicModeration('Oh no dropped catch, come on India!').allowed, true);

    assert.equal(checkDeterministicModeration('you are a total idiot').allowed, false);
    assert.equal(checkDeterministicModeration('sh1t bowler get out').allowed, false);
    assert.equal(checkDeterministicModeration('f*ck this team').allowed, false);
    assert.equal(checkDeterministicModeration('I will kill you after the match').allowed, false);
    assert.equal(checkDeterministicModeration('free bitcoin join t.me/scam').allowed, false);
  });

  it('generates G2 innings summary with exactly 3 highlights', async () => {
    const summary = await generateInningsSummary(match, 1, sc.innings1);
    assert.equal(summary.highlights.length, 3);
    assert.ok(summary.headline.length > 0);
    assert.equal(summary.innings, 1);
  });
});
