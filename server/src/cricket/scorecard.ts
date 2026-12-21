import type { BallRecord, MatchRecord } from '../db/types.js';

export interface BatterStats {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string; // "not out", "b Bumrah", "c Head b Starc"
  onStrike: boolean;
}

export interface BowlerStats {
  playerId: string;
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  dots: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  batterName: string;
  bowlerName: string;
  wicketType: string | null;
}

export interface ExtrasBreakdown {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  total: number;
}

export interface OverSummary {
  overNumber: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  events: string[];
  bowlerName: string;
}

export interface InningsScorecard {
  innings: 1 | 2;
  battingTeam: string;
  battingTeamShort: string;
  bowlingTeam: string;
  bowlingTeamShort: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: ExtrasBreakdown;
  batting: BatterStats[];
  bowling: BowlerStats[];
  fallOfWickets: FallOfWicket[];
  overSummaries: OverSummary[];
  fours: number;
  sixes: number;
  currentPartnership: { runs: number; balls: number };
  lastSeq: number;
  completed: boolean;
  completionReason: string | null;
}

export interface ScorecardSnapshot {
  matchId: string;
  cycle: number;
  status: MatchRecord['status'];
  totalOvers: number;
  currentInnings: 1 | 2;
  // Top-level convenience fields matching current innings (required by M2)
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  lastSeq: number;
  currentOver: number;
  nextPredictableOver: { innings: 1 | 2; over: number } | null;
  startedOvers: string[]; // e.g. ["1:1", "1:2"]
  completedOvers: string[];
  recentBalls: BallRecord[];
  innings1: InningsScorecard;
  innings2: InningsScorecard | null;
  activeBatters: { striker: BatterStats | null; nonStriker: BatterStats | null };
  activeBowler: BowlerStats | null;
}

