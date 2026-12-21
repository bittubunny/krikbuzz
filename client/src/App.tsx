import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, ClipboardList, MessageSquare, Radio, Sparkles } from 'lucide-react';
import { api, loadOfflineSnapshot, saveOfflineSnapshot } from './api';
import { AdminDrawer } from './components/AdminDrawer';
import { AskMatchPanel } from './components/AskMatchPanel';
import { AuthModal } from './components/AuthModal';
import { BallFeed } from './components/BallFeed';
import { FanChatPanel } from './components/FanChatPanel';
import { Header } from './components/Header';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ScoreboardHero } from './components/ScoreboardHero';
import { ScorecardPanel } from './components/ScorecardPanel';
import { ToastStack } from './components/ToastStack';
import { useAuth } from './hooks/useAuth';
import { useMatchSocket } from './hooks/useMatchSocket';
import { usePush } from './hooks/usePush';
import type {
  BallRecord,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchDetail,
  MatchListItem,
  PredictionRecord,
  ScorecardSnapshot,
  ToastItem,
} from './types';

type MainTab = 'live' | 'scorecard' | 'predict';
type SideTab = 'chat' | 'ask';
type MobileTab = MainTab | SideTab;

export default function App() {
  const { user, token, login, signup, logout } = useAuth();
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [match, setMatch] = useState<MatchDetail | null>(null);
  const [scorecard, setScorecard] = useState<ScorecardSnapshot | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [summaries, setSummaries] = useState<InningsSummary[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [initialSinceSeq, setInitialSinceSeq] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);

  const [mainTab, setMainTab] = useState<MainTab>('live');
  const [sideTab, setSideTab] = useState<SideTab>('ask');
  const [mobileTab, setMobileTab] = useState<MobileTab>('live');

  const [authOpen, setAuthOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [flashKind, setFlashKind] = useState<'wicket' | 'boundary' | 'six' | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const push = usePush(activeMatchId, token);

  const addToast = useCallback((kind: ToastItem['kind'], title: string, body: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ id, kind, title, body }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load match list
  useEffect(() => {
    api
      .listMatches()
      .then((res) => setMatches(res.matches))
      .catch(() => {});
  }, [scorecard?.lastSeq]);

  // Load selected match + offline snapshot fallback
  const loadMatchData = useCallback(async (id: string) => {
    setLoading(true);
    setLoadError(null);
    setInitialSinceSeq(null);

    try {
      const [detail, recentBallsRes, chatRes, lbRes] = await Promise.all([
        api.getMatch(id),
        api.getBallsSince(id, 0),
        api.getChat(id).catch(() => ({ messages: [] })),
        api.leaderboard(id).catch(() => ({ leaderboard: [] })),
      ]);

      setMatch(detail.match);
      setScorecard(detail.scorecard);
      setSummaries(detail.summaries);
      setChatMessages(chatRes.messages);
      setLeaderboard(lbRes.leaderboard);
      setOfflineSavedAt(null);

      // Show current cycle balls newest-first in feed
      const cycleBalls = recentBallsRes.balls
        .filter((b) => b.cycle === detail.match.currentCycle)
        .reverse();
      setBalls(cycleBalls);

      setInitialSinceSeq(detail.maxSeq);
    } catch {
      const cached = loadOfflineSnapshot(id);
      if (cached) {
        setMatch(cached.match);
        setScorecard(cached.scorecard);
        setSummaries(cached.summaries);
        setBalls(cached.scorecard.recentBalls);
        setOfflineSavedAt(cached.savedAt);
        setLoadError(null);
      } else {
        setLoadError('Unable to reach Krikbuzz Live server and no offline scorecard is cached yet.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMatchData(activeMatchId);
  }, [activeMatchId, loadMatchData]);

  // Fetch user's own predictions when logged in
  useEffect(() => {
    if (!token || !user) {
      setMyPredictions([]);
      return;
    }
    api
      .myPredictions(activeMatchId, token)
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => {});
  }, [activeMatchId, token, user, scorecard?.currentOver]);

  // WebSocket callbacks
  const socketCallbacks = useMemo(
    () => ({
      onBall: (ball: BallRecord, nextScorecard?: ScorecardSnapshot, replayed?: boolean) => {
        setBalls((prev) => {
          if (prev.some((b) => b.seq === ball.seq)) return prev;
          return [ball, ...prev].slice(0, 120);
        });
        if (nextScorecard) {
          setScorecard(nextScorecard);
          setMatch((prev) => {
            if (prev) {
              saveOfflineSnapshot(prev.id, {
                match: prev,
                scorecard: nextScorecard,
                summaries,
              });
            }
            return prev;
          });
        }
        if (!replayed) {
          if (ball.isWicket) {
            setFlashKind('wicket');
            setTimeout(() => setFlashKind(null), 1200);
          } else if (ball.isSix) {
            setFlashKind('six');
            setTimeout(() => setFlashKind(null), 1100);
          } else if (ball.isBoundary) {
            setFlashKind('boundary');
            setTimeout(() => setFlashKind(null), 900);
          }
        }
      },
      onCommentary: (seq: number, commentary: string, provider: string) => {
        setBalls((prev) =>
          prev.map((b) => (b.seq === seq ? { ...b, commentary, commentaryProvider: provider } : b)),
        );
      },
      onChat: (msg: ChatMessage) => {
        setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-99), msg]));
      },
      onLeaderboard: (entries: LeaderboardEntry[]) => {
        setLeaderboard(entries);
        if (token) {
          api
            .myPredictions(activeMatchId, token)
            .then((r) => setMyPredictions(r.predictions))
            .catch(() => {});
        }
      },
      onInningsSummary: (summary: InningsSummary) => {
        setSummaries((prev) => {
          const filtered = prev.filter((s) => !(s.cycle === summary.cycle && s.innings === summary.innings));
          return [summary, ...filtered];
        });
        addToast('summary', `Innings ${summary.innings} Summary`, summary.headline);
      },
      onMatchReset: (cycle: number, freshScorecard: ScorecardSnapshot) => {
        setMatch((prev) => (prev ? { ...prev, currentCycle: cycle, status: 'live' } : prev));
        setScorecard(freshScorecard);
        setBalls([]);
        setSummaries([]);
        setMyPredictions([]);
        setLeaderboard([]);
        addToast('info', 'New match started!', 'Live demo match cycled into a fresh game.');
      },
      onWicket: (payload: {
        batterName: string;
        bowlerName: string;
        wicketType: string | null;
        score: string;
        overs: string;
      }) => {
        addToast(
          'wicket',
          `WICKET! ${payload.score} (${payload.overs})`,
          `${payload.batterName} out b ${payload.bowlerName}`,
        );
      },
    }),
    [activeMatchId, addToast, summaries, token],
  );

  const { status: wsStatus, latencyMs, instanceId, pubsubMode, replayedCount } = useMatchSocket(
    activeMatchId,
    initialSinceSeq,
    socketCallbacks,
  );

  const handleTogglePush = async () => {
    const res = await push.toggle();
    addToast(res.ok ? 'info' : 'error', 'Wicket Push Alerts', res.message);
  };

  return (
    <div className="min-h-screen stadium-bg text-slate-100 pb-20 lg:pb-8">
      <Header
        matches={matches}
        activeMatchId={activeMatchId}
        onSelectMatch={(id) => {
          setActiveMatchId(id);
          setMainTab('live');
          setMobileTab('live');
        }}
        wsStatus={wsStatus}
        latencyMs={latencyMs}
        offlineSavedAt={offlineSavedAt}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={logout}
        onOpenAdmin={() => setAdminOpen(true)}
        pushSupported={push.supported}
        pushSubscribed={push.subscribed}
        pushBusy={push.busy}
        onTogglePush={() => void handleTogglePush()}
      />

      <main className="max-w-7xl mx-auto px-3 sm:px-5 pt-4">
        {loading ? (
          <div className="space-y-4">
            <div className="h-52 rounded-2xl bg-white/[0.04] border border-white/10 animate-pulse" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8 h-96 rounded-2xl bg-white/[0.04] border border-white/10 animate-pulse" />
              <div className="hidden lg:block lg:col-span-4 h-96 rounded-2xl bg-white/[0.04] border border-white/10 animate-pulse" />
            </div>
          </div>
        ) : loadError || !match || !scorecard ? (
          <div className="rounded-2xl border border-red-500/30 bg-[#0c1424] p-8 text-center space-y-3 mt-6 max-w-lg mx-auto">
            <p className="font-display font-bold text-lg text-white">Match feed unavailable</p>
            <p className="text-sm text-slate-400">{loadError || 'Match not found.'}</p>
            <button
              onClick={() => void loadMatchData(activeMatchId)}
              className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs px-4 py-2.5 cursor-pointer"
            >
              Retry connection
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* LEFT COLUMN: Hero Scoreboard + Desktop Primary Tabs */}
            <div className="lg:col-span-8 space-y-4">
              <ScoreboardHero
                match={match}
                scorecard={scorecard}
                lastBall={balls[0] ?? null}
                flashKind={flashKind}
                replayedCount={replayedCount}
              />

              {/* Desktop tabs */}
              <div
                className="hidden lg:flex items-center justify-between gap-2"
                role="tablist"
                aria-label="Match views"
              >
                <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded-xl border border-white/10">
                  {(
                    [
                      { id: 'live', label: 'Live Feed', icon: Radio },
                      { id: 'scorecard', label: 'Scorecard', icon: ClipboardList },
                      { id: 'predict', label: 'Predictions', icon: Award },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      role="tab"
                      aria-selected={mainTab === id}
                      onClick={() => setMainTab(id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        mainTab === id
                          ? 'bg-emerald-500 text-slate-950 shadow'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                <div className="text-[10px] font-mono text-slate-500">
                  {instanceId && <span>node {instanceId}</span>}
                  {pubsubMode && <span> · {pubsubMode} pub/sub</span>}
                </div>
              </div>

              {/* Desktop main tab content */}
              <div className="hidden lg:block" role="tabpanel">
                {mainTab === 'live' && <BallFeed balls={balls} summaries={summaries} />}
                {mainTab === 'scorecard' && <ScorecardPanel scorecard={scorecard} />}
                {mainTab === 'predict' && (
                  <PredictionsPanel
                    matchId={activeMatchId}
                    scorecard={scorecard}
                    user={user}
                    token={token}
                    myPredictions={myPredictions}
                    leaderboard={leaderboard}
                    onPredictionCreated={(pred) => setMyPredictions((prev) => [pred, ...prev])}
                    onOpenAuth={() => setAuthOpen(true)}
                    onToast={addToast}
                  />
                )}
              </div>

              {/* Mobile active tab content */}
              <div className="lg:hidden">
                {mobileTab === 'live' && <BallFeed balls={balls} summaries={summaries} />}
                {mobileTab === 'scorecard' && <ScorecardPanel scorecard={scorecard} />}
                {mobileTab === 'predict' && (
                  <PredictionsPanel
                    matchId={activeMatchId}
                    scorecard={scorecard}
                    user={user}
                    token={token}
                    myPredictions={myPredictions}
                    leaderboard={leaderboard}
                    onPredictionCreated={(pred) => setMyPredictions((prev) => [pred, ...prev])}
                    onOpenAuth={() => setAuthOpen(true)}
                    onToast={addToast}
                  />
                )}
                {mobileTab === 'chat' && (
                  <FanChatPanel
                    matchId={activeMatchId}
                    messages={chatMessages}
                    user={user}
                    token={token}
                    onOpenAuth={() => setAuthOpen(true)}
                    onMessageSent={(msg) =>
                      setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
                    }
                  />
                )}
                {mobileTab === 'ask' && <AskMatchPanel matchId={activeMatchId} />}
              </div>
            </div>

            {/* RIGHT COLUMN (Desktop sticky): Ask AI + Fan Chat */}
            <aside className="hidden lg:block lg:col-span-4 sticky top-[72px] space-y-3">
              <div className="grid grid-cols-2 gap-1 bg-white/[0.04] p-1 rounded-xl border border-white/10" role="tablist">
                <button
                  role="tab"
                  aria-selected={sideTab === 'ask'}
                  onClick={() => setSideTab('ask')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    sideTab === 'ask'
                      ? 'bg-violet-500 text-white shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Ask AI
                </button>
                <button
                  role="tab"
                  aria-selected={sideTab === 'chat'}
                  onClick={() => setSideTab('chat')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    sideTab === 'chat'
                      ? 'bg-emerald-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Fan Chat
                </button>
              </div>

              {sideTab === 'ask' ? (
                <AskMatchPanel matchId={activeMatchId} />
              ) : (
                <FanChatPanel
                  matchId={activeMatchId}
                  messages={chatMessages}
                  user={user}
                  token={token}
                  onOpenAuth={() => setAuthOpen(true)}
                  onMessageSent={(msg) =>
                    setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
                  }
                />
              )}
            </aside>
          </div>
        )}
      </main>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/10 bg-[#060b14]/95 backdrop-blur-xl px-1 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-15">
          {(
            [
              { id: 'live', label: 'Live', icon: Radio },
              { id: 'scorecard', label: 'Card', icon: ClipboardList },
              { id: 'predict', label: 'Predict', icon: Award },
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'ask', label: 'Ask AI', icon: Sparkles },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = mobileTab === id;
            return (
              <button
                key={id}
                onClick={() => setMobileTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition cursor-pointer ${
                  active
                    ? id === 'ask'
                      ? 'text-violet-300'
                      : 'text-emerald-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onLogin={login}
        onSignup={signup}
      />

      {user?.role === 'admin' && token && (
        <AdminDrawer
          open={adminOpen}
          onClose={() => setAdminOpen(false)}
          matchId={activeMatchId}
          token={token}
          onToast={addToast}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
