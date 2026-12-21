import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: any) => void) | null;
  onerror: ((ev: any) => void) | null;
  onend: (() => void) | null;
}

export function useVoice(onFinalTranscript: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;

  useEffect(() => {
    const w = window as any;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    setSupported(Boolean(SpeechRec));
  }, []);

  const start = useCallback(() => {
    setError(null);
    const w = window as any;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice input requires Chrome, Edge, or Safari.');
      return;
    }

    try {
      const rec = new SpeechRec() as SpeechRecognitionLike;
      rec.lang = 'en-IN';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      let latest = '';

      rec.onresult = (event: any) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalText += chunk;
          else interim += chunk;
        }
        latest = (finalText || interim).trim();
        setTranscript(latest);
        if (finalText.trim()) {
          rec.stop();
          onFinalRef.current(finalText.trim());
        }
      };

      rec.onerror = (ev: any) => {
        setListening(false);
        if (ev?.error && ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setError(`Mic error: ${ev.error}`);
        }
      };

      rec.onend = () => {
        setListening(false);
      };

      recRef.current = rec;
      setTranscript('');
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setError('Could not access microphone.');
    }
  }, []);

  const stop = useCallback(() => {
    recRef.current?.stop();
    setListening(false);
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'en-IN';
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      } catch {
        // ignore TTS failures
      }
    },
    [ttsEnabled],
  );

  return {
    supported,
    listening,
    transcript,
    error,
    ttsEnabled,
    setTtsEnabled,
    start,
    stop,
    speak,
  };
}
