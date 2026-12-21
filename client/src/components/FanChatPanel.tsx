import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../api';
import type { ChatMessage, User } from '../types';

export function FanChatPanel({
  matchId,
  messages,
  user,
  token,
  onOpenAuth,
  onMessageSent,
}: {
  matchId: string;
  messages: ChatMessage[];
  user: User | null;
  token: string | null;
  onOpenAuth: () => void;
  onMessageSent: (msg: ChatMessage) => void;
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'blocked'; text: string } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      onOpenAuth();
      return;
    }
    const clean = text.trim();
    if (!clean) return;
    setFeedback(null);
    setSending(true);
    try {
      const res = await api.sendChat(matchId, clean, token);
      onMessageSent(res.message);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          const reason = (err.data as { reason?: string })?.reason;
          setFeedback({
            kind: 'blocked',
            text: `Blocked by AI moderation${reason ? `: ${reason}` : ''} (HTTP 422).`,
          });
        } else if (err.status === 429) {
          setFeedback({
            kind: 'error',
            text: 'Slow down! Rate limit is 5 messages per 10 seconds.',
          });
        } else {
          setFeedback({ kind: 'error', text: err.message });
        }
      } else {
        setFeedback({ kind: 'error', text: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-[500px] lg:h-[calc(100vh-210px)] rounded-2xl border border-white/10 bg-[#0c1424] overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-emerald-400" />
          <h3 className="font-display font-bold text-sm text-white">Fan Chat</h3>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
          <ShieldCheck className="w-3 h-3" />
          AI Moderated · 5/10s
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <MessageSquare className="w-7 h-7 text-slate-600 mb-2" />
            <p className="text-xs font-semibold text-slate-300">Stadium is quiet so far</p>
            <p className="text-[11px] text-slate-500 mt-1">
              Cheer your team! Abuse is automatically blocked by AI moderation.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.userId === user?.id;
            return (
              <div
                key={m.id}
                className={`animate-ball-pop flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 mb-0.5 px-1">
                  <span className="text-[10px] font-semibold text-slate-400">{m.userName}</span>
                  {m.userRole === 'admin' && (
                    <span className="text-[9px] font-bold uppercase px-1 rounded bg-amber-500/20 text-amber-300">
                      Admin
                    </span>
                  )}
                  <span className="text-[9px] text-slate-600 tabular-nums">
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed break-words ${
                    mine
                      ? 'bg-emerald-500 text-slate-950 font-medium rounded-tr-sm'
                      : 'bg-white/[0.06] text-slate-100 border border-white/10 rounded-tl-sm'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          role="alert"
          className={`mx-3 mb-2 rounded-xl px-3 py-2 text-[11px] flex items-start gap-2 border ${
            feedback.kind === 'blocked'
              ? 'bg-red-500/15 border-red-500/40 text-red-200'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
          }`}
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-white/10 flex items-center gap-2 shrink-0 bg-[#09101d]">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          placeholder={user ? 'Say something to the stadium...' : 'Sign in to join fan chat...'}
          aria-label="Chat message"
          className="flex-1 min-w-0 rounded-xl bg-white/[0.05] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || (Boolean(user) && !text.trim())}
          aria-label="Send message"
          className="shrink-0 w-9 h-9 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 flex items-center justify-center transition cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
