import type { BallRecord, MatchRecord } from '../db/types.js';
import type { BatterStats, BowlerStats, InningsScorecard, ScorecardSnapshot } from '../cricket/scorecard.js';
import { callLLM } from './provider.js';

export interface AskResult {
  answer: string;
  grounded: boolean;
  refused: boolean;
  sources: string[];
  provider: string;
}

export interface MatchFacts {
  matchTitle: string;
  venue: string;
  toss: string;
  status: string;
  totalOvers: number;
  currentInnings: 1 | 2;
  score: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  topScorer: { name: string; team: string; runs: number; balls: number; fours: number; sixes: number; sr: number } | null;
  topWicketTaker: { name: string; team: string; wickets: number; runs: number; overs: string; economy: number } | null;
  highestStrikeRate: { name: string; team: string; runs: number; balls: number; sr: number } | null;
  bestEconomy: { name: string; team: string; overs: string; runs: number; wickets: number; economy: number } | null;
  totalFours: number;
  totalSixes: number;
  totalExtras: number;
  extrasBreakdown: { wides: number; noBalls: number; byes: number; legByes: number };
  activeBatters: { striker: BatterStats | null; nonStriker: BatterStats | null };
  activeBowler: BowlerStats | null;
  currentPartnership: { runs: number; balls: number };
  lastOver: { overNumber: number; runs: number; wickets: number; events: string[]; bowlerName: string } | null;
  recentBallLabels: string[];
  innings1Summary: {
    team: string;
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
    fours: number;
    sixes: number;
    extras: number;
  };
  innings2Summary: {
    team: string;
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
    fours: number;
    sixes: number;
    extras: number;
  } | null;
  allBatters: Array<{ team: string; name: string; runs: number; balls: number; fours: number; sixes: number; sr: number; dismissal: string }>;
  allBowlers: Array<{ team: string; name: string; overs: string; runs: number; wickets: number; economy: number; maidens: number }>;
  fallOfWickets: Array<{ innings: number; wicket: number; score: number; overs: string; batter: string; bowler: string }>;
}

