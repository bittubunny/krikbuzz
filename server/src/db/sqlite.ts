import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  BallRecord,
  ChatMessageRecord,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchRecord,
  PredictionBucket,
  PredictionRecord,
  PushSubscriptionRecord,
  Repository,
  User,
  UserRole,
  UserWithPassword,
} from './types.js';

export class SqliteRepository implements Repository {
  readonly driver = 'sqlite' as const;
  private db: DatabaseSync;

  constructor(private readonly filePath: string) {
    if (filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
  }

  async init(): Promise<void> {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('fan', 'admin')),
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        short_title TEXT NOT NULL,
        format TEXT NOT NULL,
        venue TEXT NOT NULL,
        total_overs INTEGER NOT NULL,
        status TEXT NOT NULL,
        team_a TEXT NOT NULL,
        team_a_short TEXT NOT NULL,
        team_b TEXT NOT NULL,
        team_b_short TEXT NOT NULL,
        team_a_players TEXT NOT NULL,
        team_b_players TEXT NOT NULL,
        batting_first_team TEXT NOT NULL,
        toss_summary TEXT NOT NULL,
        current_cycle INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS balls (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        seq INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        over_number INTEGER NOT NULL,
        ball_in_over INTEGER NOT NULL,
        is_legal INTEGER NOT NULL,
        batter_id TEXT NOT NULL,
        batter_name TEXT NOT NULL,
        non_striker_id TEXT NOT NULL,
        non_striker_name TEXT NOT NULL,
        bowler_id TEXT NOT NULL,
        bowler_name TEXT NOT NULL,
        runs_off_bat INTEGER NOT NULL,
        extras INTEGER NOT NULL,
        extra_type TEXT NOT NULL,
        total_runs INTEGER NOT NULL,
        is_boundary INTEGER NOT NULL,
        is_six INTEGER NOT NULL,
        is_wicket INTEGER NOT NULL,
        wicket_type TEXT,
        dismissed_batter_id TEXT,
        dismissed_batter_name TEXT,
        fielder_name TEXT,
        event_label TEXT NOT NULL,
        commentary TEXT,
        commentary_provider TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (match_id, seq)
      );
      CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq);
      CREATE INDEX IF NOT EXISTS idx_balls_match_cycle ON balls (match_id, cycle, seq);

      CREATE TABLE IF NOT EXISTS predictions (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        innings INTEGER NOT NULL,
        over_number INTEGER NOT NULL,
        bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
        status TEXT NOT NULL DEFAULT 'pending',
        actual_runs INTEGER,
        actual_bucket TEXT,
        points_awarded INTEGER,
        created_at TEXT NOT NULL,
        scored_at TEXT,
        UNIQUE (match_id, cycle, user_id, innings, over_number)
      );
      CREATE INDEX IF NOT EXISTS idx_predictions_lookup ON predictions (match_id, cycle, innings, over_number, status);

      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        user_role TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_chat_match_time ON chat_messages (match_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS innings_summaries (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        batting_team TEXT NOT NULL,
        score TEXT NOT NULL,
        headline TEXT NOT NULL,
        highlights_json TEXT NOT NULL,
        provider TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (match_id, cycle, innings)
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id TEXT PRIMARY KEY,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_id TEXT,
        match_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_push_match ON push_subscriptions (match_id);
    `);
  }

  async close(): Promise<void> {
    this.db.close();
  }

  // --- Users ---
  async createUser(input: { id: string; email: string; name: string; role: UserRole; passwordHash: string }): Promise<User> {
    const createdAt = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    );
    stmt.run(input.id, input.email.toLowerCase(), input.name, input.role, input.passwordHash, createdAt);
    return {
      id: input.id,
      email: input.email.toLowerCase(),
      name: input.name,
      role: input.role,
      createdAt,
    };
  }

  async getUserByEmail(email: string): Promise<UserWithPassword | null> {
    const row = this.db
      .prepare(`SELECT id, email, name, role, password_hash, created_at FROM users WHERE email = ?`)
      .get(email.toLowerCase()) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      email: String(row.email),
      name: String(row.name),
      role: row.role as UserRole,
      passwordHash: String(row.password_hash),
      createdAt: String(row.created_at),
    };
  }

  async getUserById(id: string): Promise<User | null> {
    const row = this.db
      .prepare(`SELECT id, email, name, role, created_at FROM users WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      email: String(row.email),
      name: String(row.name),
      role: row.role as UserRole,
      createdAt: String(row.created_at),
    };
  }

