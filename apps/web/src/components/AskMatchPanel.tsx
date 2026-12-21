"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { api, ApiError } from "@/lib/api";

interface AskMatchPanelProps {
  matchId: string;
}

interface QaTurn {
  id: string;
  question: string;
  answer: string;
}

interface SpeechRecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionErrorEvent {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const SUGGESTIONS = [
  "Who is the top scorer?",
  "Who is the best bowler?",
  "What is the current run rate?",
  "Show fall of wickets",
];

function isQaTurn(value: unknown): value is QaTurn {
  if (!value || typeof value !== "object") return false;
  const turn = value as Record<string, unknown>;
  return (
    typeof turn.id === "string" &&
    typeof turn.question === "string" &&
    typeof turn.answer === "string"
  );
}

export function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<QaTurn[]>([]);
  const skipPersistRef = useRef(true);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => () => {
    recognitionRef.current?.abort();
  }, []);

  useEffect(() => {
    skipPersistRef.current = true;
    setTurns([]);
    try {
      const saved = window.localStorage.getItem(`krikbuzz-ask-${matchId}`);
      const parsed: unknown = saved ? JSON.parse(saved) : [];
      setTurns(
        Array.isArray(parsed) ? parsed.filter(isQaTurn).slice(-50) : [],
      );
    } catch {
      setError("Saved match questions could not be loaded.");
    }
  }, [matchId]);

  useEffect(() => {
    if (skipPersistRef.current) {
      skipPersistRef.current = false;
      return;
    }
    try {
      window.localStorage.setItem(
        `krikbuzz-ask-${matchId}`,
        JSON.stringify(turns),
      );
    } catch {
      setError("This browser could not save your match questions.");
    }
  }, [matchId, turns]);

  const handleVoiceAsk = () => {
    const win = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };

    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setError("Voice input is unavailable in this browser. Try the latest Chrome or Edge, or type your question.");
      return;
    }
    if (!window.isSecureContext) {
      setError("Voice input needs a secure connection. Open Krikbuzz on localhost or HTTPS.");
      return;
    }

    setError(null);
    try {
      const recognition = new SpeechCtor();
      recognitionRef.current = recognition;
      recognition.lang = "en-IN";
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript?.trim();
        if (transcript) setQuestion(transcript);
      };
      recognition.onerror = (event) => {
        if (event.error === "aborted") {
          setListening(false);
          recognitionRef.current = null;
          return;
        }
        const messages: Record<string, string> = {
          "not-allowed": "Microphone access was denied. Allow microphone access in your browser settings, then try again.",
          "service-not-allowed": "The browser blocked its speech-recognition service. Check browser permissions or type your question.",
          "audio-capture": "No microphone was found. Connect a microphone and try again.",
          network: "Speech recognition could not connect. Check your internet connection and try again.",
          "no-speech": "No speech was detected. Check your microphone and try again.",
        };
        setError(messages[event.error ?? ""] ?? "Could not capture voice input. Check microphone permissions and try again.");
        setListening(false);
        recognitionRef.current = null;
      };
      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };
      recognition.start();
      setListening(true);
    } catch (startError) {
      recognitionRef.current = null;
      setListening(false);
      setError(startError instanceof Error && startError.name === "NotAllowedError"
        ? "Microphone access was denied. Allow microphone access in your browser settings, then try again."
        : "Voice input could not start. Check microphone permissions and try again.");
    }
  };

  const stopVoiceAsk = () => {
    try {
      recognitionRef.current?.stop();
    } catch (stopError) {
      setError(stopError instanceof Error ? `Could not stop voice input: ${stopError.message}` : "Could not stop voice input.");
      setListening(false);
      recognitionRef.current = null;
    }
  };

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (loading || trimmed.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setTurns((prev) =>
        [
          ...prev,
          {
            id: `${Date.now()}-${Math.random()}`,
            question: trimmed,
            answer: res.answer,
          },
        ].slice(-50),
      );
      setQuestion("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not get an answer");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="Ask the match AI assistant"
      className="space-y-4 rounded-2xl border border-pitch-800 bg-pitch-900 p-4 sm:p-5"
    >
      <div>
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-full bg-turf-500/15 text-sm text-turf-400">✦</span>
          <div>
            <h2 className="text-sm font-semibold text-white">Ask the match</h2>
            <p className="text-[11px] text-slate-400">
              Answers use recorded match data, not guesses.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            disabled={loading}
            onClick={() => void submitQuestion(suggestion)}
            className="min-h-10 rounded-full border border-pitch-700 bg-pitch-950 px-3 text-xs text-slate-300 transition hover:border-turf-400 hover:text-white disabled:opacity-50"
          >
            {suggestion}
          </button>
        ))}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submitQuestion(question);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          aria-label="Ask a question about the match"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask about score, batters, bowlers…"
          maxLength={300}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-pitch-700 bg-pitch-950 px-3 text-sm text-white placeholder-slate-500 focus:border-turf-400 focus:outline-none"
        />
        <button
          type="button"
          onClick={listening ? stopVoiceAsk : handleVoiceAsk}
          disabled={loading}
          aria-label={listening ? "Stop voice input" : "Fill question by voice"}
          title={listening ? "Stop listening" : "Fill question by voice"}
          className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-turf-400 ${
            listening
              ? "border-pitch-700 bg-pitch-800 text-slate-200"
              : "border-pitch-700 bg-pitch-950 text-slate-200 hover:border-turf-400"
          }`}
        >
          {listening ? "Stop" : "Mic"}
        </button>
        <button
          type="submit"
          disabled={loading || question.trim().length < 2}
          className="min-h-11 rounded-xl bg-turf-500 px-4 text-xs font-semibold text-white hover:bg-turf-600 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-turf-400"
        >
          {loading ? "…" : "Ask"}
        </button>
      </form>

      {question && !loading && (
        <p className="text-xs text-slate-400">
          Review your question above, then tap Ask.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-pitch-700 bg-pitch-800 px-3 py-2 text-xs text-slate-200"
        >
          {error}
        </p>
      )}

      {turns.length > 0 && (
        <div className="flex items-center justify-between border-t border-pitch-800 pt-3">
          <h3 className="text-xs font-semibold text-slate-300">Recent questions</h3>
          <button
            type="button"
            onClick={() => setTurns([])}
            className="min-h-10 px-2 text-xs text-slate-400 underline underline-offset-2 hover:text-white"
          >
            Clear history
          </button>
        </div>
      )}

      {turns.length > 0 && (
        <ol aria-live="polite" className="max-h-96 space-y-3 overflow-y-auto pr-1">
          {turns.map((turn) => (
            <li
              key={turn.id}
              className="rounded-xl border border-pitch-800 bg-pitch-950 p-3 text-sm"
            >
              <p className="font-semibold text-slate-200">{turn.question}</p>
              <div className="ai-answer mt-2 overflow-x-auto text-sm leading-relaxed text-slate-200">
                <ReactMarkdown>{turn.answer}</ReactMarkdown>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
