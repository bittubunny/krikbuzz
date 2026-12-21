import { Activity, MapPin, Zap } from 'lucide-react';
import type { BallRecord, MatchDetail, ScorecardSnapshot } from '../types';

function chipStyle(label: string): string {
  if (label === 'W') return 'bg-red-500 text-white border-red-400 shadow-sm shadow-red-500/40';
  if (label === '6') return 'bg-violet-500 text-white border-violet-400 shadow-sm shadow-violet-500/40';
  if (label === '4') return 'bg-emerald-500 text-slate-950 border-emerald-300 font-extrabold shadow-sm shadow-emerald-500/40';
  if (label.includes('wd') || label.includes('nb')) return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  if (label === '0') return 'bg-slate-800/80 text-slate-400 border-slate-700';
  return 'bg-slate-700/70 text-slate-100 border-slate-600';
}

export function ScoreboardHero({
  match,
  scorecard,
  lastBall,
  flashKind,
  replayedCount,
}: {
  match: MatchDetail;
  scorecard: ScorecardSnapshot;
  lastBall: BallRecord | null;
  flashKind: 'wicket' | 'boundary' | 'six' | null;
  replayedCount: number;
}) {
  const activeInn =
    scorecard.currentInnings === 2 && scorecard.innings2 ? scorecard.innings2 : scorecard.innings1;
  const flashClass =
    flashKind === 'wicket'
      ? 'animate-flash-wicket border-red-500/50'
      : flashKind === 'six'
        ? 'animate-flash-six border-violet-400/50'
        : flashKind === 'boundary'
          ? 'animate-flash-boundary border-emerald-400/50'
          : 'border-white/10';

  const recent = scorecard.recentBalls.slice(0, 8).reverse();

  return (
    <section
      aria-label="Live scoreboard"
      className={`relative overflow-hidden rounded-2xl border ${flashClass} bg-gradient-to-br from-[#0e192d] via-[#0b1322] to-[#08101c] p-4 sm:p-5 shadow-2xl transition-colors duration-300`}
    >
      {/* Top metadata */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 border border-red-500/30 font-bold uppercase tracking-wider text-[10px]">
            <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
            {scorecard.status === 'completed' ? 'Final' : `Inn ${scorecard.currentInnings}`}
          </span>
          <span className="font-medium text-slate-300 truncate">{match.title}</span>
        </div>
        <div className="flex items-center gap-1.5 text-slate-400">
          <MapPin className="w-3 h-3 shrink-0" />
          <span className="truncate">{match.venue}</span>
        </div>
      </div>

      {/* Main score row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div aria-live="polite" aria-atomic="true">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 uppercase tracking-wider">
            <span>{activeInn.battingTeam}</span>
            <span className="text-slate-600">vs</span>
            <span className="text-slate-400">{activeInn.bowlingTeam}</span>
          </div>

          <div className="flex items-baseline gap-3 mt-1">
            <span className="font-display text-5xl sm:text-6xl font-bold tracking-tight text-white tabular-nums leading-none">
              {scorecard.runs}/{scorecard.wickets}
            </span>
            <div className="flex flex-col">
              <span className="font-mono text-lg sm:text-xl font-bold text-emerald-400 tabular-nums leading-tight">
                {scorecard.overs}
                <span className="text-xs font-normal text-slate-400 ml-1">/ {scorecard.totalOvers} ov</span>
              </span>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                CRR <strong className="text-slate-200">{scorecard.runRate.toFixed(2)}</strong>
                {scorecard.requiredRunRate !== null && (
                  <>
                    {' · '}RRR <strong className="text-amber-300">{scorecard.requiredRunRate.toFixed(2)}</strong>
                  </>
                )}
              </span>
            </div>
          </div>

          {/* 1st innings score or chase equation */}
          {scorecard.innings2 && (
            <p className="text-xs text-slate-300 mt-2 tabular-nums">
              {scorecard.innings1.battingTeamShort}:{' '}
              <strong className="text-white">
                {scorecard.innings1.runs}/{scorecard.innings1.wickets}
              </strong>{' '}
              ({scorecard.innings1.overs})
              {scorecard.target !== null && !scorecard.resultText && (
                <span className="ml-2 text-amber-300 font-medium">
                  · Need {scorecard.requiredRuns} off {scorecard.ballsRemaining} balls (Target {scorecard.target})
                </span>
              )}
            </p>
          )}
          {scorecard.resultText && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-lg px-2.5 py-1">
              <Zap className="w-3.5 h-3.5" />
              {scorecard.resultText}
            </p>
          )}
        </div>

        {/* Last ball spotlight badge */}
        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
          {lastBall && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Last Ball</span>
              <div
                key={lastBall.seq}
                className={`animate-ball-pop min-w-[48px] h-12 px-2.5 rounded-xl border flex items-center justify-center font-display text-2xl font-bold tabular-nums ${chipStyle(lastBall.eventLabel)}`}
              >
                {lastBall.eventLabel}
              </div>
            </div>
          )}
          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500 tabular-nums">
            <Activity className="w-3 h-3 text-emerald-500/70" />
            <span>seq #{scorecard.lastSeq}</span>
            {replayedCount > 0 && (
              <span className="text-sky-400">· {replayedCount} replayed</span>
            )}
          </div>
        </div>
      </div>

      {/* Crease strip: Batters + Bowler */}
      <div className="mt-4 pt-3.5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-xl bg-white/[0.03] border border-white/5 px-3 py-2 flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">Striker *</span>
            <p className="font-semibold text-white truncate">{scorecard.activeBatters.striker?.name ?? '—'}</p>
          </div>
          {scorecard.activeBatters.striker && (
            <div className="text-right font-mono tabular-nums shrink-0 ml-2">
              <span className="text-sm font-bold text-white">{scorecard.activeBatters.striker.runs}</span>
              <span className="text-slate-400"> ({scorecard.activeBatters.striker.balls})</span>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-white/[0.03] border border-white/5 px-3 py-2 flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Non-Striker</span>
            <p className="font-medium text-slate-200 truncate">{scorecard.activeBatters.nonStriker?.name ?? '—'}</p>
          </div>
          {scorecard.activeBatters.nonStriker && (
            <div className="text-right font-mono tabular-nums shrink-0 ml-2">
              <span className="text-sm font-bold text-slate-200">{scorecard.activeBatters.nonStriker.runs}</span>
              <span className="text-slate-400"> ({scorecard.activeBatters.nonStriker.balls})</span>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-white/[0.03] border border-white/5 px-3 py-2 flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[10px] text-sky-400 font-bold uppercase tracking-wider">Bowler</span>
            <p className="font-medium text-slate-200 truncate">{scorecard.activeBowler?.name ?? '—'}</p>
          </div>
          {scorecard.activeBowler && (
            <div className="text-right font-mono tabular-nums shrink-0 ml-2">
              <span className="text-sm font-bold text-white">
                {scorecard.activeBowler.wickets}/{scorecard.activeBowler.runs}
              </span>
              <span className="text-slate-400"> ({scorecard.activeBowler.overs})</span>
            </div>
          )}
        </div>
      </div>

      {/* Recent balls ticker */}
      <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-0.5">
        <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold shrink-0">Recent</span>
        {recent.length === 0 ? (
          <span className="text-xs text-slate-500">Waiting for first delivery...</span>
        ) : (
          recent.map((b) => (
            <span
              key={b.seq}
              title={`Over ${b.overNumber - 1}.${b.ballInOver} · ${b.bowlerName} to ${b.batterName}`}
              className={`shrink-0 min-w-[28px] h-7 px-1.5 rounded-full border text-xs font-mono font-bold tabular-nums flex items-center justify-center ${chipStyle(b.eventLabel)}`}
            >
              {b.eventLabel}
            </span>
          ))
        )}
        <span className="ml-auto text-[10px] text-slate-500 shrink-0 hidden sm:inline tabular-nums">
          P&apos;ship {activeInn.currentPartnership.runs} ({activeInn.currentPartnership.balls})
        </span>
      </div>
    </section>
  );
}