export function formatOvers(legalBalls: number): string {
  const completed = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completed}.${rem}`;
}

export function calcRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

function getTeamMeta(match: MatchRecord, innings: 1 | 2) {
  const isABattingFirst = match.battingFirstTeam === match.teamA;
  const isABatting = innings === 1 ? isABattingFirst : !isABattingFirst;
  return {
    battingTeam: isABatting ? match.teamA : match.teamB,
    battingTeamShort: isABatting ? match.teamAShort : match.teamBShort,
    bowlingTeam: isABatting ? match.teamB : match.teamA,
    bowlingTeamShort: isABatting ? match.teamBShort : match.teamAShort,
  };
}

function formatDismissal(b: BallRecord): string {
  switch (b.wicketType) {
    case 'bowled':
      return `b ${b.bowlerName}`;
    case 'lbw':
      return `lbw b ${b.bowlerName}`;
    case 'caught':
      return b.fielderName ? `c ${b.fielderName} b ${b.bowlerName}` : `c & b ${b.bowlerName}`;
    case 'caught_and_bowled':
      return `c & b ${b.bowlerName}`;
    case 'stumped':
      return b.fielderName ? `st ${b.fielderName} b ${b.bowlerName}` : `st b ${b.bowlerName}`;
    case 'run_out':
      return b.fielderName ? `run out (${b.fielderName})` : 'run out';
    default:
      return `out b ${b.bowlerName}`;
  }
}

function buildInningsScorecard(
  match: MatchRecord,
  innings: 1 | 2,
  balls: BallRecord[],
  target: number | null,
): InningsScorecard {
  const meta = getTeamMeta(match, innings);
  const batterMap = new Map<string, BatterStats>();
  const batterOrder: string[] = [];
  const bowlerMap = new Map<string, BowlerStats>();
  const bowlerOrder: string[] = [];
  const fallOfWickets: FallOfWicket[] = [];
  const overMap = new Map<number, OverSummary & { runsConcededByBowler: number }>();

  const extras: ExtrasBreakdown = { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 };
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  let pRuns = 0;
  let pBalls = 0;
  let lastStrikerId: string | null = null;
  let lastSeq = 0;

  const ensureBatter = (id: string, name: string): BatterStats => {
    let b = batterMap.get(id);
    if (!b) {
      b = {
        playerId: id,
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: 'not out',
        onStrike: false,
      };
      batterMap.set(id, b);
      batterOrder.push(id);
    }
    return b;
  };

  const ensureBowler = (id: string, name: string): BowlerStats => {
    let bw = bowlerMap.get(id);
    if (!bw) {
      bw = {
        playerId: id,
        name,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
        dots: 0,
      };
      bowlerMap.set(id, bw);
      bowlerOrder.push(id);
    }
    return bw;
  };

  for (const ball of balls) {
    lastSeq = Math.max(lastSeq, ball.seq);
    const striker = ensureBatter(ball.batterId, ball.batterName);
    ensureBatter(ball.nonStrikerId, ball.nonStrikerName);
    const bowler = ensureBowler(ball.bowlerId, ball.bowlerName);

    runs += ball.totalRuns;
    pRuns += ball.totalRuns;
    if (ball.isLegal) {
      legalBalls += 1;
      pBalls += 1;
      bowler.legalBalls += 1;
    }

    // Batter stats: wides do NOT count as balls faced by batter; no-balls DO count
    if (ball.extraType !== 'wide') {
      striker.balls += 1;
    }
    striker.runs += ball.runsOffBat;
    if (ball.isBoundary) {
      striker.fours += 1;
      fours += 1;
    }
    if (ball.isSix) {
      striker.sixes += 1;
      sixes += 1;
    }

    // Extras breakdown
    if (ball.extraType === 'wide') {
      extras.wides += ball.extras;
      bowler.wides += ball.extras;
    } else if (ball.extraType === 'no_ball') {
      extras.noBalls += ball.extras;
      bowler.noBalls += ball.extras;
    } else if (ball.extraType === 'bye') {
      extras.byes += ball.extras;
    } else if (ball.extraType === 'leg_bye') {
      extras.legByes += ball.extras;
    }
    extras.total += ball.extras;

    // Bowler runs conceded (byes & leg-byes are NOT charged to bowler)
    const bowlerRunsThisBall =
      ball.extraType === 'bye' || ball.extraType === 'leg_bye' ? 0 : ball.totalRuns;
    bowler.runs += bowlerRunsThisBall;
    if (ball.isLegal && bowlerRunsThisBall === 0 && !ball.isWicket) {
      bowler.dots += 1;
    }

    // Over summary tracking
    let ov = overMap.get(ball.overNumber);
    if (!ov) {
      ov = {
        overNumber: ball.overNumber,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        events: [],
        bowlerName: ball.bowlerName,
        runsConcededByBowler: 0,
      };
      overMap.set(ball.overNumber, ov);
    }
    ov.runs += ball.totalRuns;
    ov.runsConcededByBowler += bowlerRunsThisBall;
    ov.events.push(ball.eventLabel);
    if (ball.isLegal) ov.legalBalls += 1;
    if (ball.isWicket) ov.wickets += 1;

    // Wicket handling
    if (ball.isWicket) {
      wickets += 1;
      const outId = ball.dismissedBatterId || ball.batterId;
      const outName = ball.dismissedBatterName || ball.batterName;
      const dismissed = ensureBatter(outId, outName);
      dismissed.isOut = true;
      dismissed.dismissal = formatDismissal(ball);

      if (ball.wicketType !== 'run_out') {
        bowler.wickets += 1;
      }

      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        overs: formatOvers(legalBalls),
        batterName: outName,
        bowlerName: ball.bowlerName,
        wicketType: ball.wicketType,
      });

      pRuns = 0;
      pBalls = 0;
    }

    lastStrikerId = ball.batterId;
    if (ball.isLegal && ball.runsOffBat % 2 === 1) {
      lastStrikerId = ball.nonStrikerId;
    }
    if (ball.isLegal && ball.ballInOver === 6) {
      lastStrikerId = lastStrikerId === ball.batterId ? ball.nonStrikerId : ball.batterId;
    }
  }

  // Finalize maiden overs
  for (const ov of overMap.values()) {
    if (ov.legalBalls === 6 && ov.runsConcededByBowler === 0) {
      const bw = bowlerOrder
        .map((id) => bowlerMap.get(id)!)
        .find((b) => b.name === ov.bowlerName);
      if (bw) bw.maidens += 1;
    }
  }

  const batting = batterOrder.map((id) => {
    const b = batterMap.get(id)!;
    b.strikeRate = b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(1)) : 0;
    b.onStrike = !b.isOut && b.playerId === lastStrikerId;
    return b;
  });

  const bowling = bowlerOrder.map((id) => {
    const bw = bowlerMap.get(id)!;
    bw.overs = formatOvers(bw.legalBalls);
    bw.economy = bw.legalBalls > 0 ? Number(((bw.runs * 6) / bw.legalBalls).toFixed(2)) : 0;
    return bw;
  });

  const maxLegalBalls = match.totalOvers * 6;
  let completed = false;
  let completionReason: string | null = null;
  if (target !== null && runs >= target) {
    completed = true;
    completionReason = 'target_chased';
  } else if (wickets >= 10) {
    completed = true;
    completionReason = 'all_out';
  } else if (legalBalls >= maxLegalBalls) {
    completed = true;
    completionReason = 'overs_completed';
  }

  const overSummaries = Array.from(overMap.values())
    .sort((a, b) => a.overNumber - b.overNumber)
    .map(({ runsConcededByBowler: _, ...rest }) => rest);

  return {
    innings,
    ...meta,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calcRunRate(runs, legalBalls),
    extras,
    batting,
    bowling,
    fallOfWickets,
    overSummaries,
    fours,
    sixes,
    currentPartnership: { runs: pRuns, balls: pBalls },
    lastSeq,
    completed,
    completionReason,
  };
}

export function computeScorecard(match: MatchRecord, cycleBalls: BallRecord[]): ScorecardSnapshot {
  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);

  const innings1 = buildInningsScorecard(match, 1, inn1Balls, null);
  const target = innings1.completed ? innings1.runs + 1 : null;
  const innings2 =
    innings1.completed || inn2Balls.length > 0
      ? buildInningsScorecard(match, 2, inn2Balls, target ?? innings1.runs + 1)
      : null;

  const currentInnings: 1 | 2 = innings1.completed && innings2 ? 2 : 1;
  const active = currentInnings === 2 && innings2 ? innings2 : innings1;

  const startedOversSet = new Set<string>();
  const completedOversSet = new Set<string>();
  for (const b of cycleBalls) {
    startedOversSet.add(`${b.innings}:${b.overNumber}`);
  }
  for (const ov of innings1.overSummaries) {
    if (ov.legalBalls >= 6 || innings1.completed) completedOversSet.add(`1:${ov.overNumber}`);
  }
  if (innings2) {
    for (const ov of innings2.overSummaries) {
      if (ov.legalBalls >= 6 || innings2.completed) completedOversSet.add(`2:${ov.overNumber}`);
    }
  }

  const maxLegalBalls = match.totalOvers * 6;
  const ballsRemaining =
    currentInnings === 2 && !active.completed ? Math.max(0, maxLegalBalls - active.legalBalls) : null;
  const requiredRuns =
    currentInnings === 2 && target !== null ? Math.max(0, target - active.runs) : null;
  const requiredRunRate =
    currentInnings === 2 && requiredRuns !== null && ballsRemaining !== null && ballsRemaining > 0
      ? Number(((requiredRuns * 6) / ballsRemaining).toFixed(2))
      : null;

  let resultText: string | null = null;
  if (innings1.completed && innings2?.completed && target !== null) {
    if (innings2.runs >= target) {
      const wicketsLeft = Math.max(1, 10 - innings2.wickets);
      resultText = `${innings2.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (innings2.runs === innings1.runs) {
      resultText = 'Match tied!';
    } else {
      const margin = innings1.runs - innings2.runs;
      resultText = `${innings1.battingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }

  const currentOver = active.legalBalls === 0 && cycleBalls.filter((b) => b.innings === currentInnings).length === 0
    ? 1
    : Math.min(match.totalOvers, Math.floor(active.legalBalls / 6) + 1);

  let nextPredictableOver: { innings: 1 | 2; over: number } | null = null;
  if (!active.completed) {
    // Find earliest unstarted over in current innings, else innings 2 over 1
    for (let o = 1; o <= match.totalOvers; o++) {
      if (!startedOversSet.has(`${currentInnings}:${o}`)) {
        nextPredictableOver = { innings: currentInnings, over: o };
        break;
      }
    }
    if (!nextPredictableOver && currentInnings === 1) {
      nextPredictableOver = { innings: 2, over: 1 };
    }
  }

  const notOutBatters = active.batting.filter((b) => !b.isOut);
  const striker = notOutBatters.find((b) => b.onStrike) ?? notOutBatters[0] ?? null;
  const nonStriker = notOutBatters.find((b) => b.playerId !== striker?.playerId) ?? null;

  const lastBallOfInnings = (currentInnings === 2 ? inn2Balls : inn1Balls).at(-1);
  const activeBowler = lastBallOfInnings
    ? active.bowling.find((bw) => bw.playerId === lastBallOfInnings.bowlerId) ?? null
    : null;

  const lastSeq = cycleBalls.reduce((max, b) => Math.max(max, b.seq), 0);

  return {
    matchId: match.id,
    cycle: match.currentCycle,
    status: resultText ? 'completed' : match.status,
    totalOvers: match.totalOvers,
    currentInnings,
    runs: active.runs,
    wickets: active.wickets,
    legalBalls: active.legalBalls,
    overs: active.overs,
    runRate: active.runRate,
    target,
    requiredRuns,
    ballsRemaining,
    requiredRunRate,
    resultText,
    lastSeq,
    currentOver,
    nextPredictableOver,
    startedOvers: Array.from(startedOversSet),
    completedOvers: Array.from(completedOversSet),
    recentBalls: cycleBalls.slice(-12).reverse(),
    innings1,
    innings2,
    activeBatters: { striker, nonStriker },
    activeBowler,
  };
}
