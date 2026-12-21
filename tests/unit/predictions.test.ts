import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isPredictionOverLocked,
  runsToBucket,
  scorePredictionBucket,
} from '../../server/src/cricket/predictions.js';
import { buildSeedMatches } from '../../server/src/cricket/roster.js';
import { computeScorecard } from '../../server/src/cricket/scorecard.js';
import type { BallRecord } from '../../server/src/db/types.js';

describe('Predictions engine', () => {
  it('maps runs to correct buckets', () => {
    assert.equal(runsToBucket(0), '0-5');
    assert.equal(runsToBucket(5), '0-5');
    assert.equal(runsToBucket(6), '6-10');
    assert.equal(runsToBucket(10), '6-10');
    assert.equal(runsToBucket(11), '11+');
    assert.equal(runsToBucket(24), '11+');
  });

  it('scores 10 for exact, 3 for adjacent, 0 for opposite', () => {
    assert.deepEqual(scorePredictionBucket('0-5', 4), { actualBucket: '0-5', points: 10 });
    assert.deepEqual(scorePredictionBucket('0-5', 8), { actualBucket: '6-10', points: 3 });
    assert.deepEqual(scorePredictionBucket('0-5', 14), { actualBucket: '11+', points: 0 });
    assert.deepEqual(scorePredictionBucket('6-10', 3), { actualBucket: '0-5', points: 3 });
    assert.deepEqual(scorePredictionBucket('6-10', 10), { actualBucket: '6-10', points: 10 });
    assert.deepEqual(scorePredictionBucket('6-10', 11), { actualBucket: '11+', points: 3 });
    assert.deepEqual(scorePredictionBucket('11+', 18), { actualBucket: '11+', points: 10 });
    assert.deepEqual(scorePredictionBucket('11+', 7), { actualBucket: '6-10', points: 3 });
    assert.deepEqual(scorePredictionBucket('11+', 2), { actualBucket: '0-5', points: 0 });
  });

  it('locks predictions immediately once an over starts (even on a wide)', () => {
    const match = buildSeedMatches()[0];
    const empty = computeScorecard(match, []);
    assert.equal(isPredictionOverLocked(empty, 1, 1).locked, false);
    assert.equal(isPredictionOverLocked(empty, 1, 2).locked, false);

    const wideFirstBall: BallRecord = {
      id: 'w1',
      matchId: 'demo',
      cycle: 1,
      seq: 1,
      innings: 1,
      overNumber: 1,
      ballInOver: 1,
      isLegal: false,
      batterId: 'ind-1',
      batterName: 'Rohit Sharma',
      nonStrikerId: 'ind-2',
      nonStrikerName: 'Shubman Gill',
      bowlerId: 'aus-9',
      bowlerName: 'Mitchell Starc',
      runsOffBat: 0,
      extras: 1,
      extraType: 'wide',
      totalRuns: 1,
      isBoundary: false,
      isSix: false,
      isWicket: false,
      wicketType: null,
      dismissedBatterId: null,
      dismissedBatterName: null,
      fielderName: null,
      eventLabel: 'wd',
      commentary: null,
      commentaryProvider: null,
      createdAt: new Date().toISOString(),
    };

    const started = computeScorecard(match, [wideFirstBall]);
    assert.equal(isPredictionOverLocked(started, 1, 1).locked, true);
    assert.equal(isPredictionOverLocked(started, 1, 2).locked, false);
    assert.equal(isPredictionOverLocked(started, 2, 1).locked, false);
  });
});
