import pg from 'pg';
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

const { Pool } = pg;

/**
 * PostgreSQL Repository implementation used automatically when DATABASE_URL is set.
 * Mirrors the exact SQLite schema & atomic sequence allocation semantics
 * (using advisory transaction locks per match for strictly monotonic seq numbers).
 */
export class PostgresRepository implements Repository {
  readonly driver = 'postgres' as const;
  private readonly pool: pg.Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl, max: 20 });
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('fan', 'admin')),
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL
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
        team_a_players JSONB NOT NULL,
        team_b_players JSONB NOT NULL,
        batting_first_team TEXT NOT NULL,
        toss_summary TEXT NOT NULL,
        current_cycle INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS balls (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        seq INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        over_number INTEGER NOT NULL,
        ball_in_over INTEGER NOT NULL,
        is_legal BOOLEAN NOT NULL,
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
        is_boundary BOOLEAN NOT NULL,
        is_six BOOLEAN NOT NULL,
        is_wicket BOOLEAN NOT NULL,
        wicket_type TEXT,
        dismissed_batter_id TEXT,
        dismissed_batter_name TEXT,
        fielder_name TEXT,
        event_label TEXT NOT NULL,
        commentary TEXT,
        commentary_provider TEXT,
        created_at TIMESTAMPTZ NOT NULL,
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
        created_at TIMESTAMPTZ NOT NULL,
        scored_at TIMESTAMPTZ,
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
        created_at TIMESTAMPTZ NOT NULL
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
        highlights_json JSONB NOT NULL,
        provider TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        UNIQUE (match_id, cycle, innings)
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id TEXT PRIMARY KEY,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_id TEXT,
        match_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL
      );
    `);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async createUser(input: { id: string; email: string; name: string; role: UserRole; passwordHash: string }): Promise<User> {
    const createdAt = new Date().toISOString();
    await this.pool.query(
      `INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
      [input.id, input.email.toLowerCase(), input.name, input.role, input.passwordHash, createdAt],
    );
    return { id: input.id, email: input.email.toLowerCase(), name: input.name, role: input.role, createdAt };
  }

  async getUserByEmail(email: string): Promise<UserWithPassword | null> {
    const res = await this.pool.query(
      `SELECT id, email, name, role, password_hash, created_at FROM users WHERE email = $1`,
      [email.toLowerCase()],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      passwordHash: row.password_hash,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  async getUserById(id: string): Promise<User | null> {
    const res = await this.pool.query(`SELECT id, email, name, role, created_at FROM users WHERE id = $1`, [id]);
    const row = res.rows[0];
    if (!row) return null;
    return { id: row.id, email: row.email, name: row.name, role: row.role, createdAt: new Date(row.created_at).toISOString() };
  }

  private mapMatch(row: any): MatchRecord {
    return {
      id: row.id,
      title: row.title,
      shortTitle: row.short_title,
      format: row.format,
      venue: row.venue,
      totalOvers: Number(row.total_overs),
      status: row.status,
      teamA: row.team_a,
      teamAShort: row.team_a_short,
      teamB: row.team_b,
      teamBShort: row.team_b_short,
      teamAPlayers: typeof row.team_a_players === 'string' ? JSON.parse(row.team_a_players) : row.team_a_players,
      teamBPlayers: typeof row.team_b_players === 'string' ? JSON.parse(row.team_b_players) : row.team_b_players,
      battingFirstTeam: row.batting_first_team,
      tossSummary: row.toss_summary,
      currentCycle: Number(row.current_cycle),
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  async upsertMatch(match: MatchRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO matches (
        id, title, short_title, format, venue, total_overs, status,
        team_a, team_a_short, team_b, team_b_short, team_a_players, team_b_players,
        batting_first_team, toss_summary, current_cycle, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
      ON CONFLICT(id) DO UPDATE SET
        title = EXCLUDED.title,
        short_title = EXCLUDED.short_title,
        venue = EXCLUDED.venue,
        team_a_players = EXCLUDED.team_a_players,
        team_b_players = EXCLUDED.team_b_players,
        toss_summary = EXCLUDED.toss_summary,
        updated_at = EXCLUDED.updated_at`,
      [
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
      ],
    );
  }

  async listMatches(): Promise<MatchRecord[]> {
    const res = await this.pool.query(
      `SELECT * FROM matches ORDER BY CASE WHEN id = 'demo' THEN 0 ELSE 1 END, created_at ASC`,
    );
    return res.rows.map((r) => this.mapMatch(r));
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    const res = await this.pool.query(`SELECT * FROM matches WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapMatch(res.rows[0]) : null;
  }

  async updateMatchState(id: string, patch: { status?: MatchRecord['status']; currentCycle?: number }): Promise<void> {
    const updatedAt = new Date().toISOString();
    if (patch.status !== undefined && patch.currentCycle !== undefined) {
      await this.pool.query(`UPDATE matches SET status=$1, current_cycle=$2, updated_at=$3 WHERE id=$4`, [
        patch.status,
        patch.currentCycle,
        updatedAt,
        id,
      ]);
    } else if (patch.status !== undefined) {
      await this.pool.query(`UPDATE matches SET status=$1, updated_at=$2 WHERE id=$3`, [patch.status, updatedAt, id]);
    } else if (patch.currentCycle !== undefined) {
      await this.pool.query(`UPDATE matches SET current_cycle=$1, updated_at=$2 WHERE id=$3`, [
        patch.currentCycle,
        updatedAt,
        id,
      ]);
    }
  }

  private mapBall(row: any): BallRecord {
    return {
      id: row.id,
      matchId: row.match_id,
      cycle: Number(row.cycle),
      seq: Number(row.seq),
      innings: Number(row.innings) as 1 | 2,
      overNumber: Number(row.over_number),
      ballInOver: Number(row.ball_in_over),
      isLegal: Boolean(row.is_legal),
      batterId: row.batter_id,
      batterName: row.batter_name,
      nonStrikerId: row.non_striker_id,
      nonStrikerName: row.non_striker_name,
      bowlerId: row.bowler_id,
      bowlerName: row.bowler_name,
      runsOffBat: Number(row.runs_off_bat),
      extras: Number(row.extras),
      extraType: row.extra_type,
      totalRuns: Number(row.total_runs),
      isBoundary: Boolean(row.is_boundary),
      isSix: Boolean(row.is_six),
      isWicket: Boolean(row.is_wicket),
      wicketType: row.wicket_type || null,
      dismissedBatterId: row.dismissed_batter_id || null,
      dismissedBatterName: row.dismissed_batter_name || null,
      fielderName: row.fielder_name || null,
      eventLabel: row.event_label,
      commentary: row.commentary || null,
      commentaryProvider: row.commentary_provider || null,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  async insertBall(ball: Omit<BallRecord, 'seq'>): Promise<BallRecord> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [ball.matchId]);
      const maxRes = await client.query(`SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = $1`, [
        ball.matchId,
      ]);
      const nextSeq = Number(maxRes.rows[0]?.max_seq ?? 0) + 1;
      await client.query(
        `INSERT INTO balls (
          id, match_id, cycle, seq, innings, over_number, ball_in_over, is_legal,
          batter_id, batter_name, non_striker_id, non_striker_name, bowler_id, bowler_name,
          runs_off_bat, extras, extra_type, total_runs, is_boundary, is_six,
          is_wicket, wicket_type, dismissed_batter_id, dismissed_batter_name, fielder_name,
          event_label, commentary, commentary_provider, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)`,
        [
          ball.id,
          ball.matchId,
          ball.cycle,
          nextSeq,
          ball.innings,
          ball.overNumber,
          ball.ballInOver,
          ball.isLegal,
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
          ball.isBoundary,
          ball.isSix,
          ball.isWicket,
          ball.wicketType,
          ball.dismissedBatterId,
          ball.dismissedBatterName,
          ball.fielderName,
          ball.eventLabel,
          ball.commentary,
          ball.commentaryProvider,
          ball.createdAt,
        ],
      );
      await client.query('COMMIT');
      return { ...ball, seq: nextSeq };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getMaxSeq(matchId: string): Promise<number> {
    const res = await this.pool.query(`SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = $1`, [
      matchId,
    ]);
    return Number(res.rows[0]?.max_seq ?? 0);
  }

  async getBallsSince(matchId: string, sinceSeq: number, limit = 500): Promise<BallRecord[]> {
    const res = await this.pool.query(
      `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT $3`,
      [matchId, sinceSeq, limit],
    );
    return res.rows.map((r) => this.mapBall(r));
  }

  async getBallsForCycle(matchId: string, cycle: number): Promise<BallRecord[]> {
    const res = await this.pool.query(`SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq ASC`, [
      matchId,
      cycle,
    ]);
    return res.rows.map((r) => this.mapBall(r));
  }

  async updateBallCommentary(matchId: string, seq: number, commentary: string, provider: string): Promise<void> {
    await this.pool.query(`UPDATE balls SET commentary=$1, commentary_provider=$2 WHERE match_id=$3 AND seq=$4`, [
      commentary,
      provider,
      matchId,
      seq,
    ]);
  }

  async pruneOldCycles(matchId: string, keepMinCycle: number): Promise<void> {
    await this.pool.query(`DELETE FROM balls WHERE match_id = $1 AND cycle < $2`, [matchId, keepMinCycle]);
    await this.pool.query(`DELETE FROM predictions WHERE match_id = $1 AND cycle < $2`, [matchId, keepMinCycle]);
    await this.pool.query(`DELETE FROM innings_summaries WHERE match_id = $1 AND cycle < $2`, [matchId, keepMinCycle]);
  }

  private mapPrediction(row: any): PredictionRecord {
    return {
      id: row.id,
      matchId: row.match_id,
      cycle: Number(row.cycle),
      userId: row.user_id,
      userName: row.user_name,
      innings: Number(row.innings) as 1 | 2,
      overNumber: Number(row.over_number),
      bucket: row.bucket,
      status: row.status,
      actualRuns: row.actual_runs !== null ? Number(row.actual_runs) : null,
      actualBucket: row.actual_bucket || null,
      pointsAwarded: row.points_awarded !== null ? Number(row.points_awarded) : null,
      createdAt: new Date(row.created_at).toISOString(),
      scoredAt: row.scored_at ? new Date(row.scored_at).toISOString() : null,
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
    await this.pool.query(
      `INSERT INTO predictions (id, match_id, cycle, user_id, user_name, innings, over_number, bucket, status, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9)`,
      [
        input.id,
        input.matchId,
        input.cycle,
        input.userId,
        input.userName,
        input.innings,
        input.overNumber,
        input.bucket,
        createdAt,
      ],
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
    const res = await this.pool.query(
      `SELECT * FROM predictions WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over_number=$4 AND status='pending'`,
      [matchId, cycle, innings, overNumber],
    );
    return res.rows.map((r) => this.mapPrediction(r));
  }

  async scorePrediction(
    id: string,
    actualRuns: number,
    actualBucket: PredictionBucket,
    pointsAwarded: number,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE predictions SET status='scored', actual_runs=$1, actual_bucket=$2, points_awarded=$3, scored_at=$4 WHERE id=$5`,
      [actualRuns, actualBucket, pointsAwarded, new Date().toISOString(), id],
    );
  }

  async getUserPredictions(matchId: string, cycle: number, userId: string): Promise<PredictionRecord[]> {
    const res = await this.pool.query(
      `SELECT * FROM predictions WHERE match_id=$1 AND cycle=$2 AND user_id=$3 ORDER BY innings DESC, over_number DESC`,
      [matchId, cycle, userId],
    );
    return res.rows.map((r) => this.mapPrediction(r));
  }

  async getLeaderboard(matchId: string, cycle?: number): Promise<LeaderboardEntry[]> {
    const res =
      cycle !== undefined
        ? await this.pool.query(
            `SELECT user_id, user_name,
                    COALESCE(SUM(points_awarded), 0) AS points,
                    SUM(CASE WHEN points_awarded = 10 THEN 1 ELSE 0 END) AS exact_hits,
                    SUM(CASE WHEN points_awarded = 3 THEN 1 ELSE 0 END) AS close_hits,
                    COUNT(*) AS total_predictions,
                    SUM(CASE WHEN status = 'scored' THEN 1 ELSE 0 END) AS scored_predictions
             FROM predictions WHERE match_id=$1 AND cycle=$2
             GROUP BY user_id, user_name
             ORDER BY points DESC, exact_hits DESC, scored_predictions ASC, user_name ASC`,
            [matchId, cycle],
          )
        : await this.pool.query(
            `SELECT user_id, user_name,
                    COALESCE(SUM(points_awarded), 0) AS points,
                    SUM(CASE WHEN points_awarded = 10 THEN 1 ELSE 0 END) AS exact_hits,
                    SUM(CASE WHEN points_awarded = 3 THEN 1 ELSE 0 END) AS close_hits,
                    COUNT(*) AS total_predictions,
                    SUM(CASE WHEN status = 'scored' THEN 1 ELSE 0 END) AS scored_predictions
             FROM predictions WHERE match_id=$1
             GROUP BY user_id, user_name
             ORDER BY points DESC, exact_hits DESC, scored_predictions ASC, user_name ASC`,
            [matchId],
          );

    return res.rows.map((r, i) => ({
      rank: i + 1,
      userId: r.user_id,
      name: r.user_name,
      points: Number(r.points ?? 0),
      exactHits: Number(r.exact_hits ?? 0),
      closeHits: Number(r.close_hits ?? 0),
      totalPredictions: Number(r.total_predictions ?? 0),
      scoredPredictions: Number(r.scored_predictions ?? 0),
    }));
  }

  async insertChatMessage(input: Omit<ChatMessageRecord, 'createdAt'>): Promise<ChatMessageRecord> {
    const createdAt = new Date().toISOString();
    await this.pool.query(
      `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [input.id, input.matchId, input.userId, input.userName, input.userRole, input.text, createdAt],
    );
    return { ...input, createdAt };
  }

  async getRecentChatMessages(matchId: string, limit = 50): Promise<ChatMessageRecord[]> {
    const res = await this.pool.query(
      `SELECT * FROM chat_messages WHERE match_id=$1 ORDER BY created_at DESC LIMIT $2`,
      [matchId, limit],
    );
    return res.rows.reverse().map((r) => ({
      id: r.id,
      matchId: r.match_id,
      userId: r.user_id,
      userName: r.user_name,
      userRole: r.user_role,
      text: r.text,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async saveInningsSummary(summary: Omit<InningsSummaryRecord, 'createdAt'>): Promise<InningsSummaryRecord> {
    const createdAt = new Date().toISOString();
    await this.pool.query(
      `INSERT INTO innings_summaries (id, match_id, cycle, innings, batting_team, score, headline, highlights_json, provider, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT(match_id, cycle, innings) DO UPDATE SET
         headline=EXCLUDED.headline, highlights_json=EXCLUDED.highlights_json, provider=EXCLUDED.provider, score=EXCLUDED.score`,
      [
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
      ],
    );
    return { ...summary, createdAt };
  }

  async getInningsSummaries(matchId: string, cycle?: number): Promise<InningsSummaryRecord[]> {
    const res =
      cycle !== undefined
        ? await this.pool.query(
            `SELECT * FROM innings_summaries WHERE match_id=$1 AND cycle=$2 ORDER BY innings ASC`,
            [matchId, cycle],
          )
        : await this.pool.query(
            `SELECT * FROM innings_summaries WHERE match_id=$1 ORDER BY cycle DESC, innings ASC`,
            [matchId],
          );
    return res.rows.map((r) => ({
      id: r.id,
      matchId: r.match_id,
      cycle: Number(r.cycle),
      innings: Number(r.innings) as 1 | 2,
      battingTeam: r.batting_team,
      score: r.score,
      headline: r.headline,
      highlights: typeof r.highlights_json === 'string' ? JSON.parse(r.highlights_json) : r.highlights_json,
      provider: r.provider,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async upsertPushSubscription(sub: Omit<PushSubscriptionRecord, 'createdAt'>): Promise<void> {
    await this.pool.query(
      `INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, user_id, match_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT(endpoint) DO UPDATE SET p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth, user_id=EXCLUDED.user_id, match_id=EXCLUDED.match_id`,
      [sub.id, sub.endpoint, sub.p256dh, sub.auth, sub.userId, sub.matchId, new Date().toISOString()],
    );
  }

  async deletePushSubscription(endpoint: string): Promise<void> {
    await this.pool.query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [endpoint]);
  }

  async getPushSubscriptions(matchId: string): Promise<PushSubscriptionRecord[]> {
    const res = await this.pool.query(`SELECT * FROM push_subscriptions WHERE match_id=$1 OR match_id='*'`, [
      matchId,
    ]);
    return res.rows.map((r) => ({
      id: r.id,
      endpoint: r.endpoint,
      p256dh: r.p256dh,
      auth: r.auth,
      userId: r.user_id || null,
      matchId: r.match_id,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
}
