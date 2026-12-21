import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildSeedMatches } from '../../server/src/cricket/roster.js';
import { calcRunRate, computeScorecard, formatOvers } from '../../server/src/cricket/scorecard.js';
import type { BallRecord } from '../../server/src/db/types.js';

function makeBall(overrides: Partial<BallRecord> & { seq: number }): BallRecord {
  return {
    id: `b-${overrides.seq}`,
    matchId: 'demo',
    cycle: 1,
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
    runsOffBat: 0,
    extras: 0,
    extraType: 'none',
    totalRuns: 0,
    isBoundary: false,
    isSix: false,
    isWicket: false,
    wicketType: null,
    dismissedBatterId: null,
    dismissedBatterName: null,
    fielderName: null,
    eventLabel: '0',
    commentary: null,
    commentaryProvider: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Scorecard engine', () => {
  const match = buildSeedMatches()[0];

  it('formats overs strictly from legal balls', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(1), '0.1');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(13), '2.1');
  });

  it('calculates run rate safely including zero legal balls', () => {
    assert.equal(calcRunRate(10, 0), 0);
    assert.equal(calcRunRate(12, 6), 12);
    assert.equal(calcRunRate(15, 10), 9);
  });

  it('excludes wides/no-balls from legal ball count and tracks batter/bowler stats accurately', () => {
    const balls: BallRecord[] = [
      makeBall({ seq: 1, ballInOver: 1, runsOffBat: 4, totalRuns: 4, isBoundary: true, eventLabel: '4' }),
      // Wide: NOT legal, NOT a ball faced by batter, +1 extra to bowler & team
      makeBall({ seq: 2, ballInOver: 2, isLegal: false, extras: 1, extraType: 'wide', totalRuns: 1, eventLabel: 'wd' }),
      // No ball + 1 off bat: NOT legal, DOES count as ball faced, +2 total
      makeBall({ seq: 3, ballInOver: 2, isLegal: false, runsOffBat: 1, extras: 1, extraType: 'no_ball', totalRuns: 2, eventLabel: '2nb' }),
      // Bye: legal, NOT charged to bowler runs
      makeBall({ seq: 4, ballInOver: 2, isLegal: true, extras: 2, extraType: 'bye', totalRuns: 2, eventLabel: '2b' }),
      // Six
      makeBall({ seq: 5, ballInOver: 3, isLegal: true, runsOffBat: 6, totalRuns: 6, isSix: true, eventLabel: '6' }),
      // Wicket
      makeBall({
        seq: 6,
        ballInOver: 4,
        isLegal: true,
        isWicket: true,
        wicketType: 'caught',
        dismissedBatterId: 'ind-1',
        dismissedBatterName: 'Rohit Sharma',
        fielderName: 'Pat Cummins',
        eventLabel: 'W',
      }),
    ];

    const sc = computeScorecard(match, balls);
    assert.equal(sc.runs, 15);
    assert.equal(sc.wickets, 1);
    assert.equal(sc.legalBalls, 4);
    assert.equal(sc.overs, '0.4');
    assert.equal(sc.runRate, 22.5);

    const rohit = sc.innings1.batting.find((b) => b.name === 'Rohit Sharma')!;
    assert.equal(rohit.runs, 11); // 4 + 1 + 6
    assert.equal(rohit.balls, 5); // wide excluded!
    assert.equal(rohit.fours, 1);
    assert.equal(rohit.sixes, 1);
    assert.equal(rohit.isOut, true);
    assert.equal(rohit.dismissal, 'c Pat Cummins b Mitchell Starc');

    const starc = sc.innings1.bowling.find((bw) => bw.name === 'Mitchell Starc')!;
    assert.equal(starc.legalBalls, 4);
    assert.equal(starc.overs, '0.4');
    assert.equal(starc.runs, 13); // 15 total minus 2 byes
    assert.equal(starc.wickets, 1);
    assert.equal(starc.wides, 1);
    assert.equal(starc.noBalls, 1);

    assert.equal(sc.innings1.fallOfWickets.length, 1);
    assert.equal(sc.innings1.fallOfWickets[0].score, 15);
    assert.equal(sc.innings1.fallOfWickets[0].overs, '0.4');
  });

  it('detects maiden overs accurately', () => {
    const balls: BallRecord[] = [1, 2, 3, 4, 5, 6].map((i) =>
      makeBall({ seq: i, overNumber: 1, ballInOver: i, isLegal: true, runsOffBat: 0, totalRuns: 0 }),
    );
    const sc = computeScorecard(match, balls);
    assert.equal(sc.overs, '1.0');
    assert.equal(sc.innings1.bowling[0].maidens, 1);
    assert.equal(sc.innings1.bowling[0].dots, 6);
    assert.deepEqual(sc.completedOvers, ['1:1']);
  });
});
