export type UserRole = 'fan' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface UserWithPassword extends User {
  passwordHash: string;
}

export type ExtraType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';

export type WicketType =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'run_out'
  | 'stumped'
  | 'caught_and_bowled';

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface MatchPlayer {
  id: string;
  name: string;
  shortName: string;
  role: 'BAT' | 'WK' | 'AR' | 'BOWL';
  team: string;
}

export interface MatchRecord {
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
  teamAPlayers: MatchPlayer[];
  teamBPlayers: MatchPlayer[];
  battingFirstTeam: string;
  tossSummary: string;
  currentCycle: number;
  createdAt: string;
  updatedAt: string;
}

export interface BallRecord {
  id: string;
  matchId: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  overNumber: number; // 1-indexed over number (1..totalOvers)
  ballInOver: number; // 1..6 for legal balls, or current legal count + 1 for extras
  isLegal: boolean;
  batterId: string;
  batterName: string;
  nonStrikerId: string;
  nonStrikerName: string;
  bowlerId: string;
  bowlerName: string;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number; // runsOffBat + extras
  isBoundary: boolean; // 4 off bat
  isSix: boolean; // 6 off bat
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedBatterId: string | null;
  dismissedBatterName: string | null;
  fielderName: string | null;
  eventLabel: string; // e.g. "0", "1", "4", "6", "W", "1wd", "1nb"
  commentary: string | null;
  commentaryProvider: string | null;
  createdAt: string;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  cycle: number;
  userId: string;
  userName: string;
  innings: 1 | 2;
  overNumber: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number | null;
  createdAt: string;
  scoredAt: string | null;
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

export interface ChatMessageRecord {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface InningsSummaryRecord {
  id: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  battingTeam: string;
  score: string; // e.g. "178/6 (20.0)"
  headline: string;
  highlights: [string, string, string];
  provider: string;
  createdAt: string;
}

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userId: string | null;
  matchId: string;
  createdAt: string;
}

export interface Repository {
  readonly driver: 'sqlite' | 'postgres';
  init(): Promise<void>;
  close(): Promise<void>;

  // Users
  createUser(input: { id: string; email: string; name: string; role: UserRole; passwordHash: string }): Promise<User>;
  getUserByEmail(email: string): Promise<UserWithPassword | null>;
  getUserById(id: string): Promise<User | null>;

  // Matches
  upsertMatch(match: MatchRecord): Promise<void>;
  listMatches(): Promise<MatchRecord[]>;
  getMatch(id: string): Promise<MatchRecord | null>;
  updateMatchState(id: string, patch: { status?: MatchRecord['status']; currentCycle?: number }): Promise<void>;

  // Balls
  insertBall(ball: Omit<BallRecord, 'seq'>): Promise<BallRecord>;
  getMaxSeq(matchId: string): Promise<number>;
  getBallsSince(matchId: string, sinceSeq: number, limit?: number): Promise<BallRecord[]>;
  getBallsForCycle(matchId: string, cycle: number): Promise<BallRecord[]>;
  updateBallCommentary(matchId: string, seq: number, commentary: string, provider: string): Promise<void>;
  pruneOldCycles(matchId: string, keepMinCycle: number): Promise<void>;

  // Predictions
  createPrediction(input: {
    id: string;
    matchId: string;
    cycle: number;
    userId: string;
    userName: string;
    innings: 1 | 2;
    overNumber: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord>;
  getPendingPredictionsForOver(matchId: string, cycle: number, innings: 1 | 2, overNumber: number): Promise<PredictionRecord[]>;
  scorePrediction(id: string, actualRuns: number, actualBucket: PredictionBucket, pointsAwarded: number): Promise<void>;
  getUserPredictions(matchId: string, cycle: number, userId: string): Promise<PredictionRecord[]>;
  getLeaderboard(matchId: string, cycle?: number): Promise<LeaderboardEntry[]>;

  // Chat
  insertChatMessage(input: Omit<ChatMessageRecord, 'createdAt'>): Promise<ChatMessageRecord>;
  getRecentChatMessages(matchId: string, limit?: number): Promise<ChatMessageRecord[]>;

  // Innings summaries (G2)
  saveInningsSummary(summary: Omit<InningsSummaryRecord, 'createdAt'>): Promise<InningsSummaryRecord>;
  getInningsSummaries(matchId: string, cycle?: number): Promise<InningsSummaryRecord[]>;

  // Push subscriptions (Bonus)
  upsertPushSubscription(sub: Omit<PushSubscriptionRecord, 'createdAt'>): Promise<void>;
  deletePushSubscription(endpoint: string): Promise<void>;
  getPushSubscriptions(matchId: string): Promise<PushSubscriptionRecord[]>;
}
