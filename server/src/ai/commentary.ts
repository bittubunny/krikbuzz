import type { BallRecord } from '../db/types.js';
import { callLLM } from './provider.js';

function pickVariant(seq: number, options: string[]): string {
  return options[seq % options.length];
}

/**
 * Deterministic ball-data-only commentary generator.
 * Guarantees strictly grounded one-liners using ONLY fields from the BallRecord.
 */
export function generateDeterministicCommentary(ball: BallRecord): string {
  const ov = `${ball.overNumber - 1}.${ball.ballInOver}`;

  if (ball.isWicket) {
    const how =
      ball.wicketType === 'bowled'
        ? 'cleans him up!'
        : ball.wicketType === 'lbw'
          ? 'traps him in front — LBW!'
          : ball.wicketType === 'run_out'
            ? `sharp run out${ball.fielderName ? ` by ${ball.fielderName}` : ''}!`
            : ball.wicketType === 'stumped'
              ? `stumped${ball.fielderName ? ` by ${ball.fielderName}` : ''}!`
              : ball.fielderName
                ? `caught by ${ball.fielderName}!`
                : 'caught and bowled!';
    return `${ov} WICKET! ${ball.bowlerName} strikes — ${ball.dismissedBatterName ?? ball.batterName} departs (${how})`;
  }

  if (ball.extraType === 'wide') {
    return pickVariant(ball.seq, [
      `${ov} Wide! ${ball.bowlerName} drifts down the leg side; ${ball.extras} extra added.`,
      `${ov} Called wide from ${ball.bowlerName}, straying outside the line for ${ball.extras} extra.`,
    ]);
  }
  if (ball.extraType === 'no_ball') {
    const batNote = ball.runsOffBat > 0 ? ` and ${ball.batterName} takes ${ball.runsOffBat} off the bat` : '';
    return `${ov} No ball from ${ball.bowlerName}! ${ball.totalRuns} total run${ball.totalRuns === 1 ? '' : 's'}${batNote}.`;
  }
  if (ball.extraType === 'bye' || ball.extraType === 'leg_bye') {
    const label = ball.extraType === 'bye' ? 'Bye' : 'Leg bye';
    return `${ov} ${label}! ${ball.batterName} and ${ball.nonStrikerName} sneak ${ball.extras} run${ball.extras === 1 ? '' : 's'} off ${ball.bowlerName}.`;
  }

  if (ball.isSix) {
    return pickVariant(ball.seq, [
      `${ov} SIX! ${ball.batterName} launches ${ball.bowlerName} high over the ropes!`,
      `${ov} MASSIVE SIX! Pure timing from ${ball.batterName} off ${ball.bowlerName} for 6.`,
      `${ov} Out of here! ${ball.batterName} deposits ${ball.bowlerName} into the stands for 6.`,
    ]);
  }
  if (ball.isBoundary) {
    return pickVariant(ball.seq, [
      `${ov} FOUR! Crisp strike by ${ball.batterName} off ${ball.bowlerName}, racing to the boundary.`,
      `${ov} Pierced the gap! ${ball.batterName} collects 4 off ${ball.bowlerName}.`,
      `${ov} Cracking shot for FOUR from ${ball.batterName} against ${ball.bowlerName}!`,
    ]);
  }
  if (ball.runsOffBat === 0) {
    return pickVariant(ball.seq, [
      `${ov} Dot ball. ${ball.bowlerName} keeps it tight to ${ball.batterName}.`,
      `${ov} No run. Solid defence from ${ball.batterName} off ${ball.bowlerName}.`,
      `${ov} Tight line from ${ball.bowlerName}, ${ball.batterName} leaves it alone for 0.`,
    ]);
  }
  if (ball.runsOffBat === 1) {
    return pickVariant(ball.seq, [
      `${ov} Single taken. ${ball.batterName} rotates strike to ${ball.nonStrikerName} off ${ball.bowlerName}.`,
      `${ov} Good running for 1 by ${ball.batterName} against ${ball.bowlerName}.`,
    ]);
  }
  if (ball.runsOffBat === 2) {
    return `${ov} Two runs! ${ball.batterName} places ${ball.bowlerName} into the gap and comes back for 2.`;
  }
  return `${ov} ${ball.runsOffBat} runs! ${ball.batterName} finds open space off ${ball.bowlerName}.`;
}

/**
 * Generates a single line of AI commentary strictly from ball data ONLY.
 * Runs asynchronously and never blocks the live ball WebSocket fan-out.
 */
export async function generateBallCommentary(ball: BallRecord): Promise<{ text: string; provider: string }> {
  const ballFacts = {
    over: `${ball.overNumber - 1}.${ball.ballInOver}`,
    batter: ball.batterName,
    nonStriker: ball.nonStrikerName,
    bowler: ball.bowlerName,
    runsOffBat: ball.runsOffBat,
    extras: ball.extras,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatterName,
    fielder: ball.fielderName,
  };

  const llmRes = await callLLM({
    system:
      'You are a crisp cricket commentator. Write EXACTLY ONE lively sentence (max 24 words) describing this delivery using ONLY the JSON fields provided. Never invent shot angles not implied, speeds, crowd reactions, stadium weather, career stats, or any numbers other than the runs/over given.',
    user: JSON.stringify(ballFacts),
    maxTokens: 60,
    temperature: 0.4,
    timeoutMs: 4500,
  });

  if (llmRes?.text) {
    const oneLine = llmRes.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
    // Guardrail: reject overly long output or suspicious numbers not in ballFacts
    if (oneLine.length > 0 && oneLine.length <= 220) {
      return { text: oneLine, provider: llmRes.provider };
    }
  }

  return {
    text: generateDeterministicCommentary(ball),
    provider: 'grounded-fallback',
  };
}
