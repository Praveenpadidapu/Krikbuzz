"use client";

import { BallItem } from "@/lib/types";

interface BallFeedProps {
  balls: BallItem[];
  loading: boolean;
}

function getBallBadge(ball: BallItem): { label: string; className: string } {
  if (ball.isWicket) {
    return {
      label: "W",
      className: "border border-pitch-700 bg-pitch-800 text-amber-400",
    };
  }
  if (ball.extraType === "wide") {
    return {
      label: `${ball.totalRuns}wd`,
      className: "bg-amber-500/20 text-amber-300 border border-amber-500/40",
    };
  }
  if (ball.extraType === "noball") {
    return {
      label: `${ball.totalRuns}nb`,
      className: "bg-amber-500/20 text-amber-300 border border-amber-500/40",
    };
  }
  if (ball.runsBatter === 6) {
    return {
      label: "6",
      className: "bg-amber-500 text-black",
    };
  }
  if (ball.runsBatter === 4) {
    return {
      label: "4",
      className: "bg-amber-500 text-black",
    };
  }
  if (ball.totalRuns === 0) {
    return {
      label: "•",
      className: "bg-pitch-800 text-slate-300",
    };
  }
  return {
    label: String(ball.totalRuns),
    className: "bg-amber-500/20 text-amber-300 border border-amber-500/40",
  };
}

export function BallFeed({ balls, loading }: BallFeedProps) {
  if (loading && balls.length === 0) {
    return (
      <section aria-label="Ball by ball feed" className="space-y-2.5">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-20 animate-pulse rounded-2xl border border-pitch-800 bg-pitch-900"
          />
        ))}
      </section>
    );
  }

  if (balls.length === 0) {
    return (
      <section
        aria-label="Ball by ball feed"
        className="rounded-2xl border border-pitch-800 bg-pitch-900 p-6 text-center"
      >
        <p className="text-sm font-medium text-slate-200">Waiting for the next delivery…</p>
        <p className="mt-1 text-xs text-slate-400">
          Balls appear here in real time with live AI commentary.
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Ball by ball feed" className="space-y-2.5">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-sm font-semibold text-white">Ball-by-ball feed</h2>
        <span className="text-xs text-slate-400">{balls.length} deliveries</span>
      </div>

      <ul className="space-y-2">
        {balls.map((ball) => {
          const badge = getBallBadge(ball);
          return (
            <li
              key={ball.seq}
              className="flex gap-3 rounded-2xl border border-pitch-800 bg-pitch-900 p-3.5 transition hover:border-pitch-700"
            >
              <div className="flex shrink-0 flex-col items-center gap-1">
                <span
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold ${badge.className}`}
                >
                  {badge.label}
                </span>
                <span className="tabular-nums text-[10px] font-medium text-slate-400">
                  {ball.overNumber - 1}.{ball.ballInOver}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-semibold text-white">
                    {ball.bowler} to {ball.batter}
                  </p>
                  <span className="tabular-nums shrink-0 text-[11px] text-slate-400">
                    {ball.scoreboard.runs}/{ball.scoreboard.wickets}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  {ball.commentary ?? "Generating commentary…"}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
