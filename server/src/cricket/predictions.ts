import type { PredictionBucket } from '../db/types.js';
import type { ScorecardSnapshot } from './scorecard.js';

export const PREDICTION_BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function runsToBucket(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function bucketIndex(bucket: PredictionBucket): number {
  return PREDICTION_BUCKETS.indexOf(bucket);
}

/**
 * Scoring rule (M4):
 * - 10 points for the exact bucket
 * - 3 points for the adjacent ("next one") bucket
 * - 0 points otherwise
 */
export function scorePredictionBucket(
  predicted: PredictionBucket,
  actualRuns: number,
): { actualBucket: PredictionBucket; points: number } {
  const actualBucket = runsToBucket(actualRuns);
  const diff = Math.abs(bucketIndex(predicted) - bucketIndex(actualBucket));
  const points = diff === 0 ? 10 : diff === 1 ? 3 : 0;
  return { actualBucket, points };
}

/**
 * Locking rule (M4):
 * A prediction for (innings, over) is locked as soon as that over has started
 * (any delivery bowled in that over, OR innings already moved past it, OR match completed).
 */
export function isPredictionOverLocked(
  scorecard: ScorecardSnapshot,
  innings: 1 | 2,
  overNumber: number,
): { locked: boolean; reason?: string } {
  if (scorecard.status === 'completed') {
    return { locked: true, reason: 'Match has already completed' };
  }
  if (overNumber < 1 || overNumber > scorecard.totalOvers) {
    return { locked: true, reason: `Over must be between 1 and ${scorecard.totalOvers}` };
  }
  if (innings < scorecard.currentInnings) {
    return { locked: true, reason: `Innings ${innings} has already ended` };
  }
  if (innings === scorecard.currentInnings) {
    if (scorecard.startedOvers.includes(`${innings}:${overNumber}`)) {
      return { locked: true, reason: `Over ${overNumber} has already started and predictions are locked` };
    }
    const active = innings === 1 ? scorecard.innings1 : scorecard.innings2;
    if (active && active.completed) {
      return { locked: true, reason: `Innings ${innings} is already complete` };
    }
    if (active && active.legalBalls >= overNumber * 6) {
      return { locked: true, reason: `Over ${overNumber} has already ended` };
    }
  }
  return { locked: false };
}
