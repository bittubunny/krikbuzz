import { useEffect, useRef, useState } from 'react';
import type { BallRecord, ChatMessage, InningsSummary, LeaderboardEntry, ScorecardSnapshot } from '../types';

export type SocketStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface SocketCallbacks {
  onBall: (ball: BallRecord, scorecard?: ScorecardSnapshot, replayed?: boolean, latencyMs?: number) => void;
  onCommentary: (seq: number, commentary: string, provider: string) => void;
  onChat: (msg: ChatMessage) => void;
  onLeaderboard: (entries: LeaderboardEntry[]) => void;
  onInningsSummary: (summary: InningsSummary) => void;
  onMatchReset: (cycle: number, scorecard: ScorecardSnapshot) => void;
  onWicket: (payload: { seq: number; batterName: string; bowlerName: string; wicketType: string | null; score: string; overs: string }) => void;
}

export function useMatchSocket(
  matchId: string,
  initialSinceSeq: number | null,
  callbacks: SocketCallbacks,
) {
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [instanceId, setInstanceId] = useState<string | null>(null);
  const [pubsubMode, setPubsubMode] = useState<string | null>(null);
  const [replayedCount, setReplayedCount] = useState(0);

  const lastSeqRef = useRef<number>(0);
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  useEffect(() => {
    if (initialSinceSeq === null) return;
    lastSeqRef.current = Math.max(0, initialSinceSeq);

    let disposed = false;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;

      ws = new WebSocket(url);

      ws.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setStatus('live');
      };

      ws.onmessage = (ev) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(ev.data as string);
          switch (msg.type) {
            case 'connected':
              setInstanceId(msg.instanceId || null);
              setPubsubMode(msg.pubsubMode || null);
              break;
            case 'ball': {
              const seq = Number(msg.seq);
              if (!Number.isFinite(seq) || seq <= lastSeqRef.current) break; // strict dedup
              lastSeqRef.current = seq;
              let lat: number | undefined;
              if (typeof msg.emittedAt === 'number' && !msg.replayed) {
                lat = Math.max(0, Date.now() - msg.emittedAt);
                setLatencyMs(lat);
              }
              if (msg.replayed) {
                setReplayedCount((c) => c + 1);
              }
              cbRef.current.onBall(msg.ball, msg.scorecard, Boolean(msg.replayed), lat);
              break;
            }
            case 'commentary':
              cbRef.current.onCommentary(Number(msg.seq), String(msg.commentary), String(msg.provider || 'ai'));
              break;
            case 'chat':
              if (msg.message) cbRef.current.onChat(msg.message);
              break;
            case 'leaderboard':
              if (Array.isArray(msg.leaderboard)) cbRef.current.onLeaderboard(msg.leaderboard);
              break;
            case 'innings_summary':
              if (msg.summary) cbRef.current.onInningsSummary(msg.summary);
              break;
            case 'match_reset':
              if (msg.scorecard) cbRef.current.onMatchReset(Number(msg.cycle), msg.scorecard);
              break;
            case 'wicket':
              cbRef.current.onWicket(msg);
              break;
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        if (!navigator.onLine) {
          setStatus('offline');
        } else {
          setStatus('reconnecting');
        }
        attempt += 1;
        const delay = Math.min(8000, 700 * Math.pow(1.6, Math.min(attempt, 5)));
        retryTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const handleOnline = () => {
      if (retryTimer) clearTimeout(retryTimer);
      attempt = 0;
      if (!ws || ws.readyState === WebSocket.CLOSED) connect();
    };
    const handleOffline = () => setStatus('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (retryTimer) clearTimeout(retryTimer);
      ws?.close();
    };
  }, [matchId, initialSinceSeq]);

  return { status, latencyMs, instanceId, pubsubMode, replayedCount, lastSeqRef };
}
