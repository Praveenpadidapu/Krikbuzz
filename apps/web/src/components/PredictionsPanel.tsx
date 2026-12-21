"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import {
  AuthUser,
  BallItem,
  LeaderboardEntry,
  PredictionBucket,
  PredictionItem,
} from "@/lib/types";

interface PredictionsPanelProps {
  matchId: string;
  status: "live" | "completed" | "upcoming";
  latestBall: BallItem | undefined;
  liveLeaderboard: LeaderboardEntry[] | null;
  user: AuthUser | null;
  onRequireAuth: () => void;
}

const BUCKETS: PredictionBucket[] = ["0-5", "6-10", "11+"];

export function PredictionsPanel({
  matchId,
  status,
  latestBall,
  liveLeaderboard,
  user,
  onRequireAuth,
}: PredictionsPanelProps) {
  const currentInnings = latestBall?.innings ?? 1;
  const currentOver = latestBall?.overNumber ?? 0;
  const nextOver = Math.max(1, currentOver + 1);

  const [bucket, setBucket] = useState<PredictionBucket>("6-10");
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    api
      .getLeaderboard(matchId)
      .then((res) => setLeaderboard(res.leaderboard))
      .catch(() => {});
  }, [matchId]);

  useEffect(() => {
    if (liveLeaderboard) {
      setLeaderboard(liveLeaderboard);
    }
  }, [liveLeaderboard]);

  useEffect(() => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    api
      .getMyPredictions(matchId)
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => {});
  }, [matchId, user, liveLeaderboard]);

  const alreadyPredicted = myPredictions.some(
    (p) => p.innings === currentInnings && p.overNumber === nextOver,
  );
  const predictionsOpen = status === "live";

  const handlePredict = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.submitPrediction(
        matchId,
        { innings: currentInnings, over: nextOver, bucket },
      );
      setMyPredictions((prev) => [...prev, res.prediction]);
      setFeedback({
        type: "ok",
        text: `Locked in "${bucket}" for Over ${nextOver} (Innings ${currentInnings})!`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "Could not save prediction",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="Predictions and leaderboard" className="space-y-4">
      <div className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">
            Predict Over {nextOver} runs
          </h2>
          <span className="rounded-full bg-pitch-800 px-2 py-0.5 text-[11px] text-slate-300">
            Innings {currentInnings}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Exact bucket = <strong className="text-turf-400">10 pts</strong> · Adjacent ={" "}
          <strong className="text-amber-300">3 pts</strong>
        </p>

        {!predictionsOpen ? (
          <p className="mt-3 rounded-xl bg-pitch-950 px-3 py-2 text-xs text-slate-300">
            {status === "completed" ? "Predictions are closed for this match." : "Predictions open when the match goes live."}
          </p>
        ) : (
          <>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {BUCKETS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBucket(b)}
              aria-pressed={bucket === b}
              className={`rounded-xl border py-2.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-turf-400 ${
                bucket === b
                  ? "border-amber-500 bg-amber-500/20 text-amber-300"
                  : "border-pitch-700 bg-pitch-950 text-slate-200 hover:border-pitch-600"
              }`}
            >
              {b}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={submitting || alreadyPredicted}
          onClick={handlePredict}
          className="mt-3 w-full rounded-xl bg-turf-500 py-2.5 text-sm font-semibold text-white transition hover:bg-turf-600 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-turf-400"
        >
          {alreadyPredicted
            ? `Predicted for Over ${nextOver}`
            : !user
              ? "Log in to Predict"
              : submitting
                ? "Submitting…"
                : `Lock "${bucket}" for Over ${nextOver}`}
        </button>

        {feedback && (
          <p
            role="status"
            className={`mt-2.5 rounded-xl px-3 py-2 text-xs ${
              feedback.type === "ok"
                ? "bg-amber-950/60 text-amber-200"
                : "border border-pitch-700 bg-pitch-800 text-slate-200"
            }`}
          >
            {feedback.text}
          </p>
        )}
          </>
        )}
      </div>

      <div className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
        <h3 className="text-sm font-semibold text-white">Live Leaderboard</h3>
        {leaderboard.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">
            No scored predictions yet. Be the first to predict the next over!
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {leaderboard.map((entry, idx) => (
              <li
                key={entry.userId}
                className="flex items-center justify-between rounded-xl bg-pitch-950 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-pitch-800 text-[11px] font-bold text-turf-400">
                    {idx + 1}
                  </span>
                  <div>
                    <p className="font-medium text-white">{entry.name}</p>
                    <p className="text-[10px] text-slate-400">
                      {entry.predictionsCount} scored
                    </p>
                  </div>
                </div>
                <span className="tabular-nums text-sm font-bold text-turf-400">
                  {entry.points} pts
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