export function buildMatchFacts(match: MatchRecord, sc: ScorecardSnapshot): MatchFacts {
  const inningsList: InningsScorecard[] = sc.innings2 ? [sc.innings1, sc.innings2] : [sc.innings1];

  const allBatters = inningsList.flatMap((inn) =>
    inn.batting.map((b) => ({
      team: inn.battingTeam,
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      sr: b.strikeRate,
      dismissal: b.dismissal,
    })),
  );

  const allBowlers = inningsList.flatMap((inn) =>
    inn.bowling.map((bw) => ({
      team: inn.bowlingTeam,
      name: bw.name,
      overs: bw.overs,
      runs: bw.runs,
      wickets: bw.wickets,
      economy: bw.economy,
      maidens: bw.maidens,
    })),
  );

  const topBatter = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] ?? null;
  const topBowler = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] ?? null;
  const eligibleSr = allBatters.filter((b) => b.balls >= 3);
  const highestSr = [...eligibleSr].sort((a, b) => b.sr - a.sr || b.runs - a.runs)[0] ?? null;
  const bestEcon = [...allBowlers].filter((b) => b.overs !== '0.0').sort((a, b) => a.economy - b.economy || b.wickets - a.wickets)[0] ?? null;

  const active = sc.currentInnings === 2 && sc.innings2 ? sc.innings2 : sc.innings1;
  const totalFours = inningsList.reduce((s, i) => s + i.fours, 0);
  const totalSixes = inningsList.reduce((s, i) => s + i.sixes, 0);
  const extrasBreakdown = inningsList.reduce(
    (acc, i) => ({
      wides: acc.wides + i.extras.wides,
      noBalls: acc.noBalls + i.extras.noBalls,
      byes: acc.byes + i.extras.byes,
      legByes: acc.legByes + i.extras.legByes,
    }),
    { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
  );

  const lastOver = active.overSummaries.at(-1) ?? null;

  return {
    matchTitle: match.title,
    venue: match.venue,
    toss: match.tossSummary,
    status: sc.status,
    totalOvers: sc.totalOvers,
    currentInnings: sc.currentInnings,
    score: `${sc.runs}/${sc.wickets}`,
    runs: sc.runs,
    wickets: sc.wickets,
    overs: sc.overs,
    runRate: sc.runRate,
    target: sc.target,
    requiredRuns: sc.requiredRuns,
    ballsRemaining: sc.ballsRemaining,
    requiredRunRate: sc.requiredRunRate,
    resultText: sc.resultText,
    topScorer: topBatter
      ? {
          name: topBatter.name,
          team: topBatter.team,
          runs: topBatter.runs,
          balls: topBatter.balls,
          fours: topBatter.fours,
          sixes: topBatter.sixes,
          sr: topBatter.sr,
        }
      : null,
    topWicketTaker:
      topBowler && topBowler.wickets > 0
        ? {
            name: topBowler.name,
            team: topBowler.team,
            wickets: topBowler.wickets,
            runs: topBowler.runs,
            overs: topBowler.overs,
            economy: topBowler.economy,
          }
        : null,
    highestStrikeRate: highestSr
      ? { name: highestSr.name, team: highestSr.team, runs: highestSr.runs, balls: highestSr.balls, sr: highestSr.sr }
      : null,
    bestEconomy: bestEcon
      ? {
          name: bestEcon.name,
          team: bestEcon.team,
          overs: bestEcon.overs,
          runs: bestEcon.runs,
          wickets: bestEcon.wickets,
          economy: bestEcon.economy,
        }
      : null,
    totalFours,
    totalSixes,
    totalExtras: extrasBreakdown.wides + extrasBreakdown.noBalls + extrasBreakdown.byes + extrasBreakdown.legByes,
    extrasBreakdown,
    activeBatters: sc.activeBatters,
    activeBowler: sc.activeBowler,
    currentPartnership: active.currentPartnership,
    lastOver,
    recentBallLabels: sc.recentBalls.slice(0, 6).map((b) => b.eventLabel),
    innings1Summary: {
      team: sc.innings1.battingTeam,
      runs: sc.innings1.runs,
      wickets: sc.innings1.wickets,
      overs: sc.innings1.overs,
      runRate: sc.innings1.runRate,
      fours: sc.innings1.fours,
      sixes: sc.innings1.sixes,
      extras: sc.innings1.extras.total,
    },
    innings2Summary: sc.innings2
      ? {
          team: sc.innings2.battingTeam,
          runs: sc.innings2.runs,
          wickets: sc.innings2.wickets,
          overs: sc.innings2.overs,
          runRate: sc.innings2.runRate,
          fours: sc.innings2.fours,
          sixes: sc.innings2.sixes,
          extras: sc.innings2.extras.total,
        }
      : null,
    allBatters,
    allBowlers,
    fallOfWickets: inningsList.flatMap((inn) =>
      inn.fallOfWickets.map((f) => ({
        innings: inn.innings,
        wicket: f.wicketNumber,
        score: f.score,
        overs: f.overs,
        batter: f.batterName,
        bowler: f.bowlerName,
      })),
    ),
  };
}

/**
 * Extracts every numeric token in a string and verifies it exists inside the
 * canonical MATCH_FACTS JSON whitelist. Stops LLMs from inventing stats!
 */
export function verifyNumbersGrounded(answerText: string, facts: MatchFacts): { ok: boolean; ungrounded: string[] } {
  const allowed = new Set<string>();
  const collect = (val: unknown) => {
    if (typeof val === 'number' && Number.isFinite(val)) {
      allowed.add(String(val));
      allowed.add(val.toFixed(1));
      allowed.add(val.toFixed(2));
      allowed.add(String(Math.round(val)));
      allowed.add(String(Math.floor(val)));
    } else if (typeof val === 'string') {
      const nums = val.match(/\d+(?:\.\d+)?/g);
      if (nums) nums.forEach((n) => allowed.add(n));
    } else if (Array.isArray(val)) {
      val.forEach(collect);
    } else if (val && typeof val === 'object') {
      Object.values(val).forEach(collect);
    }
  };
  collect(facts);
  // Allow structural small ordinals (1, 2, 3, 6 balls per over)
  ['0', '1', '2', '3', '4', '6'].forEach((n) => allowed.add(n));

  const emitted = answerText.match(/\d+(?:\.\d+)?/g) ?? [];
  const ungrounded: string[] = [];
  for (const token of emitted) {
    const num = Number(token);
    if (!Number.isFinite(num)) continue;
    const normalized = String(num);
    if (!allowed.has(token) && !allowed.has(normalized)) {
      ungrounded.push(token);
    }
  }
  return { ok: ungrounded.length === 0, ungrounded };
}

