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
  favorite?: boolean;
  onToggleFavorite?: () => void;
  compact?: boolean;
  pageTitle?: string;
}

const STATUS_STYLE: Record<ConnectionState, { label: string; dot: string; bg: string }> = {
  live: {
    label: "LIVE",
    dot: "bg-amber-500 animate-pulse",
    bg: "border-pitch-700 bg-pitch-900 text-slate-200",
  },
  connecting: {
    label: "CONNECTING",
    dot: "bg-amber-400 animate-pulse",
    bg: "border-pitch-700 bg-pitch-900 text-slate-200",
  },
  reconnecting: {
    label: "RECONNECTING",
    dot: "bg-amber-400 animate-ping",
    bg: "border-pitch-700 bg-pitch-900 text-slate-200",
  },
  offline: {
    label: "OFFLINE",
    dot: "bg-slate-400",
    bg: "border-pitch-700 bg-pitch-900 text-slate-200",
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
  favorite = false,
  onToggleFavorite,
  compact = false,
  pageTitle,
}: ScoreboardHeaderProps) {
  const isLive = match?.status === "live";
  const status = isLive
    ? STATUS_STYLE[connectionState]
    : match?.status === "completed"
      ? { label: "COMPLETED", dot: "bg-slate-400", bg: "border-pitch-700 bg-pitch-800 text-slate-200" }
      : match?.status === "upcoming"
      ? { label: "UPCOMING", dot: "bg-amber-500", bg: "border-pitch-700 bg-pitch-900 text-slate-200" }
        : STATUS_STYLE[connectionState];
  const score = (isLive ? latestBall?.scoreboard ?? match.liveScore : null) ?? {
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: "0.0",
    runRate: 0,
  };

  return (
    <header className="scoreboard-header sticky top-0 z-30 border-b backdrop-blur">
      <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-turf-500 font-black text-white shadow-sm">
              K
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-turf-500">
                {compact ? "Krikbuzz Live" : "Match centre"}
              </p>
              <p className="truncate text-sm font-semibold text-white sm:text-base">
                {compact ? pageTitle ?? "Home" : match?.title ?? "Krikbuzz Live"}
              </p>
              {!compact && <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-semibold tracking-wide ${status.bg}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                  {status.label}
                </span>
                {isLive && <span className="tabular-nums">Ball #{lastSeq}</span>}
              </div>}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!compact && onToggleFavorite && (
              <button
                type="button"
                aria-pressed={favorite}
                aria-label={`${favorite ? "Remove" : "Add"} ${match?.teamA ?? "match"} vs ${match?.teamB ?? ""} ${favorite ? "from" : "to"} favorites`}
                onClick={onToggleFavorite}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-pitch-700 text-lg text-amber-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
              >
                {favorite ? "★" : "☆"}
              </button>
            )}
            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden rounded-full bg-pitch-800 px-2.5 py-1 text-xs text-slate-200 sm:inline">
                  {user.name}
                  {user.role === "admin" ? " · admin" : ""}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="min-h-9 rounded-xl border border-pitch-700 px-3 text-xs font-semibold text-slate-200 transition hover:bg-pitch-800 focus:outline-none focus:ring-2 focus:ring-turf-400"
                >
                  Log out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="min-h-9 rounded-xl bg-turf-500 px-3 text-xs font-semibold text-black shadow-sm transition hover:bg-turf-600 focus:outline-none focus:ring-2 focus:ring-turf-400"
              >
                Log in
              </button>
            )}
          </div>
        </div>

        {!compact && (
          <div
            className="scorecard-hero mt-3 flex flex-wrap items-end justify-between gap-4 rounded-2xl border px-5 py-4 sm:px-7 sm:py-5"
            aria-live="polite"
            aria-atomic="true"
          >
            {isLive ? (
              <>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                    Innings {latestBall?.innings ?? match?.innings ?? 1} ·{" "}
                    {(latestBall?.innings ?? match?.innings ?? 1) === 1
                      ? match?.teamA ?? "Team A"
                      : match?.teamB ?? "Team B"}
                  </p>
                  <div className="flex items-baseline gap-2.5">
                    <span key={latestBall?.seq ?? match?.lastSeq} className="score-update tabular-nums text-3xl font-bold tracking-tight text-white">
                      {score.runs}/{score.wickets}
                    </span>
                    <span key={`overs-${latestBall?.seq ?? match?.lastSeq}`} className="score-update tabular-nums text-sm font-medium text-turf-400">
                      ({score.overs} ov)
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-right">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                      Run Rate
                    </p>
                    <p className="tabular-nums text-lg font-semibold text-white">
                      {score.runRate.toFixed(2)}
                    </p>
                  </div>
                  {latestBall && (
                    <div className="hidden border-l border-pitch-700 pl-4 text-left sm:block">
                      <p className="text-[11px] text-slate-400">
                        {latestBall.striker ?? latestBall.batter}
                        {latestBall.nonStriker ? ` · ${latestBall.nonStriker}` : ""}
                        {" · "}vs {latestBall.currentBowler ?? latestBall.bowler}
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
              </>
            ) : (
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                  {match?.format ?? "Match"} · {status.label}
                </p>
                <p className="mt-1 text-lg font-bold text-white">
                  {match?.teamA ?? "Team A"} {match?.teamAScore ?? ""}
                  <span className="mx-2 text-sm font-medium text-slate-400">vs</span>
                  {match?.teamB ?? "Team B"} {match?.teamBScore ?? ""}
                </p>
                <p className="mt-1 text-xs text-slate-300">
                  {match?.result ?? (match?.status === "upcoming" ? "Fixture schedule" : "Match result")}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
