"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";

interface AskMatchPanelProps {
  matchId: string;
}

interface QaTurn {
  id: number;
  question: string;
  answer: string;
}

const SUGGESTIONS = [
  "Who is the top scorer?",
  "Who is the best bowler?",
  "What is the current run rate?",
  "Show fall of wickets",
];

export function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<QaTurn[]>([]);

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setTurns((prev) => [
        { id: Date.now(), question: trimmed, answer: res.answer },
        ...prev,
      ]);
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
      className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4 space-y-3"
    >
      <div>
        <h2 className="text-sm font-semibold text-white">Ask the match</h2>
        <p className="text-[11px] text-slate-400">
          Strictly grounded in live recorded ball data — never invents stats.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={loading}
            onClick={() => submitQuestion(s)}
            className="rounded-full border border-pitch-700 bg-pitch-950 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-turf-400 hover:text-white disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          aria-label="Ask a question about the match"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, batters, bowlers…"
          maxLength={300}
          className="flex-1 rounded-xl border border-pitch-700 bg-pitch-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-turf-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-turf-500 px-3.5 py-2 text-xs font-semibold text-pitch-950 hover:bg-turf-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-turf-400"
        >
          {loading ? "…" : "Ask"}
        </button>
      </form>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
        >
          {error}
        </p>
      )}

      {turns.length > 0 && (
        <ul className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {turns.map((turn) => (
            <li
              key={turn.id}
              className="rounded-xl border border-pitch-800 bg-pitch-950 p-3 text-xs"
            >
              <p className="font-semibold text-slate-200">Q: {turn.question}</p>
              <p className="mt-1 leading-relaxed text-turf-300">{turn.answer}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
