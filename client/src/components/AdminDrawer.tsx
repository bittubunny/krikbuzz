import { useState } from 'react';
import { Pause, Play, RotateCcw, Sliders, X, Zap } from 'lucide-react';
import { api } from '../api';

const OUTCOMES = ['DOT', 'ONE', 'FOUR', 'SIX', 'WICKET', 'WIDE', 'NO_BALL'] as const;

export function AdminDrawer({
  open,
  onClose,
  matchId,
  token,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  matchId: string;
  token: string;
  onToast: (kind: 'info' | 'error', title: string, body: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const run = async (payload: Parameters<typeof api.simulate>[1], label: string) => {
    setBusy(true);
    try {
      await api.simulate(matchId, payload, token);
      onToast('info', 'Simulator command sent', label);
    } catch (err) {
      onToast('error', 'Admin command failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Admin simulator console"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-[#0c1424] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-amber-400" />
            <h2 className="font-display font-bold text-base text-white">Admin Match Controls</h2>
          </div>
          <button onClick={onClose} aria-label="Close admin panel" className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[11px] text-slate-400">
          Controlling match <code className="text-amber-300 font-mono">{matchId}</code> via{' '}
          <code className="text-slate-300 font-mono">POST /api/matches/{matchId}/simulate</code>.
        </p>

        {/* Playback controls */}
        <div className="grid grid-cols-3 gap-2">
          <button
            disabled={busy}
            onClick={() => void run({ action: 'start', intervalMs: 2500 }, 'Auto-loop started (2.5s/ball)')}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 py-2 text-xs font-semibold cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /> Start
          </button>
          <button
            disabled={busy}
            onClick={() => void run({ action: 'pause' }, 'Auto-loop paused')}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 border border-white/10 text-slate-200 hover:bg-slate-700 py-2 text-xs font-semibold cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" /> Pause
          </button>
          <button
            disabled={busy}
            onClick={() => void run({ action: 'reset' }, 'Started fresh match cycle')}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 hover:bg-red-500/25 py-2 text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>

        {/* Instant bowl */}
        <div className="grid grid-cols-2 gap-2">
          <button
            disabled={busy}
            onClick={() => void run({ action: 'ball' }, 'Bowled 1 delivery')}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 py-2.5 text-xs font-bold cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" /> Bowl 1 Ball
          </button>
          <button
            disabled={busy}
            onClick={() => void run({ action: 'over' }, 'Bowled 6 deliveries')}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white py-2.5 text-xs font-bold cursor-pointer"
          >
            Bowl 1 Over
          </button>
        </div>

        {/* Force specific delivery (awesome for live demos!) */}
        <div>
          <p className="text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-2">
            Force Delivery Outcome
          </p>
          <div className="flex flex-wrap gap-1.5">
            {OUTCOMES.map((o) => (
              <button
                key={o}
                disabled={busy}
                onClick={() => void run({ action: 'ball', outcome: o }, `Forced ${o}`)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer ${
                  o === 'WICKET'
                    ? 'bg-red-500/20 border-red-500/40 text-red-300 hover:bg-red-500/35'
                    : o === 'SIX'
                      ? 'bg-violet-500/20 border-violet-500/40 text-violet-300 hover:bg-violet-500/35'
                      : o === 'FOUR'
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/35'
                        : 'bg-white/[0.05] border-white/10 text-slate-200 hover:bg-white/10'
                }`}
              >
                {o}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