const UNANSWERABLE_PATTERNS = [
  /\b(weather|rain|temperature|humidity|forecast|wind)\b/i,
  /\b(who\s+will\s+win|predict|odds|betting|chance\s+of\s+winning|win\s+probability|future)\b/i,
  /\b(salary|net\s*worth|wife|girlfriend|married|age|birthday|height|born|career|world\s+cup\s+history|all[- ]time|record\s+in\s+\d{4})\b/i,
  /\b(crowd\s+size|attendance|ticket|umpires?|referee|pitch\s+report|commentator|tv\s+channel|broadcast)\b/i,
  /\b(speed|kmph|km\/h|mph|swing|spin\s+degree|release\s+point|hawk[- ]eye|drs\s+tracking)\b/i,
  /\b(capital\s+of|president|prime\s+minister|write\s+code|python|javascript|recipe|movie|stock\s+price|bitcoin)\b/i,
];

function isClearlyUnanswerable(question: string): boolean {
  return UNANSWERABLE_PATTERNS.some((re) => re.test(question));
}

function answerDeterministically(question: string, facts: MatchFacts, cycleBalls: BallRecord[]): AskResult {
  const q = question.toLowerCase().trim();

  if (isClearlyUnanswerable(question)) {
    return {
      answer:
        "I can't answer that from the stored match data. I can only answer questions about this match's live score, batters, bowlers, wickets, boundaries, extras, overs, partnerships, and run rate.",
      grounded: true,
      refused: true,
      sources: ['guardrail:out_of_scope'],
      provider: 'grounded-engine',
    };
  }

  if (cycleBalls.length === 0) {
    return {
      answer: `No deliveries have been bowled yet in ${facts.matchTitle}. ${facts.toss}.`,
      grounded: true,
      refused: false,
      sources: ['matches'],
      provider: 'grounded-engine',
    };
  }

  // Specific player lookup (match full name or surname)
  const matchedBatter = facts.allBatters.find((b) => {
    const parts = b.name.toLowerCase().split(' ');
    return q.includes(b.name.toLowerCase()) || parts.some((p) => p.length >= 4 && q.includes(p));
  });
  const matchedBowler = facts.allBowlers.find((bw) => {
    const parts = bw.name.toLowerCase().split(' ');
    return q.includes(bw.name.toLowerCase()) || parts.some((p) => p.length >= 4 && q.includes(p));
  });

  if (
    (matchedBatter || matchedBowler) &&
    !/\b(top\s+scorer|most\s+runs|highest\s+scorer|leading\s+run|top\s+wicket|most\s+wickets)\b/.test(q)
  ) {
    const parts: string[] = [];
    if (matchedBatter) {
      parts.push(
        `${matchedBatter.name} (${matchedBatter.team}): ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes, SR ${matchedBatter.sr}) — ${matchedBatter.dismissal}.`,
      );
    }
    if (matchedBowler) {
      parts.push(
        `${matchedBowler.name} (${matchedBowler.team}) bowling: ${matchedBowler.wickets}/${matchedBowler.runs} in ${matchedBowler.overs} overs (econ ${matchedBowler.economy}, ${matchedBowler.maidens} maidens).`,
      );
    }
    return {
      answer: parts.join(' '),
      grounded: true,
      refused: false,
      sources: ['balls', 'scorecard'],
      provider: 'grounded-engine',
    };
  }

  // Top scorer / most runs
  if (/\b(top\s+scorer|highest\s+scorer|most\s+runs|leading\s+scorer|best\s+batter|best\s+batsman|who\s+scored\s+the\s+most)\b/.test(q)) {
    if (!facts.topScorer) {
      return {
        answer: 'No batter has recorded runs yet in the stored match data.',
        grounded: true,
        refused: false,
        sources: ['scorecard'],
        provider: 'grounded-engine',
      };
    }
    const ts = facts.topScorer;
    return {
      answer: `Top scorer is ${ts.name} (${ts.team}) with ${ts.runs} run${ts.runs === 1 ? '' : 's'} off ${ts.balls} ball${ts.balls === 1 ? '' : 's'} (${ts.fours} four${ts.fours === 1 ? '' : 's'}, ${ts.sixes} six${ts.sixes === 1 ? '' : 'es'}, strike rate ${ts.sr}).`,
      grounded: true,
      refused: false,
      sources: ['balls', 'scorecard:batting'],
      provider: 'grounded-engine',
    };
  }

  // Top wicket taker / best bowler
  if (/\b(top\s+wicket|most\s+wickets|leading\s+wicket|best\s+bowler|highest\s+wicket|who\s+took\s+the\s+most)\b/.test(q)) {
    if (!facts.topWicketTaker) {
      return {
        answer: 'No wickets have fallen yet in the stored match data.',
        grounded: true,
        refused: false,
        sources: ['scorecard:bowling'],
        provider: 'grounded-engine',
      };
    }
    const tw = facts.topWicketTaker;
    return {
      answer: `Leading wicket-taker is ${tw.name} (${tw.team}) with ${tw.wickets} wicket${tw.wickets === 1 ? '' : 's'} for ${tw.runs} runs in ${tw.overs} overs (economy ${tw.economy}).`,
      grounded: true,
      refused: false,
      sources: ['balls', 'scorecard:bowling'],
      provider: 'grounded-engine',
    };
  }

  // Best economy
  if (/\b(economy|economical|cheapest\s+bowler|dot\s+balls)\b/.test(q) && facts.bestEconomy) {
    const be = facts.bestEconomy;
    return {
      answer: `Best economy rate belongs to ${be.name} (${be.team}): ${be.economy} (${be.wickets}/${be.runs} in ${be.overs} overs).`,
      grounded: true,
      refused: false,
      sources: ['scorecard:bowling'],
      provider: 'grounded-engine',
    };
  }

  // Highest strike rate
  if (/\b(strike\s+rate|fastest\s+batter|highest\s+sr|quickest)\b/.test(q) && facts.highestStrikeRate) {
    const hs = facts.highestStrikeRate;
    return {
      answer: `Highest strike rate (min 3 balls) is ${hs.name} (${hs.team}) at ${hs.sr} (${hs.runs} off ${hs.balls} balls).`,
      grounded: true,
      refused: false,
      sources: ['scorecard:batting'],
      provider: 'grounded-engine',
    };
  }

  // Target / required run rate / chase equation
  if (/\b(target|need|required|chase|rrr|how\s+many\s+runs\s+to\s+win)\b/.test(q)) {
    if (facts.target === null) {
      return {
        answer: `The first innings is still in progress (${facts.innings1Summary.team} are ${facts.innings1Summary.runs}/${facts.innings1Summary.wickets} in ${facts.innings1Summary.overs} overs), so no target is set yet.`,
        grounded: true,
        refused: false,
        sources: ['scorecard'],
        provider: 'grounded-engine',
      };
    }
    if (facts.resultText) {
      return {
        answer: `The target was ${facts.target}. Result: ${facts.resultText}.`,
        grounded: true,
        refused: false,
        sources: ['scorecard'],
        provider: 'grounded-engine',
      };
    }
    return {
      answer: `${facts.innings2Summary?.team ?? 'Chasing team'} need ${facts.requiredRuns} runs off ${facts.ballsRemaining} balls to reach the target of ${facts.target} (required run rate ${facts.requiredRunRate}).`,
      grounded: true,
      refused: false,
      sources: ['scorecard'],
      provider: 'grounded-engine',
    };
  }

  // Sixes / fours / boundaries
  if (/\b(six|sixes|6s|four|fours|4s|boundar)\b/.test(q)) {
    return {
      answer: `Across the stored match data there are ${facts.totalFours} fours and ${facts.totalSixes} sixes (${facts.innings1Summary.team}: ${facts.innings1Summary.fours}x4, ${facts.innings1Summary.sixes}x6${facts.innings2Summary ? `; ${facts.innings2Summary.team}: ${facts.innings2Summary.fours}x4, ${facts.innings2Summary.sixes}x6` : ''}).`,
      grounded: true,
      refused: false,
      sources: ['balls', 'scorecard'],
      provider: 'grounded-engine',
    };
  }

  // Extras
  if (/\b(extra|wide|no[- ]?ball|bye|leg[- ]?bye)\b/.test(q)) {
    const e = facts.extrasBreakdown;
    return {
      answer: `Total extras recorded: ${facts.totalExtras} (wides: ${e.wides}, no-balls: ${e.noBalls}, byes: ${e.byes}, leg-byes: ${e.legByes}).`,
      grounded: true,
      refused: false,
      sources: ['balls', 'scorecard'],
      provider: 'grounded-engine',
    };
  }

  // Last over / recent balls
  if (/\b(last\s+over|recent\s+over|recent\s+ball|previous\s+over|this\s+over)\b/.test(q) && facts.lastOver) {
    const lo = facts.lastOver;
    return {
      answer: `Over ${lo.overNumber} by ${lo.bowlerName}: ${lo.runs} runs, ${lo.wickets} wicket${lo.wickets === 1 ? '' : 's'} — sequence: ${lo.events.join(' ')}.`,
      grounded: true,
      refused: false,
      sources: ['balls'],
      provider: 'grounded-engine',
    };
  }

  // Partnership
  if (/\b(partnership|stand)\b/.test(q)) {
    const s = facts.activeBatters.striker?.name;
    const ns = facts.activeBatters.nonStriker?.name;
    const pair = s && ns ? `between ${s} and ${ns}` : 'at the crease';
    return {
      answer: `Current partnership ${pair} is ${facts.currentPartnership.runs} runs off ${facts.currentPartnership.balls} balls.`,
      grounded: true,
      refused: false,
      sources: ['scorecard'],
      provider: 'grounded-engine',
    };
  }

  // Who is batting / bowling right now
  if (/\b(batting|crease|striker|bowling|bowler\s+now)\b/.test(q)) {
    const s = facts.activeBatters.striker;
    const ns = facts.activeBatters.nonStriker;
    const bw = facts.activeBowler;
    return {
      answer: `At the crease: ${s ? `${s.name}* (${s.runs} off ${s.balls})` : 'N/A'} and ${ns ? `${ns.name} (${ns.runs} off ${ns.balls})` : 'N/A'}. Current bowler: ${bw ? `${bw.name} (${bw.wickets}/${bw.runs} in ${bw.overs} ov)` : 'N/A'}.`,
      grounded: true,
      refused: false,
      sources: ['scorecard'],
      provider: 'grounded-engine',
    };
  }

  // Fall of wickets
  if (/\b(fall\s+of\s+wicket|fow|wickets?\s+fallen|who\s+got\s+out)\b/.test(q)) {
    if (facts.fallOfWickets.length === 0) {
      return {
        answer: 'No wickets have fallen yet in the stored match data.',
        grounded: true,
        refused: false,
        sources: ['scorecard:fow'],
        provider: 'grounded-engine',
      };
    }
    const list = facts.fallOfWickets
      .slice(-6)
      .map((f) => `${f.score}/${f.wicket} (${f.batter}, ${f.overs} ov)`)
      .join(', ');
    return {
      answer: `Fall of wickets: ${list}.`,
      grounded: true,
      refused: false,
      sources: ['scorecard:fow'],
      provider: 'grounded-engine',
    };
  }

  // Current score / summary / run rate / status / toss / venue
  if (/\b(score|run\s*rate|crr|summary|status|toss|venue|how\s+is\s+the\s+match|innings)\b/.test(q)) {
    const team = facts.innings2Summary ? facts.innings2Summary.team : facts.innings1Summary.team;
    const inn1Line = facts.innings2Summary
      ? ` ${facts.innings1Summary.team} posted ${facts.innings1Summary.runs}/${facts.innings1Summary.wickets} (${facts.innings1Summary.overs}).`
      : '';
    const statusLine = facts.resultText
      ? ` Result: ${facts.resultText}.`
      : facts.target !== null
        ? ` Target: ${facts.target}, need ${facts.requiredRuns} off ${facts.ballsRemaining} balls.`
        : '';
    return {
      answer: `${team} are ${facts.score} in ${facts.overs} overs (CRR ${facts.runRate}).${inn1Line}${statusLine} Venue: ${facts.venue}.`,
      grounded: true,
      refused: false,
      sources: ['matches', 'scorecard'],
      provider: 'grounded-engine',
    };
  }

  // Anything else that doesn't map cleanly to stored match fields → safe refusal!
  return {
    answer:
      "I don't have enough stored match data to answer that accurately. Try asking about the current score, top scorer, leading wicket-taker, economy rate, target, extras, boundaries, last over, partnership, fall of wickets, or a player's match stats.",
    grounded: true,
    refused: true,
    sources: ['guardrail:insufficient_data'],
    provider: 'grounded-engine',
  };
}

