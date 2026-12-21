import { Bell, BellOff, LogOut, Shield, User as UserIcon, Wifi, WifiOff, RefreshCw, Sliders } from 'lucide-react';
import type { MatchListItem, User } from '../types';
import type { SocketStatus } from '../hooks/useMatchSocket';

interface HeaderProps {
  matches: MatchListItem[];
  activeMatchId: string;
  onSelectMatch: (id: string) => void;
  wsStatus: SocketStatus;
  latencyMs: number | null;
  offlineSavedAt: string | null;
  user: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenAdmin: () => void;
  pushSupported: boolean;
  pushSubscribed: boolean;
  pushBusy: boolean;
  onTogglePush: () => void;
}

export function Header({
  matches,
  activeMatchId,
  onSelectMatch,
  wsStatus,
  latencyMs,
  offlineSavedAt,
  user,
  onOpenAuth,
  onLogout,
  onOpenAdmin,
  pushSupported,
  pushSubscribed,
  pushBusy,
  onTogglePush,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#060b14]/85 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/20 shrink-0">
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
              <circle cx="12" cy="12" r="8" fill="#060b14" />
              <circle cx="12" cy="12" r="5.5" fill="#ef4444" />
              <path d="M8.5 8.5L15.5 15.5" stroke="#fef3c7" strokeWidth="1.5" strokeDasharray="2 2" strokeLinecap="round" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-display font-bold text-base tracking-tight text-white">Krikbuzz</span>
              <span className="text-[10px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                Live
              </span>
            </div>
          </div>

          {/* Match Switcher */}
          {matches.length > 0 && (
            <div className="hidden md:flex items-center gap-1 ml-3 pl-3 border-l border-white/10">
              {matches.map((m) => (
                <button
                  key={m.id}
                  onClick={() => onSelectMatch(m.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    m.id === activeMatchId
                      ? 'bg-white/10 text-white border border-white/15'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  {m.shortTitle}
                  <span className="ml-1.5 text-[10px] font-mono tabular-nums text-emerald-400">
                    {m.scorecard.runs}/{m.scorecard.wickets}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Status + Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Live WS pill */}
          <div
            className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] font-medium border tabular-nums ${
              wsStatus === 'live'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : wsStatus === 'offline'
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-sky-500/30 bg-sky-500/10 text-sky-300'
            }`}
            title={
              wsStatus === 'live'
                ? `Connected via WebSocket${latencyMs !== null ? ` (${latencyMs}ms)` : ''}`
                : wsStatus === 'offline'
                  ? 'Offline — showing cached scorecard'
                  : 'Reconnecting and replaying missed balls...'
            }
          >
            {wsStatus === 'live' ? (
              <>
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                </span>
                <Wifi className="w-3 h-3 hidden sm:inline" />
                <span>{latencyMs !== null ? `${latencyMs}ms` : 'Live'}</span>
              </>
            ) : wsStatus === 'offline' ? (
              <>
                <WifiOff className="w-3 h-3" />
                <span>Offline</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span className="hidden sm:inline">Syncing</span>
              </>
            )}
          </div>

          {/* Push notifications toggle (Bonus) */}
          {pushSupported && (
            <button
              onClick={onTogglePush}
              disabled={pushBusy}
              aria-label={pushSubscribed ? 'Disable wicket push notifications' : 'Enable wicket push notifications'}
              title={pushSubscribed ? 'Wicket alerts ON' : 'Enable wicket push alerts'}
              className={`p-1.5 rounded-lg border transition cursor-pointer ${
                pushSubscribed
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {pushSubscribed ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            </button>
          )}

          {/* Admin simulator button */}
          {user?.role === 'admin' && (
            <button
              onClick={onOpenAdmin}
              aria-label="Open admin simulator controls"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 text-xs font-semibold transition cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Admin</span>
            </button>
          )}

          {/* Auth control */}
          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs">
                {user.role === 'admin' ? (
                  <Shield className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <UserIcon className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span className="font-medium text-slate-200 max-w-[90px] truncate">{user.name}</span>
              </div>
              <button
                onClick={onLogout}
                aria-label="Sign out"
                title="Sign out"
                className="p-1.5 rounded-lg border border-white/10 bg-white/5 text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition shadow-sm shadow-emerald-500/20 cursor-pointer"
            >
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Mobile match selector strip */}
      {matches.length > 1 && (
        <div className="md:hidden flex items-center gap-1.5 px-3 pb-2 overflow-x-auto">
          {matches.map((m) => (
            <button
              key={m.id}
              onClick={() => onSelectMatch(m.id)}
              className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                m.id === activeMatchId
                  ? 'bg-white/12 text-white border border-white/15'
                  : 'text-slate-400 bg-white/5 border border-transparent'
              }`}
            >
              {m.shortTitle}{' '}
              <span className="font-mono tabular-nums text-emerald-400">
                {m.scorecard.runs}/{m.scorecard.wickets}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Offline PWA Banner */}
      {offlineSavedAt && wsStatus === 'offline' && (
        <div className="bg-amber-500/15 border-t border-amber-500/30 px-4 py-1.5 text-center text-[11px] text-amber-200 flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5" />
          <span>
            Offline mode — displaying cached scorecard from {new Date(offlineSavedAt).toLocaleTimeString()}. Reconnects automatically.
          </span>
        </div>
      )}
    </header>
  );
}
