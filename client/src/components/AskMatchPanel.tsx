import React, { useState } from 'react';
import { Mic, MicOff, Send, ShieldCheck, ShieldX, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { api } from '../api';
import { useVoice } from '../hooks/useVoice';
import type { AskResponse } from '../types';

interface QAItem {
  id: string;
  question: string;
  response: AskResponse;
}

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'Who took the most wickets?',
  'What is the current score and run rate?',
  'How many fours and sixes so far?',
  'Summary of the last over?',
  'What is the weather in Mumbai?',
];

export function AskMatchPanel({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QAItem[]>([]);

  const submitQuestion = async (raw: string) => {
    const clean = raw.trim();
    if (clean.length < 2 || asking) return;
    setError(null);
    setAsking(true);
    setQuestion('');
    try {
      const response = await api.askMatch(matchId, clean);
      setHistory((prev) => [
        { id: `${Date.now()}-${Math.random()}`, question: clean, response },
        ...prev,
      ]);
      voice.speak(response.answer);
    } catch (err) {
      setError((err as Error).message || 'Unable to ask the match right now.');
    } finally {
      setAsking(false);
    }
  };

  const voice = useVoice((spokenText) => {
    void submitQuestion(spokenText);
  });

  const handleForm = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <div className="flex flex-col h-[500px] lg:h-[calc(100vh-210px)] rounded-2xl border border-violet-500/25 bg-[#0c1424] overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0 bg-gradient-to-r from-violet-950/35 to-transparent">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-violet-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm text-white truncate">Ask the Match</h3>
            <p className="text-[10px] text-slate-400 truncate">Grounded Q&amp;A · zero invented numbers</p>
          </div>
        </div>
        <button
          onClick={() => voice.setTtsEnabled((v) => !v)}
          aria-label={voice.ttsEnabled ? 'Disable voice readout' : 'Enable voice readout'}
          title={voice.ttsEnabled ? 'Voice readout ON' : 'Read answers aloud'}
          className={`p-1.5 rounded-lg border transition cursor-pointer ${
            voice.ttsEnabled
              ? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
              : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
          }`}
        >
          {voice.ttsEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Quick chips */}
      <div className="px-3 py-2.5 border-b border-white/[0.06] flex gap-1.5 overflow-x-auto shrink-0">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            onClick={() => void submitQuestion(q)}
            disabled={asking}
            className="shrink-0 text-[11px] font-medium px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-violet-500/20 border border-white/10 hover:border-violet-400/40 text-slate-300 hover:text-white transition cursor-pointer"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Transcript */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        {voice.listening && (
          <div className="rounded-xl border border-violet-400/50 bg-violet-500/15 px-3 py-2.5 text-xs text-violet-100 flex items-center gap-2.5 animate-pulse">
            <Mic className="w-4 h-4 text-violet-300 shrink-0" />
            <span>{voice.transcript || 'Listening... speak your question!'}</span>
          </div>
        )}

        {asking && (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3 text-xs text-slate-400 animate-pulse">
            Verifying answer against stored match data...
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200" role="alert">
            {error}
          </div>
        )}

        {history.length === 0 && !asking ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-5">
            <div className="w-11 h-11 rounded-2xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center mb-3">
              <Sparkles className="w-5 h-5 text-violet-300" />
            </div>
            <p className="text-xs font-semibold text-slate-200">Ask anything about this live match</p>
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
              Every answer is computed strictly from stored ball records and verified numerically. Questions outside the data are safely refused.
            </p>
            {voice.supported && (
              <button
                onClick={voice.start}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/40 px-3.5 py-1.5 text-xs font-semibold text-violet-200 transition cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" />
                Try Voice Ask
              </button>
            )}
          </div>
        ) : (
          history.map((item) => (
            <div key={item.id} className="animate-ball-pop space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-300 bg-white/[0.04] rounded-xl px-3 py-2 border border-white/[0.06]">
                {item.question}
              </p>
              <div
                className={`rounded-xl px-3 py-2.5 border text-xs leading-relaxed ${
                  item.response.refused
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-100'
                    : 'bg-violet-500/10 border-violet-400/30 text-slate-100'
                }`}
              >
                <p>{item.response.answer}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                  {item.response.refused ? (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <ShieldX className="w-3 h-3" />
                      Refused · Out of stored data
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <ShieldCheck className="w-3 h-3" />
                      Grounded · Verified
                    </span>
                  )}
                  <span className="text-slate-500">· {item.response.provider}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Voice error */}
      {voice.error && (
        <p className="px-3.5 pb-1 text-[10px] text-amber-300">{voice.error}</p>
      )}

      {/* Input + Voice Mic */}
      <form onSubmit={handleForm} className="p-3 border-t border-white/10 flex items-center gap-2 shrink-0 bg-[#09101d]">
        {voice.supported && (
          <button
            type="button"
            onClick={voice.listening ? voice.stop : voice.start}
            aria-label={voice.listening ? 'Stop voice listening' : 'Ask with voice'}
            title={voice.listening ? 'Stop listening' : 'Voice Ask the Match'}
            className={`shrink-0 w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
              voice.listening
                ? 'bg-red-500 border-red-400 text-white animate-pulse'
                : 'bg-violet-500/15 border-violet-400/40 text-violet-300 hover:bg-violet-500/25'
            }`}
          >
            {voice.listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        )}
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask: who is the top scorer?"
          aria-label="Ask the match question"
          className="flex-1 min-w-0 rounded-xl bg-white/[0.05] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none"
        />
        <button
          type="submit"
          disabled={asking || !question.trim()}
          aria-label="Submit question"
          className="shrink-0 w-9 h-9 rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
