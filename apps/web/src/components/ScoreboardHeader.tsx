"use client";

import { AuthUser, BallItem, ConnectionState, MatchInfo } from "@/lib/types";

interface ScoreboardHeaderProps {
  match: MatchInfo | null;
  latestBall: BallItem | undefined;
  connectionState: ConnectionState;
  lastSeq: number;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

const STATUS_STYLE: Record<ConnectionState, { label: string; dot: string; bg: string }> = {
  live: {
    label: "LIVE",
    dot: "bg-emerald-400 animate-pulse",
    bg: "border-emerald-500/30 bg-emerald-950/50 text-emerald-300",
  },
  connecting: {
    label: "CONNECTING",
    dot: "bg-amber-400 animate-pulse",
    bg: "border-amber-500/30 bg-amber-950/50 text-amber-200",
  },
  reconnecting: {
    label: "RECONNECTING",
    dot: "bg-rose-400 animate-ping",
    bg: "border-rose-500/30 bg-rose-950/50 text-rose-200",
  },
};

export function ScoreboardHeader({
  match,
  latestBall,
  connectionState,
  lastSeq,
  user,
  onOpenAuth,
  onLogout,
}: ScoreboardHeaderProps) {
  const status = STATUS_STYLE[connectionState];
  const score = latestBall?.scoreboard ?? {
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: "0.0",
    runRate: 0,
  };

  return (
    <header className="sticky top-0 z-30 border-b border-pitch-800 bg-pitch-900/95 backdrop-blur">
      <div className="mx-auto max-w-6xl px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-turf-500 font-black text-pitch-950">
              K
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {match?.title ?? "Krikbuzz Live"}
              </p>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-semibold tracking-wide ${status.bg}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                  {status.label}
                </span>
                <span className="tabular-nums">Ball #{lastSeq}</span>
              </div>
            </div>
          </div>

          <div className="shrink-0">
            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden rounded-full bg-pitch-800 px-2.5 py-1 text-xs text-slate-200 sm:inline">
                  {user.name}
                  {user.role === "admin" ? " · admin" : ""}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="rounded-xl border border-pitch-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-pitch-800 focus:outline-none focus:ring-2 focus:ring-turf-400"
                >
                  Log out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="rounded-xl bg-turf-500 px-3 py-1.5 text-xs font-semibold text-pitch-950 hover:bg-turf-400 focus:outline-none focus:ring-2 focus:ring-turf-400"
              >
                Log in
              </button>
            )}
          </div>
        </div>

        <div
          className="mt-3 flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-pitch-700/80 bg-gradient-to-r from-pitch-950 via-pitch-850 to-pitch-950 px-4 py-3"
          aria-live="polite"
          aria-atomic="true"
        >
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400">
              Innings {latestBall?.innings ?? match?.innings ?? 1} ·{" "}
              {(latestBall?.innings ?? match?.innings ?? 1) === 1
                ? match?.teamA ?? "Team A"
                : match?.teamB ?? "Team B"}
            </p>
            <div className="flex items-baseline gap-2.5">
              <span className="tabular-nums text-3xl font-bold tracking-tight text-white sm:text-4xl">
                {score.runs}/{score.wickets}
              </span>
              <span className="tabular-nums text-sm font-medium text-turf-400">
                ({score.overs} ov)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-right">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Run Rate
              </p>
              <p className="tabular-nums text-lg font-semibold text-white">
                {score.runRate.toFixed(2)}
              </p>
            </div>
            {latestBall && (
              <div className="hidden border-l border-pitch-700 pl-4 text-left sm:block">
                <p className="text-[11px] text-slate-400">
                  {latestBall.batter} vs {latestBall.bowler}
                </p>
                <p className="text-xs font-medium text-slate-200">
                  {latestBall.isWicket
                    ? `WICKET (${latestBall.wicketType ?? "out"})`
                    : latestBall.extraType !== "none"
                      ? `${latestBall.extraType.toUpperCase()} +${latestBall.runsExtras}`
                      : `${latestBall.totalRuns} run${latestBall.totalRuns === 1 ? "" : "s"}`}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
