import { Radio, Sparkles } from 'lucide-react';
import type { BallRecord, InningsSummary } from '../types';

function badgeStyle(label: string): string {
  if (label === 'W') return 'bg-red-500 text-white border-red-400';
  if (label === '6') return 'bg-violet-500 text-white border-violet-400';
  if (label === '4') return 'bg-emerald-500 text-slate-950 border-emerald-300 font-extrabold';
  if (label.includes('wd') || label.includes('nb')) return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  if (label === '0') return 'bg-slate-800 text-slate-400 border-slate-700';
  return 'bg-slate-700/80 text-white border-slate-600';
}

export function BallFeed({
  balls,
  summaries,
}: {
  balls: BallRecord[];
  summaries: InningsSummary[];
}) {
  if (balls.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/10 bg-[#0c1424]/60 p-10 text-center">
        <Radio className="w-8 h-8 text-emerald-500/60 mx-auto mb-3 animate-pulse" />
        <p className="text-sm font-semibold text-slate-200">Tuning into the live pitch feed</p>
        <p className="text-xs text-slate-500 mt-1">
          Deliveries and grounded AI commentary appear here the instant the ball is bowled.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* G2: Innings Summaries with 3 highlights */}
      {summaries.map((sum) => (
        <article
          key={sum.id}
          className="rounded-2xl border border-sky-400/30 bg-gradient-to-br from-sky-950/60 via-[#0c1424] to-[#0c1424] p-4 shadow-lg animate-ball-pop"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
              <Sparkles className="w-3.5 h-3.5" />
              Innings {sum.innings} AI Summary
            </span>
            <span className="text-[10px] font-mono text-slate-400">{sum.score}</span>
          </div>
          <h3 className="font-display font-bold text-sm text-white mb-2">{sum.headline}</h3>
          <ul className="space-y-1.5 text-xs text-slate-300">
            {sum.highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-sky-500/20 text-sky-300 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {i + 1}
                </span>
                <span className="leading-relaxed">{h}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}

      {/* Ball-by-ball cards */}
      <div className="rounded-2xl border border-white/10 bg-[#0c1424] divide-y divide-white/[0.06] overflow-hidden">
        {balls.map((ball) => (
          <div
            key={ball.seq}
            className="animate-ball-pop flex items-start gap-3 px-4 py-3 hover:bg-white/[0.02] transition"
          >
            {/* Over number + event chip */}
            <div className="flex flex-col items-center gap-1 shrink-0 w-11">
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {ball.overNumber - 1}.{ball.ballInOver}
              </span>
              <span
                className={`min-w-[30px] h-7 px-1.5 rounded-lg border text-xs font-mono font-bold tabular-nums flex items-center justify-center ${badgeStyle(ball.eventLabel)}`}
              >
                {ball.eventLabel}
              </span>
            </div>

            {/* Commentary body */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-200 truncate">
                  {ball.bowlerName} <span className="text-slate-500 font-normal">to</span> {ball.batterName}
                </p>
                <span className="text-[10px] font-mono text-slate-600 shrink-0 tabular-nums">#{ball.seq}</span>
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                {ball.commentary ?? (
                  <span className="text-slate-500 italic">Generating grounded AI commentary...</span>
                )}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
