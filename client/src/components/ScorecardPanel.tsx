import { useState } from 'react';
import type { InningsScorecard, ScorecardSnapshot } from '../types';

function InningsCard({ inn }: { inn: InningsScorecard }) {
  return (
    <div className="space-y-4">
      {/* Header summary */}
      <div className="flex items-center justify-between rounded-xl bg-white/[0.04] border border-white/10 px-4 py-3">
        <div>
          <p className="font-display font-bold text-white text-sm">{inn.battingTeam} Innings</p>
          <p className="text-[11px] text-slate-400">
            Extras {inn.extras.total} (wd {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})
          </p>
        </div>
        <div className="text-right font-mono tabular-nums">
          <p className="text-lg font-bold text-white">
            {inn.runs}/{inn.wickets}
          </p>
          <p className="text-[11px] text-emerald-400">{inn.overs} ov · RR {inn.runRate.toFixed(2)}</p>
        </div>
      </div>

      {/* Batting table */}
      <div className="rounded-xl border border-white/10 bg-[#0c1424] overflow-x-auto">
        <table className="w-full text-xs text-left min-w-[380px]">
          <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-slate-400 border-b border-white/10">
            <tr>
              <th className="py-2.5 px-3 font-semibold">Batter</th>
              <th className="py-2.5 px-2 text-right font-semibold">R</th>
              <th className="py-2.5 px-2 text-right font-semibold">B</th>
              <th className="py-2.5 px-2 text-right font-semibold">4s</th>
              <th className="py-2.5 px-2 text-right font-semibold">6s</th>
              <th className="py-2.5 px-3 text-right font-semibold">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {inn.batting.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-5 text-center text-slate-500">
                  Innings has not started yet.
                </td>
              </tr>
            ) : (
              inn.batting.map((b) => (
                <tr key={b.playerId} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 px-3">
                    <p className={`font-semibold ${!b.isOut ? 'text-emerald-300' : 'text-slate-200'}`}>
                      {b.name}
                      {b.onStrike && !b.isOut && <span className="ml-1 text-emerald-400">*</span>}
                    </p>
                    <p className="text-[11px] text-slate-500">{b.dismissal}</p>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono font-bold text-white tabular-nums">{b.runs}</td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-400 tabular-nums">{b.balls}</td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-400 tabular-nums">{b.fours}</td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-400 tabular-nums">{b.sixes}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-300 tabular-nums">{b.strikeRate.toFixed(1)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Bowling table */}
      <div className="rounded-xl border border-white/10 bg-[#0c1424] overflow-x-auto">
        <table className="w-full text-xs text-left min-w-[380px]">
          <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-slate-400 border-b border-white/10">
            <tr>
              <th className="py-2.5 px-3 font-semibold">Bowler</th>
              <th className="py-2.5 px-2 text-right font-semibold">O</th>
              <th className="py-2.5 px-2 text-right font-semibold">M</th>
              <th className="py-2.5 px-2 text-right font-semibold">R</th>
              <th className="py-2.5 px-2 text-right font-semibold">W</th>
              <th className="py-2.5 px-3 text-right font-semibold">ECO</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {inn.bowling.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-5 text-center text-slate-500">
                  No overs bowled yet.
                </td>
              </tr>
            ) : (
              inn.bowling.map((bw) => (
                <tr key={bw.playerId} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 px-3 font-semibold text-slate-200">{bw.name}</td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-300 tabular-nums">{bw.overs}</td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-400 tabular-nums">{bw.maidens}</td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-300 tabular-nums">{bw.runs}</td>
                  <td className="py-2.5 px-2 text-right font-mono font-bold text-amber-300 tabular-nums">{bw.wickets}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-300 tabular-nums">{bw.economy.toFixed(2)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Fall of wickets */}
      {inn.fallOfWickets.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-[#0c1424] p-3.5">
          <h4 className="text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-2">Fall of Wickets</h4>
          <div className="flex flex-wrap gap-1.5">
            {inn.fallOfWickets.map((f) => (
              <span
                key={f.wicketNumber}
                className="text-[11px] font-mono bg-red-500/10 border border-red-500/20 text-red-200 rounded-lg px-2 py-1 tabular-nums"
              >
                {f.score}-{f.wicketNumber} ({f.batterName}, {f.overs})
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ScorecardPanel({ scorecard }: { scorecard: ScorecardSnapshot }) {
  const [selected, setSelected] = useState<1 | 2>(scorecard.innings2 ? 2 : 1);
  const active = selected === 2 && scorecard.innings2 ? scorecard.innings2 : scorecard.innings1;

  return (
    <div className="space-y-3">
      {scorecard.innings2 && (
        <div className="flex gap-1.5 bg-white/[0.04] p-1 rounded-xl border border-white/10 w-fit" role="tablist">
          {([1, 2] as const).map((innNum) => {
            const inn = innNum === 1 ? scorecard.innings1 : scorecard.innings2!;
            return (
              <button
                key={innNum}
                role="tab"
                aria-selected={selected === innNum}
                onClick={() => setSelected(innNum)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  selected === innNum
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {inn.battingTeamShort} {inn.runs}/{inn.wickets}
              </button>
            );
          })}
        </div>
      )}
      <InningsCard inn={active} />
    </div>
  );
}
