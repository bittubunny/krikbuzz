import { AlertCircle, Bell, Flame, Sparkles, Trophy, X } from 'lucide-react';
import type { ToastItem } from '../types';

const STYLES: Record<ToastItem['kind'], { border: string; icon: typeof Bell; tint: string }> = {
  wicket: { border: 'border-red-500/50 bg-red-950/90', icon: Flame, tint: 'text-red-400' },
  six: { border: 'border-violet-400/50 bg-violet-950/90', icon: Sparkles, tint: 'text-violet-300' },
  boundary: { border: 'border-emerald-400/40 bg-emerald-950/90', icon: Trophy, tint: 'text-emerald-300' },
  summary: { border: 'border-sky-400/40 bg-sky-950/90', icon: Sparkles, tint: 'text-sky-300' },
  info: { border: 'border-slate-500/40 bg-slate-900/95', icon: Bell, tint: 'text-emerald-400' },
  error: { border: 'border-amber-500/40 bg-amber-950/90', icon: AlertCircle, tint: 'text-amber-300' },
};

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      className="fixed bottom-20 lg:bottom-5 right-4 z-50 flex flex-col gap-2.5 w-[min(92vw,340px)] pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const s = STYLES[t.kind];
        const Icon = s.icon;
        return (
          <div
            key={t.id}
            className={`pointer-events-auto animate-ball-pop flex items-start gap-3 rounded-xl border ${s.border} backdrop-blur-md px-3.5 py-3 shadow-2xl`}
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${s.tint}`} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold tracking-wide uppercase text-white">{t.title}</p>
              <p className="text-xs text-slate-200/90 mt-0.5 leading-snug">{t.body}</p>
            </div>
            <button
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-white transition p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