  // --- Matches ---
  private mapMatch(row: Record<string, unknown>): MatchRecord {
    return {
      id: String(row.id),
      title: String(row.title),
      shortTitle: String(row.short_title),
      format: row.format as 'T20' | 'T10',
      venue: String(row.venue),
      totalOvers: Number(row.total_overs),
      status: row.status as MatchRecord['status'],
      teamA: String(row.team_a),
      teamAShort: String(row.team_a_short),
      teamB: String(row.team_b),
      teamBShort: String(row.team_b_short),
      teamAPlayers: JSON.parse(String(row.team_a_players)),
      teamBPlayers: JSON.parse(String(row.team_b_players)),
      battingFirstTeam: String(row.batting_first_team),
      tossSummary: String(row.toss_summary),
      currentCycle: Number(row.current_cycle),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  async upsertMatch(match: MatchRecord): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO matches (
          id, title, short_title, format, venue, total_overs, status,
          team_a, team_a_short, team_b, team_b_short, team_a_players, team_b_players,
          batting_first_team, toss_summary, current_cycle, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          short_title = excluded.short_title,
          venue = excluded.venue,
          team_a_players = excluded.team_a_players,
          team_b_players = excluded.team_b_players,
          toss_summary = excluded.toss_summary,
          updated_at = excluded.updated_at`,
      )
      .run(
        match.id,
        match.title,
        match.shortTitle,
        match.format,
        match.venue,
        match.totalOvers,
        match.status,
        match.teamA,
        match.teamAShort,
        match.teamB,
        match.teamBShort,
        JSON.stringify(match.teamAPlayers),
        JSON.stringify(match.teamBPlayers),
        match.battingFirstTeam,
        match.tossSummary,
        match.currentCycle,
        match.createdAt,
        match.updatedAt,
      );
  }

  async listMatches(): Promise<MatchRecord[]> {
    const rows = this.db
      .prepare(`SELECT * FROM matches ORDER BY CASE WHEN id = 'demo' THEN 0 ELSE 1 END, created_at ASC`)
      .all() as Record<string, unknown>[];
    return rows.map((r) => this.mapMatch(r));
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    const row = this.db.prepare(`SELECT * FROM matches WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapMatch(row) : null;
  }

  async updateMatchState(id: string, patch: { status?: MatchRecord['status']; currentCycle?: number }): Promise<void> {
    const updatedAt = new Date().toISOString();
    if (patch.status !== undefined && patch.currentCycle !== undefined) {
      this.db
        .prepare(`UPDATE matches SET status = ?, current_cycle = ?, updated_at = ? WHERE id = ?`)
        .run(patch.status, patch.currentCycle, updatedAt, id);
    } else if (patch.status !== undefined) {
      this.db.prepare(`UPDATE matches SET status = ?, updated_at = ? WHERE id = ?`).run(patch.status, updatedAt, id);
    } else if (patch.currentCycle !== undefined) {
      this.db
        .prepare(`UPDATE matches SET current_cycle = ?, updated_at = ? WHERE id = ?`)
        .run(patch.currentCycle, updatedAt, id);
    }
  }

  // --- Balls ---
  private mapBall(row: Record<string, unknown>): BallRecord {
    return {
      id: String(row.id),
      matchId: String(row.match_id),
      cycle: Number(row.cycle),
      seq: Number(row.seq),
      innings: Number(row.innings) as 1 | 2,
      overNumber: Number(row.over_number),
      ballInOver: Number(row.ball_in_over),
      isLegal: Boolean(row.is_legal),
      batterId: String(row.batter_id),
      batterName: String(row.batter_name),
      nonStrikerId: String(row.non_striker_id),
      nonStrikerName: String(row.non_striker_name),
      bowlerId: String(row.bowler_id),
      bowlerName: String(row.bowler_name),
      runsOffBat: Number(row.runs_off_bat),
      extras: Number(row.extras),
      extraType: row.extra_type as BallRecord['extraType'],
      totalRuns: Number(row.total_runs),
      isBoundary: Boolean(row.is_boundary),
      isSix: Boolean(row.is_six),
      isWicket: Boolean(row.is_wicket),
      wicketType: row.wicket_type ? (String(row.wicket_type) as BallRecord['wicketType']) : null,
      dismissedBatterId: row.dismissed_batter_id ? String(row.dismissed_batter_id) : null,
      dismissedBatterName: row.dismissed_batter_name ? String(row.dismissed_batter_name) : null,
      fielderName: row.fielder_name ? String(row.fielder_name) : null,
      eventLabel: String(row.event_label),
      commentary: row.commentary ? String(row.commentary) : null,
      commentaryProvider: row.commentary_provider ? String(row.commentary_provider) : null,
      createdAt: String(row.created_at),
    };
  }

  async insertBall(ball: Omit<BallRecord, 'seq'>): Promise<BallRecord> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const maxRow = this.db
        .prepare(`SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = ?`)
        .get(ball.matchId) as { max_seq: number };
      const nextSeq = Number(maxRow?.max_seq ?? 0) + 1;

      this.db
        .prepare(
          `INSERT INTO balls (
            id, match_id, cycle, seq, innings, over_number, ball_in_over, is_legal,
            batter_id, batter_name, non_striker_id, non_striker_name, bowler_id, bowler_name,
            runs_off_bat, extras, extra_type, total_runs, is_boundary, is_six,
            is_wicket, wicket_type, dismissed_batter_id, dismissed_batter_name, fielder_name,
            event_label, commentary, commentary_provider, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          ball.id,
          ball.matchId,
          ball.cycle,
          nextSeq,
          ball.innings,
          ball.overNumber,
          ball.ballInOver,
          ball.isLegal ? 1 : 0,
          ball.batterId,
          ball.batterName,
          ball.nonStrikerId,
          ball.nonStrikerName,
          ball.bowlerId,
          ball.bowlerName,
          ball.runsOffBat,
          ball.extras,
          ball.extraType,
          ball.totalRuns,
          ball.isBoundary ? 1 : 0,
          ball.isSix ? 1 : 0,
          ball.isWicket ? 1 : 0,
          ball.wicketType,
          ball.dismissedBatterId,
          ball.dismissedBatterName,
          ball.fielderName,
          ball.eventLabel,
          ball.commentary,
          ball.commentaryProvider,
          ball.createdAt,
        );

      this.db.exec('COMMIT');
      return { ...ball, seq: nextSeq };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  async getMaxSeq(matchId: string): Promise<number> {
    const row = this.db
      .prepare(`SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = ?`)
      .get(matchId) as { max_seq: number };
    return Number(row?.max_seq ?? 0);
  }

  async getBallsSince(matchId: string, sinceSeq: number, limit = 500): Promise<BallRecord[]> {
    const rows = this.db
      .prepare(`SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?`)
      .all(matchId, sinceSeq, limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapBall(r));
  }

  async getBallsForCycle(matchId: string, cycle: number): Promise<BallRecord[]> {
    const rows = this.db
      .prepare(`SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC`)
      .all(matchId, cycle) as Record<string, unknown>[];
    return rows.map((r) => this.mapBall(r));
  }

  async updateBallCommentary(matchId: string, seq: number, commentary: string, provider: string): Promise<void> {
    this.db
      .prepare(`UPDATE balls SET commentary = ?, commentary_provider = ? WHERE match_id = ? AND seq = ?`)
      .run(commentary, provider, matchId, seq);
  }

  async pruneOldCycles(matchId: string, keepMinCycle: number): Promise<void> {
    this.db.prepare(`DELETE FROM balls WHERE match_id = ? AND cycle < ?`).run(matchId, keepMinCycle);
    this.db.prepare(`DELETE FROM predictions WHERE match_id = ? AND cycle < ?`).run(matchId, keepMinCycle);
    this.db.prepare(`DELETE FROM innings_summaries WHERE match_id = ? AND cycle < ?`).run(matchId, keepMinCycle);
  }

  // --- Predictions ---
  private mapPrediction(row: Record<string, unknown>): PredictionRecord {
    return {
      id: String(row.id),
      matchId: String(row.match_id),
      cycle: Number(row.cycle),
      userId: String(row.user_id),
      userName: String(row.user_name),
      innings: Number(row.innings) as 1 | 2,
      overNumber: Number(row.over_number),
      bucket: row.bucket as PredictionBucket,
      status: row.status as 'pending' | 'scored',
      actualRuns: row.actual_runs !== null && row.actual_runs !== undefined ? Number(row.actual_runs) : null,
      actualBucket: row.actual_bucket ? (String(row.actual_bucket) as PredictionBucket) : null,
      pointsAwarded:
        row.points_awarded !== null && row.points_awarded !== undefined ? Number(row.points_awarded) : null,
      createdAt: String(row.created_at),
      scoredAt: row.scored_at ? String(row.scored_at) : null,
    };
  }

  async createPrediction(input: {
    id: string;
    matchId: string;
    cycle: number;
    userId: string;
    userName: string;
    innings: 1 | 2;
    overNumber: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord> {
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO predictions (id, match_id, cycle, user_id, user_name, innings, over_number, bucket, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(
        input.id,
        input.matchId,
        input.cycle,
        input.userId,
        input.userName,
        input.innings,
        input.overNumber,
        input.bucket,
        createdAt,
      );
    return {
      ...input,
      status: 'pending',
      actualRuns: null,
      actualBucket: null,
      pointsAwarded: null,
      createdAt,
      scoredAt: null,
    };
  }

  async getPendingPredictionsForOver(
    matchId: string,
    cycle: number,
    innings: 1 | 2,
    overNumber: number,
  ): Promise<PredictionRecord[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM predictions
         WHERE match_id = ? AND cycle = ? AND innings = ? AND over_number = ? AND status = 'pending'`,
      )
      .all(matchId, cycle, innings, overNumber) as Record<string, unknown>[];
    return rows.map((r) => this.mapPrediction(r));
  }

  async scorePrediction(
    id: string,
    actualRuns: number,
    actualBucket: PredictionBucket,
    pointsAwarded: number,
  ): Promise<void> {
    const scoredAt = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE predictions
         SET status = 'scored', actual_runs = ?, actual_bucket = ?, points_awarded = ?, scored_at = ?
         WHERE id = ?`,
      )
      .run(actualRuns, actualBucket, pointsAwarded, scoredAt, id);
  }

  async getUserPredictions(matchId: string, cycle: number, userId: string): Promise<PredictionRecord[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM predictions
         WHERE match_id = ? AND cycle = ? AND user_id = ?
         ORDER BY innings DESC, over_number DESC`,
      )
      .all(matchId, cycle, userId) as Record<string, unknown>[];
    return rows.map((r) => this.mapPrediction(r));
  }

