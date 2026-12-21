import type {
  BallRecord,
  ChatMessageRecord,
  InningsSummaryRecord,
  LeaderboardEntry,
} from '../db/types.js';
import type { ScorecardSnapshot } from '../cricket/scorecard.js';

export type MatchEvent =
  | {
      type: 'ball';
      matchId: string;
      seq: number;
      ball: BallRecord;
      scorecard: ScorecardSnapshot;
      originInstanceId: string;
      emittedAt: number;
    }
  | {
      type: 'commentary';
      matchId: string;
      seq: number;
      commentary: string;
      provider: string;
      originInstanceId: string;
      emittedAt: number;
    }
  | {
      type: 'chat';
      matchId: string;
      message: ChatMessageRecord;
      originInstanceId: string;
      emittedAt: number;
    }
  | {
      type: 'leaderboard';
      matchId: string;
      leaderboard: LeaderboardEntry[];
      originInstanceId: string;
      emittedAt: number;
    }
  | {
      type: 'innings_summary';
      matchId: string;
      summary: InningsSummaryRecord;
      originInstanceId: string;
      emittedAt: number;
    }
  | {
      type: 'match_reset';
      matchId: string;
      cycle: number;
      scorecard: ScorecardSnapshot;
      originInstanceId: string;
      emittedAt: number;
    }
  | {
      type: 'wicket';
      matchId: string;
      seq: number;
      batterName: string;
      bowlerName: string;
      wicketType: string | null;
      score: string;
      overs: string;
      originInstanceId: string;
      emittedAt: number;
    };

export type EventHandler = (event: MatchEvent) => void;

export interface PubSubBroker {
  readonly mode: 'memory' | 'redis';
  publish(matchId: string, event: MatchEvent): Promise<void>;
  subscribe(matchId: string, handler: EventHandler): Promise<void>;
  unsubscribe(matchId: string, handler: EventHandler): Promise<void>;
  close(): Promise<void>;
}
