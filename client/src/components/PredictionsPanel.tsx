import { useState } from 'react';
import { Award, CheckCircle2, Clock, Lock, Trophy } from 'lucide-react';
import { api, ApiError } from '../api';
import type { LeaderboardEntry, PredictionBucket, PredictionRecord, ScorecardSnapshot, User } from '../types';

const BUCKETS: Array<{ value: PredictionBucket; label: string; desc: string }> = [
  { value: '0-5', label: '0–5', desc: 'Quiet over' },
  { value: '6-10', label: '6–10', desc: 'Steady over' },
  { value: '11+', label: '11+', desc: 'Big over!' },
];

export function PredictionsPanel({
  matchId,
  scorecard,
  user,
  token,
  myPredictions,
  leaderboard,
  onPredictionCreated,
  onOpenAuth,
  onToast,
}: {
  matchId: string;
  scorecard: ScorecardSnapshot;
  user: User | null;
  token: string | null;
  myPredictions: PredictionRecord[];
  leaderboard: LeaderboardEntry[];
  onPredictionCreated: (pred: PredictionRecord) => void;
  onOpenAuth: () => void;
  onToast: (kind: 'info' | 'error', title: string, body: string) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = scorecard.nextPredictableOver;
  const existingForNext = next
    ? myPredictions.find((p) => p.innings === next.innings && p.overNumber === next.over)
    : undefined;

  const submit = async (bucket: PredictionBucket) => {
    if (!user || !token) {
      onOpenAuth();
      return;
    }
    if (!next) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createPrediction(
        matchId,
        { innings: next.innings, over: next.over, bucket },
        token,
      );
      onPredictionCreated(res.prediction);
      onToast('info', 'Prediction locked in!', `Inn ${next.innings} · Over ${next.over} → ${bucket} runs`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not save prediction';
      setError(msg);
      onToast('error', 'Prediction rejected', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Prediction Card */}
      <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-950/25 via-[#0c1424] to-[#0c1424] p-4">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <h3 className="font-display font-bold text-sm text-white flex items-center gap-1.5">
              <Award className="w-4 h-4 text-amber-400" />
              Predict Next Over
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              <strong className="text-emerald-300">10 pts</strong> exact bucket ·{' '}
              <strong className="text-sky-300">3 pts</strong> adjacent bucket · locks on first ball
            </p>
          </div>
          {next && (
            <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 tabular-nums">
              <Clock className="w-3 h-3" />
              Inn {next.innings} · Ov {next.over}
            </span>
          )}
        </div>

        {!next ? (
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
            <Lock className="w-4 h-4" />
            All overs are locked or underway. Waiting for next innings or match cycle!
          </div>
        ) : existingForNext ? (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <p className="text-xs font-bold text-emerald-200">
                  Locked: {existingForNext.bucket} runs
                </p>
                <p className="text-[11px] text-slate-400">
                  Scoring automatically after Innings {next.innings}, Over {next.over} finishes.
                </p>
              </div>
            </div>
            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
              Pending
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => (
              <button
                key={b.value}
                disabled={submitting}
                onClick={() => void submit(b.value)}
                className="group rounded-xl border border-white/10 bg-white/[0.04] hover:bg-amber-500/15 hover:border-amber-400/50 p-3 text-center transition disabled:opacity-50 cursor-pointer"
              >
                <span className="block font-display text-lg font-bold text-white group-hover:text-amber-300 tabular-nums">
                  {b.label}
                </span>
                <span className="block text-[10px] text-slate-400 mt-0.5">{b.desc}</span>
              </button>
            ))}
          </div>
        )}

        {!user && next && (
          <p className="text-[11px] text-slate-400 mt-2.5 text-center">
            <button onClick={onOpenAuth} className="text-emerald-400 hover:underline font-semibold cursor-pointer">
              Sign in
            </button>{' '}
            to submit your prediction and climb the live leaderboard.
          </p>
        )}

        {error && (
          <p className="mt-2.5 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2" role="alert">
            {error}
          </p>
        )}
      </div>

      {/* User's recent predictions */}
      {myPredictions.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#0c1424] p-4">
          <h4 className="text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-2.5">
            Your Predictions
          </h4>
          <div className="space-y-1.5">
            {myPredictions.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-white/[0.03] border border-white/[0.06]"
              >
                <span className="font-mono text-slate-300 tabular-nums">
                  Inn {p.innings} · Ov {p.overNumber}
                </span>
                <span className="font-bold text-white tabular-nums">{p.bucket}</span>
                {p.status === 'scored' ? (
                  <span
                    className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded tabular-nums ${
                      p.pointsAwarded === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.pointsAwarded === 3
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {p.actualRuns} runs · +{p.pointsAwarded} pts
                  </span>
                ) : (
                  <span className="text-[10px] text-amber-300/80 font-mono uppercase">Pending</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Leaderboard */}
      <div className="rounded-2xl border border-white/10 bg-[#0c1424] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <h4 className="font-display font-bold text-sm text-white flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-400" />
            Live Leaderboard
          </h4>
          <span className="text-[10px] font-mono text-slate-500 tabular-nums">
            {leaderboard.length} {leaderboard.length === 1 ? 'fan' : 'fans'}
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No scored predictions yet. Be the first fan on the board!
          </div>
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {leaderboard.slice(0, 15).map((entry) => (
              <div
                key={entry.userId}
                className={`flex items-center justify-between px-4 py-2.5 text-xs ${
                  entry.userId === user?.id ? 'bg-emerald-500/10' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full font-mono text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                      entry.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : entry.rank === 2
                          ? 'bg-slate-300 text-slate-950'
                          : entry.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {entry.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">
                      {entry.name}
                      {entry.userId === user?.id && (
                        <span className="ml-1.5 text-[10px] text-emerald-400">(you)</span>
                      )}
                    </p>
                    <p className="text-[10px] text-slate-500 tabular-nums">
                      {entry.exactHits} exact · {entry.closeHits} close · {entry.totalPredictions} picks
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-amber-300 tabular-nums shrink-0">
                  {entry.points} pts
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
