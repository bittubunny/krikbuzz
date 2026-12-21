import type {
  AskResponse,
  BallRecord,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchDetail,
  MatchListItem,
  PredictionBucket,
  PredictionRecord,
  ScorecardSnapshot,
  User,
} from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const SNAPSHOT_PREFIX = 'krikbuzz_snapshot_v1_';

export interface CachedMatchSnapshot {
  match: MatchDetail;
  scorecard: ScorecardSnapshot;
  summaries: InningsSummary[];
  savedAt: string;
}

export function saveOfflineSnapshot(matchId: string, snap: Omit<CachedMatchSnapshot, 'savedAt'>): void {
  try {
    localStorage.setItem(
      `${SNAPSHOT_PREFIX}${matchId}`,
      JSON.stringify({ ...snap, savedAt: new Date().toISOString() }),
    );
  } catch {
    // quota full or private mode
  }
}

export function loadOfflineSnapshot(matchId: string): CachedMatchSnapshot | null {
  try {
    const raw = localStorage.getItem(`${SNAPSHOT_PREFIX}${matchId}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedMatchSnapshot;
  } catch {
    return null;
  }
}

async function request<T>(path: string, opts: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...opts, headers });
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    // empty response
  }

  if (!res.ok) {
    const message =
      body?.error || body?.reason || body?.message || `Request failed (${res.status})`;
    throw new ApiError(res.status, message, body);
  }
  return body as T;
}

export const api = {
  health: () =>
    request<{
      status: string;
      instanceId: string;
      db: string;
      pubsub: string;
      llmProvider: string;
      wsClients: number;
    }>('/api/health'),

  signup: (email: string, password: string, name: string) =>
    request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: (token: string) => request<{ user: User }>('/api/auth/me', {}, token),

  listMatches: () => request<{ matches: MatchListItem[] }>('/api/matches'),

  getMatch: async (id: string) => {
    const data = await request<{
      match: MatchDetail;
      scorecard: ScorecardSnapshot;
      summaries: InningsSummary[];
      maxSeq: number;
    }>(`/api/matches/${encodeURIComponent(id)}`);
    saveOfflineSnapshot(id, {
      match: data.match,
      scorecard: data.scorecard,
      summaries: data.summaries,
    });
    return data;
  },

  getBallsSince: (id: string, since: number) =>
    request<{ balls: BallRecord[]; since: number; lastSeq: number }>(
      `/api/matches/${encodeURIComponent(id)}/balls?since=${since}`,
    ),

  createPrediction: (id: string, payload: { innings: 1 | 2; over: number; bucket: PredictionBucket }, token: string) =>
    request<{ prediction: PredictionRecord }>(
      `/api/matches/${encodeURIComponent(id)}/predictions`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  myPredictions: (id: string, token: string) =>
    request<{ predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(id)}/predictions/me`,
      {},
      token,
    ),

  leaderboard: (id: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${encodeURIComponent(id)}/leaderboard`),

  getChat: (id: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(id)}/chat?limit=60`),

  sendChat: (id: string, text: string, token: string) =>
    request<{ message: ChatMessage; remainingInWindow: number }>(
      `/api/matches/${encodeURIComponent(id)}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
      token,
    ),

  askMatch: (id: string, question: string) =>
    request<AskResponse>(`/api/matches/${encodeURIComponent(id)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  simulate: (
    id: string,
    payload: { action?: 'ball' | 'over' | 'start' | 'pause' | 'reset' | 'speed'; outcome?: string; intervalMs?: number },
    token: string,
  ) =>
    request<{ ok: boolean; simulator: { running: boolean; intervalMs: number } }>(
      `/api/matches/${encodeURIComponent(id)}/simulate`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  pushPublicKey: () => request<{ publicKey: string }>('/api/push/public-key'),

  pushSubscribe: (matchId: string, subscription: PushSubscriptionJSON, token?: string | null) =>
    request<{ subscribed: boolean }>(
      '/api/push/subscribe',
      { method: 'POST', body: JSON.stringify({ matchId, subscription }) },
      token,
    ),

  pushUnsubscribe: (endpoint: string) =>
    request<{ subscribed: boolean }>('/api/push/unsubscribe', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    }),
};
