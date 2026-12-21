export type UserRole = 'fan' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt?: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface MatchListItem {
  id: string;
  title: string;
  shortTitle: string;
  format: 'T20' | 'T10';
  venue: string;
  totalOvers: number;
  status: 'live' | 'innings_break' | 'completed';
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  tossSummary: string;
  currentCycle: number;
  scorecard: {
    currentInnings: 1 | 2;
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
    target: number | null;
    resultText: string | null;
    lastSeq: number;
  };
}

export interface MatchDetail {
  id: string;
  title: string;
  shortTitle: string;
  format: 'T20' | 'T10';
  venue: string;
  totalOvers: number;
  status: 'live' | 'innings_break' | 'completed';
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  battingFirstTeam: string;
  tossSummary: string;
  currentCycle: number;
}

export interface BallRecord {
  id: string;
  matchId: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  overNumber: number;
  ballInOver: number;
  isLegal: boolean;
  batterId: string;
  batterName: string;
  nonStrikerId: string;
  nonStrikerName: string;
  bowlerId: string;
  bowlerName: string;
  runsOffBat: number;
  extras: number;
  extraType: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
  totalRuns: number;
  isBoundary: boolean;
  isSix: boolean;
  isWicket: boolean;
  wicketType: string | null;
  dismissedBatterName: string | null;
  fielderName: string | null;
  eventLabel: string;
  commentary: string | null;
  commentaryProvider: string | null;
  createdAt: string;
}

export interface BatterStats {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string;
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
  extras: { wides: number; noBalls: number; byes: number; legByes: number; total: number };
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
  status: 'live' | 'innings_break' | 'completed';
  totalOvers: number;
  currentInnings: 1 | 2;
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
  startedOvers: string[];
  completedOvers: string[];
  recentBalls: BallRecord[];
  innings1: InningsScorecard;
  innings2: InningsScorecard | null;
  activeBatters: { striker: BatterStats | null; nonStriker: BatterStats | null };
  activeBowler: BowlerStats | null;
}

export interface InningsSummary {
  id: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  battingTeam: string;
  score: string;
  headline: string;
  highlights: [string, string, string];
  provider: string;
  createdAt: string;
}

export interface PredictionRecord {
  id: string;
  innings: 1 | 2;
  overNumber: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number | null;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  closeHits: number;
  totalPredictions: number;
  scoredPredictions: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface AskResponse {
  answer: string;
  grounded: boolean;
  refused: boolean;
  sources: string[];
  provider: string;
}

export interface ToastItem {
  id: string;
  kind: 'wicket' | 'boundary' | 'six' | 'summary' | 'info' | 'error';
  title: string;
  body: string;
}
