import crypto from 'node:crypto';
import { config } from '../config.js';
import { generateBallCommentary } from '../ai/commentary.js';
import { generateInningsSummary } from '../ai/summary.js';
import type { BallRecord, ExtraType, MatchPlayer, MatchRecord, Repository, WicketType } from '../db/types.js';
import type { PubSubBroker } from '../pubsub/types.js';
import type { WebPushService } from '../push/webpush.js';
import { scorePredictionBucket } from './predictions.js';
import { computeScorecard, type ScorecardSnapshot } from './scorecard.js';

export type ForcedOutcome =
  | 'DOT'
  | 'ONE'
  | 'TWO'
  | 'THREE'
  | 'FOUR'
  | 'SIX'
  | 'WICKET'
  | 'WIDE'
  | 'NO_BALL';

interface DeliveryChoice {
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
}

function chooseDelivery(phase: 'powerplay' | 'middle' | 'death', forced?: ForcedOutcome): DeliveryChoice {
  if (forced) {
    switch (forced) {
      case 'DOT':
        return { runsOffBat: 0, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
      case 'ONE':
        return { runsOffBat: 1, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
      case 'TWO':
        return { runsOffBat: 2, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
      case 'THREE':
        return { runsOffBat: 3, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
      case 'FOUR':
        return { runsOffBat: 4, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
      case 'SIX':
        return { runsOffBat: 6, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
      case 'WIDE':
        return { runsOffBat: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false, wicketType: null };
      case 'NO_BALL':
        return { runsOffBat: 1, extras: 1, extraType: 'no_ball', isLegal: false, isWicket: false, wicketType: null };
      case 'WICKET': {
        const types: WicketType[] = ['bowled', 'caught', 'lbw', 'caught_and_bowled', 'stumped', 'run_out'];
        const wicketType = types[Math.floor(Math.random() * types.length)];
        return { runsOffBat: 0, extras: 0, extraType: 'none', isLegal: true, isWicket: true, wicketType };
      }
    }
  }

  // Phase-weighted T20 cricket probabilities
  const r = Math.random();
  const wicketThreshold = phase === 'death' ? 0.085 : phase === 'powerplay' ? 0.055 : 0.048;
  const sixThreshold = wicketThreshold + (phase === 'death' ? 0.12 : phase === 'powerplay' ? 0.07 : 0.055);
  const fourThreshold = sixThreshold + (phase === 'powerplay' ? 0.17 : phase === 'death' ? 0.16 : 0.11);
  const wideThreshold = fourThreshold + 0.035;
  const noBallThreshold = wideThreshold + 0.015;
  const byeThreshold = noBallThreshold + 0.015;
  const threeThreshold = byeThreshold + 0.01;
  const twoThreshold = threeThreshold + 0.08;
  const oneThreshold = twoThreshold + 0.31;

  if (r < wicketThreshold) {
    const types: WicketType[] = ['caught', 'caught', 'bowled', 'lbw', 'caught_and_bowled', 'run_out', 'stumped'];
    return {
      runsOffBat: 0,
      extras: 0,
      extraType: 'none',
      isLegal: true,
      isWicket: true,
      wicketType: types[Math.floor(Math.random() * types.length)],
    };
  }
  if (r < sixThreshold) {
    return { runsOffBat: 6, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  }
  if (r < fourThreshold) {
    return { runsOffBat: 4, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  }
  if (r < wideThreshold) {
    return { runsOffBat: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false, wicketType: null };
  }
  if (r < noBallThreshold) {
    const offBat = Math.random() < 0.25 ? 4 : Math.random() < 0.5 ? 1 : 0;
    return { runsOffBat: offBat, extras: 1, extraType: 'no_ball', isLegal: false, isWicket: false, wicketType: null };
  }
  if (r < byeThreshold) {
    const extraType: ExtraType = Math.random() < 0.5 ? 'bye' : 'leg_bye';
    return { runsOffBat: 0, extras: 1, extraType, isLegal: true, isWicket: false, wicketType: null };
  }
  if (r < threeThreshold) {
    return { runsOffBat: 3, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  }
  if (r < twoThreshold) {
    return { runsOffBat: 2, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  }
  if (r < oneThreshold) {
    return { runsOffBat: 1, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  }
  return { runsOffBat: 0, extras: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
}

function makeEventLabel(c: DeliveryChoice): string {
  if (c.isWicket) return 'W';
  if (c.extraType === 'wide') return c.extras > 1 ? `${c.extras}wd` : 'wd';
  if (c.extraType === 'no_ball') return c.runsOffBat > 0 ? `${c.runsOffBat + c.extras}nb` : 'nb';
  if (c.extraType === 'bye') return `${c.extras}b`;
  if (c.extraType === 'leg_bye') return `${c.extras}lb`;
  return String(c.runsOffBat);
}

interface ActiveState {
  striker: MatchPlayer;
  nonStriker: MatchPlayer;
  nextBatterIdx: number;
  bowler: MatchPlayer;
  lastBowlerId: string | null;
}

function deriveActivePlayers(
  match: MatchRecord,
  scorecard: ScorecardSnapshot,
  inningsBalls: BallRecord[],
): ActiveState {
  const isABattingFirst = match.battingFirstTeam === match.teamA;
  const isABatting = scorecard.currentInnings === 1 ? isABattingFirst : !isABattingFirst;
  const battingXI = isABatting ? match.teamAPlayers : match.teamBPlayers;
  const bowlingXI = isABatting ? match.teamBPlayers : match.teamAPlayers;
  const bowlers = bowlingXI.filter((p) => p.role === 'BOWL' || p.role === 'AR');
  const bowlerPool = bowlers.length >= 4 ? bowlers : bowlingXI.slice(-5);

  const activeInn = scorecard.currentInnings === 2 && scorecard.innings2 ? scorecard.innings2 : scorecard.innings1;
  const usedIds = new Set(activeInn.batting.map((b) => b.playerId));
  const outIds = new Set(activeInn.batting.filter((b) => b.isOut).map((b) => b.playerId));

  // Initial opening pair
  if (inningsBalls.length === 0) {
    return {
      striker: battingXI[0],
      nonStriker: battingXI[1],
      nextBatterIdx: 2,
      bowler: bowlerPool[bowlerPool.length - 1],
      lastBowlerId: null,
    };
  }

  const last = inningsBalls[inningsBalls.length - 1];
  const findBat = (id: string) => battingXI.find((p) => p.id === id) ?? battingXI[0];
  let striker = findBat(last.batterId);
  let nonStriker = findBat(last.nonStrikerId);
  let nextBatterIdx = Math.max(2, usedIds.size);

  const getNextBatter = (): MatchPlayer => {
    for (let i = 0; i < battingXI.length; i++) {
      const candidate = battingXI[i];
      if (!usedIds.has(candidate.id)) {
        usedIds.add(candidate.id);
        nextBatterIdx = i + 1;
        return candidate;
      }
    }
    return battingXI[battingXI.length - 1];
  };

  if (last.isWicket) {
    const outId = last.dismissedBatterId || last.batterId;
    if (striker.id === outId || outIds.has(striker.id)) {
      striker = getNextBatter();
    } else if (nonStriker.id === outId || outIds.has(nonStriker.id)) {
      nonStriker = getNextBatter();
    }
  } else if (last.runsOffBat % 2 === 1 && last.extraType !== 'wide') {
    [striker, nonStriker] = [nonStriker, striker];
  } else if ((last.extraType === 'bye' || last.extraType === 'leg_bye') && last.extras % 2 === 1) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  const overEnded = last.isLegal && last.ballInOver === 6;
  let bowler = bowlingXI.find((p) => p.id === last.bowlerId) ?? bowlerPool[0];
  if (overEnded) {
    [striker, nonStriker] = [nonStriker, striker];
    const nextOverIdx = Math.floor(activeInn.legalBalls / 6);
    bowler = bowlerPool[(bowlerPool.length - 1 - (nextOverIdx % bowlerPool.length) + bowlerPool.length) % bowlerPool.length];
    if (bowler.id === last.bowlerId && bowlerPool.length > 1) {
      bowler = bowlerPool[(nextOverIdx + 1) % bowlerPool.length];
    }
  }

  return { striker, nonStriker, nextBatterIdx, bowler, lastBowlerId: last.bowlerId };
}

export class MatchSimulator {
  private readonly loops = new Map<string, NodeJS.Timeout>();
  private readonly inFlight = new Set<string>();
  private readonly pauseUntil = new Map<string, number>();
  private readonly intervals = new Map<string, number>();
  private readonly paused = new Set<string>();

  constructor(
    private readonly repo: Repository,
    private readonly pubsub: PubSubBroker,
    private readonly webPush: WebPushService,
    private readonly instanceId: string,
  ) {}

  getStatus(matchId: string) {
    return {
      running: this.loops.has(matchId) && !this.paused.has(matchId),
      intervalMs: this.intervals.get(matchId) ?? config.demoIntervalMs,
    };
  }

  startLoop(matchId: string, intervalMs: number = config.demoIntervalMs): void {
    this.stopLoop(matchId);
    this.paused.delete(matchId);
    this.intervals.set(matchId, Math.max(500, intervalMs));

    const timer = setInterval(() => {
      if (this.paused.has(matchId)) return;
      const waitUntil = this.pauseUntil.get(matchId) ?? 0;
      if (Date.now() < waitUntil) return;
      void this.bowlOneBall(matchId).catch((err) => {
        console.error(`[Simulator:${matchId}] Error bowling ball:`, err.message);
      });
    }, Math.max(500, intervalMs));
    timer.unref?.();
    this.loops.set(matchId, timer);
    console.log(`[Simulator] Started always-live loop for match="${matchId}" (${intervalMs}ms/ball)`);
  }

  pause(matchId: string): void {
    this.paused.add(matchId);
  }

  resume(matchId: string, intervalMs?: number): void {
    this.paused.delete(matchId);
    if (!this.loops.has(matchId) || (intervalMs && intervalMs !== this.intervals.get(matchId))) {
      this.startLoop(matchId, intervalMs ?? this.intervals.get(matchId) ?? config.demoIntervalMs);
    }
  }

  stopLoop(matchId: string): void {
    const existing = this.loops.get(matchId);
    if (existing) {
      clearInterval(existing);
      this.loops.delete(matchId);
    }
  }

  stopAll(): void {
    for (const id of this.loops.keys()) {
      this.stopLoop(id);
    }
  }

  async resetCycle(matchId: string): Promise<ScorecardSnapshot | null> {
    const match = await this.repo.getMatch(matchId);
    if (!match) return null;

    const nextCycle = match.currentCycle + 1;
    await this.repo.updateMatchState(matchId, { status: 'live', currentCycle: nextCycle });
    // Keep only the current + previous cycle so storage stays compact while seq stays strictly monotonic forever!
    await this.repo.pruneOldCycles(matchId, Math.max(1, nextCycle - 1));

    const updatedMatch = { ...match, status: 'live' as const, currentCycle: nextCycle };
    const scorecard = computeScorecard(updatedMatch, []);

    await this.pubsub.publish(matchId, {
      type: 'match_reset',
      matchId,
      cycle: nextCycle,
      scorecard,
      originInstanceId: this.instanceId,
      emittedAt: Date.now(),
    });
    return scorecard;
  }

  async bowlOneBall(
    matchId: string,
    forced?: ForcedOutcome,
  ): Promise<{ ball: BallRecord; scorecard: ScorecardSnapshot } | null> {
    if (this.inFlight.has(matchId)) return null;
    this.inFlight.add(matchId);

    try {
      const match = await this.repo.getMatch(matchId);
      if (!match) return null;

      let cycleBalls = await this.repo.getBallsForCycle(matchId, match.currentCycle);
      let scorecard = computeScorecard(match, cycleBalls);

      // If previous match completed, roll into a fresh cycle seamlessly (keeping seq monotonic!)
      if (scorecard.status === 'completed') {
        const nextCycle = match.currentCycle + 1;
        await this.repo.updateMatchState(matchId, { status: 'live', currentCycle: nextCycle });
        await this.repo.pruneOldCycles(matchId, Math.max(1, nextCycle - 1));
        match.currentCycle = nextCycle;
        match.status = 'live';
        cycleBalls = [];
        scorecard = computeScorecard(match, cycleBalls);
        await this.pubsub.publish(matchId, {
          type: 'match_reset',
          matchId,
          cycle: nextCycle,
          scorecard,
          originInstanceId: this.instanceId,
          emittedAt: Date.now(),
        });
      }

      const prevInnings1Completed = scorecard.innings1.completed;
      const innings = scorecard.currentInnings;
      const innBalls = cycleBalls.filter((b) => b.innings === innings);
      const activeInn = innings === 2 && scorecard.innings2 ? scorecard.innings2 : scorecard.innings1;

      const overNumber = Math.min(match.totalOvers, Math.floor(activeInn.legalBalls / 6) + 1);
      const legalCountInOver = activeInn.legalBalls % 6;
      const phase: 'powerplay' | 'middle' | 'death' =
        overNumber <= Math.max(2, Math.floor(match.totalOvers * 0.3))
          ? 'powerplay'
          : overNumber >= Math.max(match.totalOvers - 2, Math.ceil(match.totalOvers * 0.75))
            ? 'death'
            : 'middle';

      const players = deriveActivePlayers(match, scorecard, innBalls);
      const choice = chooseDelivery(phase, forced);
      const isBoundary = choice.runsOffBat === 4;
      const isSix = choice.runsOffBat === 6;
      const ballInOver = choice.isLegal ? legalCountInOver + 1 : Math.min(6, legalCountInOver + 1);

      const isABattingFirst = match.battingFirstTeam === match.teamA;
      const isABatting = innings === 1 ? isABattingFirst : !isABattingFirst;
      const bowlingXI = isABatting ? match.teamBPlayers : match.teamAPlayers;
      const fielder =
        choice.isWicket && (choice.wicketType === 'caught' || choice.wicketType === 'run_out' || choice.wicketType === 'stumped')
          ? bowlingXI[Math.floor(Math.random() * bowlingXI.length)].name
          : null;

      const dismissedBatter = choice.isWicket
        ? choice.wicketType === 'run_out' && Math.random() < 0.35
          ? players.nonStriker
          : players.striker
        : null;

      const ballToInsert: Omit<BallRecord, 'seq'> = {
        id: crypto.randomUUID(),
        matchId,
        cycle: match.currentCycle,
        innings,
        overNumber,
        ballInOver,
        isLegal: choice.isLegal,
        batterId: players.striker.id,
        batterName: players.striker.name,
        nonStrikerId: players.nonStriker.id,
        nonStrikerName: players.nonStriker.name,
        bowlerId: players.bowler.id,
        bowlerName: players.bowler.name,
        runsOffBat: choice.runsOffBat,
        extras: choice.extras,
        extraType: choice.extraType,
        totalRuns: choice.runsOffBat + choice.extras,
        isBoundary,
        isSix,
        isWicket: choice.isWicket,
        wicketType: choice.wicketType,
        dismissedBatterId: dismissedBatter?.id ?? null,
        dismissedBatterName: dismissedBatter?.name ?? null,
        fielderName: fielder,
        eventLabel: makeEventLabel(choice),
        commentary: null,
        commentaryProvider: null,
        createdAt: new Date().toISOString(),
      };

      const persistedBall = await this.repo.insertBall(ballToInsert);
      const updatedCycleBalls = [...cycleBalls, persistedBall];
      const nextScorecard = computeScorecard(match, updatedCycleBalls);

      // 1) Publish live ball IMMEDIATELY (NEVER blocked by AI commentary or push!)
      await this.pubsub.publish(matchId, {
        type: 'ball',
        matchId,
        seq: persistedBall.seq,
        ball: persistedBall,
        scorecard: nextScorecard,
        originInstanceId: this.instanceId,
        emittedAt: Date.now(),
      });

      // 2) Fire-and-forget: AI commentary strictly from ball data (M6a)
      void this.dispatchCommentary(matchId, persistedBall);

      // 3) Fire-and-forget: Wicket alert + Web Push notification (Bonus)
      if (persistedBall.isWicket) {
        const wicketScore = `${nextScorecard.runs}/${nextScorecard.wickets}`;
        void this.pubsub.publish(matchId, {
          type: 'wicket',
          matchId,
          seq: persistedBall.seq,
          batterName: persistedBall.dismissedBatterName ?? persistedBall.batterName,
          bowlerName: persistedBall.bowlerName,
          wicketType: persistedBall.wicketType,
          score: wicketScore,
          overs: nextScorecard.overs,
          originInstanceId: this.instanceId,
          emittedAt: Date.now(),
        });
        void this.webPush.notifyWicket({
          matchId,
          matchTitle: match.shortTitle,
          batterName: persistedBall.dismissedBatterName ?? persistedBall.batterName,
          bowlerName: persistedBall.bowlerName,
          wicketType: persistedBall.wicketType,
          score: wicketScore,
          overs: nextScorecard.overs,
        });
      }

      // 4) Score predictions if this over completed or innings ended (M4)
      // Awaited AFTER live ball WS publish so live feed stays instant while
      // immediate POST /simulate -> GET /leaderboard calls never race.
      const updatedInn = innings === 2 && nextScorecard.innings2 ? nextScorecard.innings2 : nextScorecard.innings1;
      const completedOver =
        (persistedBall.isLegal && persistedBall.ballInOver === 6) || updatedInn.completed;
      if (completedOver) {
        await this.scoreOverPredictions(matchId, match.currentCycle, innings, overNumber, updatedCycleBalls);
      }

      // 5) Check innings end / match end → G2 AI innings summary with 3 highlights
      if (!prevInnings1Completed && nextScorecard.innings1.completed) {
        void this.dispatchInningsSummary(match, match.currentCycle, nextScorecard.innings1);
        this.pauseUntil.set(matchId, Date.now() + 6000);
      } else if (nextScorecard.innings2?.completed && nextScorecard.resultText) {
        await this.repo.updateMatchState(matchId, { status: 'completed' });
        void this.dispatchInningsSummary(match, match.currentCycle, nextScorecard.innings2);
        this.pauseUntil.set(matchId, Date.now() + 10000);
      }

      return { ball: persistedBall, scorecard: nextScorecard };
    } finally {
      this.inFlight.delete(matchId);
    }
  }

  async scoreOverPredictions(
    matchId: string,
    cycle: number,
    innings: 1 | 2,
    overNumber: number,
    cycleBalls: BallRecord[],
  ): Promise<void> {
    const pending = await this.repo.getPendingPredictionsForOver(matchId, cycle, innings, overNumber);
    if (pending.length === 0) return;

    const overBalls = cycleBalls.filter((b) => b.innings === innings && b.overNumber === overNumber);
    const actualRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);

    for (const pred of pending) {
      const { actualBucket, points } = scorePredictionBucket(pred.bucket, actualRuns);
      await this.repo.scorePrediction(pred.id, actualRuns, actualBucket, points);
    }

    const leaderboard = await this.repo.getLeaderboard(matchId, cycle);
    await this.pubsub.publish(matchId, {
      type: 'leaderboard',
      matchId,
      leaderboard,
      originInstanceId: this.instanceId,
      emittedAt: Date.now(),
    });
  }

  private async dispatchCommentary(matchId: string, ball: BallRecord): Promise<void> {
    try {
      const { text, provider } = await generateBallCommentary(ball);
      await this.repo.updateBallCommentary(matchId, ball.seq, text, provider);
      await this.pubsub.publish(matchId, {
        type: 'commentary',
        matchId,
        seq: ball.seq,
        commentary: text,
        provider,
        originInstanceId: this.instanceId,
        emittedAt: Date.now(),
      });
    } catch {
      // Never impact live feed
    }
  }

  private async dispatchInningsSummary(
    match: MatchRecord,
    cycle: number,
    inn: ScorecardSnapshot['innings1'],
  ): Promise<void> {
    try {
      const generated = await generateInningsSummary(match, cycle, inn);
      const saved = await this.repo.saveInningsSummary(generated);
      await this.pubsub.publish(match.id, {
        type: 'innings_summary',
        matchId: match.id,
        summary: saved,
        originInstanceId: this.instanceId,
        emittedAt: Date.now(),
      });
    } catch {
      // Never impact live feed
    }
  }
}