  async getLeaderboard(matchId: string, cycle?: number): Promise<LeaderboardEntry[]> {
    const sql =
      cycle !== undefined
        ? `SELECT user_id, user_name,
                  COALESCE(SUM(points_awarded), 0) AS points,
                  SUM(CASE WHEN points_awarded = 10 THEN 1 ELSE 0 END) AS exact_hits,
                  SUM(CASE WHEN points_awarded = 3 THEN 1 ELSE 0 END) AS close_hits,
                  COUNT(*) AS total_predictions,
                  SUM(CASE WHEN status = 'scored' THEN 1 ELSE 0 END) AS scored_predictions
           FROM predictions
           WHERE match_id = ? AND cycle = ?
           GROUP BY user_id, user_name
           ORDER BY points DESC, exact_hits DESC, scored_predictions ASC, user_name ASC`
        : `SELECT user_id, user_name,
                  COALESCE(SUM(points_awarded), 0) AS points,
                  SUM(CASE WHEN points_awarded = 10 THEN 1 ELSE 0 END) AS exact_hits,
                  SUM(CASE WHEN points_awarded = 3 THEN 1 ELSE 0 END) AS close_hits,
                  COUNT(*) AS total_predictions,
                  SUM(CASE WHEN status = 'scored' THEN 1 ELSE 0 END) AS scored_predictions
           FROM predictions
           WHERE match_id = ?
           GROUP BY user_id, user_name
           ORDER BY points DESC, exact_hits DESC, scored_predictions ASC, user_name ASC`;

    const rows = (cycle !== undefined
      ? this.db.prepare(sql).all(matchId, cycle)
      : this.db.prepare(sql).all(matchId)) as Record<string, unknown>[];

    return rows.map((r, i) => ({
      rank: i + 1,
      userId: String(r.user_id),
      name: String(r.user_name),
      points: Number(r.points ?? 0),
      exactHits: Number(r.exact_hits ?? 0),
      closeHits: Number(r.close_hits ?? 0),
      totalPredictions: Number(r.total_predictions ?? 0),
      scoredPredictions: Number(r.scored_predictions ?? 0),
    }));
  }