/**
 * Grounded "Ask the match" Q&A (M6b).
 * 1. Refuses clearly out-of-scope questions immediately.
 * 2. When an LLM is configured, sends ONLY stored MATCH_FACTS JSON.
 * 3. Runs a strict numeric citation verifier on the LLM output — if ANY number
 *    is not present in MATCH_FACTS, discards the LLM answer and returns the
 *    deterministic DB-computed response!
 */
export async function askTheMatch(
  question: string,
  match: MatchRecord,
  scorecard: ScorecardSnapshot,
  cycleBalls: BallRecord[],
): Promise<AskResult> {
  const facts = buildMatchFacts(match, scorecard);
  const deterministic = answerDeterministically(question, facts, cycleBalls);

  // Immediately enforce refusal guardrail without asking LLM to improvise
  if (deterministic.refused && isClearlyUnanswerable(question)) {
    return deterministic;
  }

  const llmRes = await callLLM({
    system: `You are Krikbuzz Live's strictly grounded cricket analyst.
Answer the user's question in 1-2 concise sentences using ONLY the JSON MATCH_FACTS below.
HARD RULES:
1. NEVER invent, estimate, or recall outside numbers, career stats, weather, umpires, speeds, or predictions.
2. Every number you write MUST appear verbatim in MATCH_FACTS.
3. If MATCH_FACTS cannot answer the question, respond with JSON {"refused": true, "answer": "I cannot answer that from the stored match data."}.
4. Otherwise respond with JSON {"refused": false, "answer": "..."}.`,
    user: JSON.stringify({ question, MATCH_FACTS: facts }),
    maxTokens: 160,
    temperature: 0,
    timeoutMs: 5500,
    jsonMode: true,
  });

  if (llmRes?.text) {
    try {
      const parsed = JSON.parse(llmRes.text) as { refused?: boolean; answer?: string };
      if (parsed.answer && typeof parsed.answer === 'string') {
        if (parsed.refused) {
          return {
            answer: parsed.answer.trim(),
            grounded: true,
            refused: true,
            sources: ['match_facts', 'guardrail:llm_refusal'],
            provider: llmRes.provider,
          };
        }
        const check = verifyNumbersGrounded(parsed.answer, facts);
        if (check.ok) {
          return {
            answer: parsed.answer.trim(),
            grounded: true,
            refused: false,
            sources: ['balls', 'scorecard', 'numeric_verifier:passed'],
            provider: llmRes.provider,
          };
        }
        // Hallucinated number caught! Log and fall back to verified deterministic answer.
        console.warn(
          `[AskGuardrail] Rejected LLM answer with ungrounded numbers: ${check.ungrounded.join(', ')}`,
        );
      }
    } catch {
      // Fallback safely
    }
  }

  return deterministic;
}