  // --- Chat ---
  async insertChatMessage(input: Omit<ChatMessageRecord, 'createdAt'>): Promise<ChatMessageRecord> {
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(input.id, input.matchId, input.userId, input.userName, input.userRole, input.text, createdAt);
    return { ...input, createdAt };
  }

  async getRecentChatMessages(matchId: string, limit = 50): Promise<ChatMessageRecord[]> {
    const rows = this.db
      .prepare(`SELECT * FROM chat_messages WHERE match_id = ? ORDER BY created_at DESC LIMIT ?`)
      .all(matchId, limit) as Record<string, unknown>[];
    return rows.reverse().map((r) => ({
      id: String(r.id),
      matchId: String(r.match_id),
      userId: String(r.user_id),
      userName: String(r.user_name),
      userRole: r.user_role as UserRole,
      text: String(r.text),
      createdAt: String(r.created_at),
    }));
  }

  // --- Innings summaries ---
  async saveInningsSummary(summary: Omit<InningsSummaryRecord, 'createdAt'>): Promise<InningsSummaryRecord> {
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO innings_summaries (id, match_id, cycle, innings, batting_team, score, headline, highlights_json, provider, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(match_id, cycle, innings) DO UPDATE SET
           headline = excluded.headline,
           highlights_json = excluded.highlights_json,
           provider = excluded.provider,
           score = excluded.score`,
      )
      .run(
        summary.id,
        summary.matchId,
        summary.cycle,
        summary.innings,
        summary.battingTeam,
        summary.score,
        summary.headline,
        JSON.stringify(summary.highlights),
        summary.provider,
        createdAt,
      );
    return { ...summary, createdAt };
  }

  async getInningsSummaries(matchId: string, cycle?: number): Promise<InningsSummaryRecord[]> {
    const rows = (cycle !== undefined
      ? this.db
          .prepare(`SELECT * FROM innings_summaries WHERE match_id = ? AND cycle = ? ORDER BY innings ASC`)
          .all(matchId, cycle)
      : this.db
          .prepare(`SELECT * FROM innings_summaries WHERE match_id = ? ORDER BY cycle DESC, innings ASC`)
          .all(matchId)) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      matchId: String(r.match_id),
      cycle: Number(r.cycle),
      innings: Number(r.innings) as 1 | 2,
      battingTeam: String(r.batting_team),
      score: String(r.score),
      headline: String(r.headline),
      highlights: JSON.parse(String(r.highlights_json)) as [string, string, string],
      provider: String(r.provider),
      createdAt: String(r.created_at),
    }));
  }

  // --- Push subscriptions ---
  async upsertPushSubscription(sub: Omit<PushSubscriptionRecord, 'createdAt'>): Promise<void> {
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, user_id, match_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           user_id = excluded.user_id,
           match_id = excluded.match_id`,
      )
      .run(sub.id, sub.endpoint, sub.p256dh, sub.auth, sub.userId, sub.matchId, createdAt);
  }

  async deletePushSubscription(endpoint: string): Promise<void> {
    this.db.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ?`).run(endpoint);
  }

  async getPushSubscriptions(matchId: string): Promise<PushSubscriptionRecord[]> {
    const rows = this.db
      .prepare(`SELECT * FROM push_subscriptions WHERE match_id = ? OR match_id = '*'`)
      .all(matchId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      endpoint: String(r.endpoint),
      p256dh: String(r.p256dh),
      auth: String(r.auth),
      userId: r.user_id ? String(r.user_id) : null,
      matchId: String(r.match_id),
      createdAt: String(r.created_at),
    }));
  }
}
