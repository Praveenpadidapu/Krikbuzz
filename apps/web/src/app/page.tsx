"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import {
  AuthUser,
  BallItem,
  MatchFactSheet,
  MatchInfo,
  MatchScorecard,
  SeriesInfo,
} from "@/lib/types";
import { useMatchSocket } from "@/hooks/useMatchSocket";
import { AppSection, BottomNavigation } from "@/components/BottomNavigation";
import { ScoreboardHeader } from "@/components/ScoreboardHeader";
import { BallFeed } from "@/components/BallFeed";
import { PredictionsPanel } from "@/components/PredictionsPanel";
import { ChatPanel } from "@/components/ChatPanel";
import { AskMatchPanel } from "@/components/AskMatchPanel";
import { AuthModal } from "@/components/AuthModal";
import HomeDashboard, { DashboardData } from "@/components/HomeDashboard";

type Screen = AppSection | "match";
type MatchTab =
  | "live"
  | "scorecard"
  | "commentary"
  | "analysis"
  | "predict"
  | "chat"
  | "info";
type MatchFilter = "all" | "live" | "upcoming" | "completed" | "favorites";
type Theme = "light" | "dark";

const MATCH_ID = "demo";
const THEME_KEY = "krikbuzz_theme";

const MATCH_TABS: Array<{ id: MatchTab; label: string }> = [
  { id: "live", label: "Live" },
  { id: "scorecard", label: "Scorecard" },
  { id: "commentary", label: "Commentary" },
  { id: "analysis", label: "Analysis" },
  { id: "predict", label: "Predict" },
  { id: "chat", label: "Chat" },
  { id: "info", label: "Info" },
];

function outcomeLabel(ball: BallItem): string {
  if (ball.isWicket) return "W";
  if (ball.extraType === "wide") return `${ball.totalRuns}wd`;
  if (ball.extraType === "noball") return `${ball.totalRuns}nb`;
  if (ball.runsBatter === 6) return "6";
  if (ball.runsBatter === 4) return "4";
  return String(ball.totalRuns);
}

function outcomeStyle(ball: BallItem): string {
  if (ball.isWicket) return "border border-pitch-700 bg-pitch-800 text-amber-400";
  if (ball.runsBatter === 6 || ball.runsBatter === 4) return "bg-amber-500 text-black";
  if (ball.extraType === "wide" || ball.extraType === "noball") {
    return "border border-pitch-700 bg-pitch-800 text-slate-200";
  }
  if (ball.totalRuns === 0) return "bg-pitch-800 text-slate-300";
  return "border border-pitch-700 bg-pitch-800 text-slate-200";
}

function formatScheduledAt(value?: string | null): string {
  if (!value) return "Schedule to be announced";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Schedule to be announced";
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatSeriesDates(start?: string | null, end?: string | null): string {
  const formatter = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  if (!start && !end) return "Dates to be announced";
  if (!start) return `Until ${formatter.format(new Date(end!))}`;
  if (!end) return `From ${formatter.format(new Date(start))}`;
  return `${formatter.format(new Date(start))} – ${formatter.format(new Date(end))}`;
}

function MatchCard({
  match,
  latestBall,
  favorite,
  onToggleFavorite,
  onOpen,
}: {
  match: MatchInfo;
  latestBall?: BallItem;
  favorite: boolean;
  onToggleFavorite: () => void;
  onOpen?: () => void;
}) {
  const score = latestBall?.scoreboard ?? match.liveScore;
  const battingTeam =
    (latestBall?.innings ?? match.innings) === 1 ? match.teamA : match.teamB;

  return (
    <article className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-turf-500">
            {match.series?.name ?? "Krikbuzz demo"} · {match.id === MATCH_ID ? "Live simulation" : "Sample fixture"}
          </p>
          <h2 className="mt-1 text-base font-semibold text-white">
            {match.teamA} <span className="text-slate-400">vs</span> {match.teamB}
          </h2>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${
          match.status === "live"
            ? "border-pitch-700 bg-pitch-900 text-slate-200"
            : match.status === "completed"
              ? "border-pitch-700 bg-pitch-800 text-slate-300"
              : "border-pitch-700 bg-pitch-900 text-slate-200"
        }`}>
          <span className={`h-1.5 w-1.5 rounded-full ${match.status === "live" ? "bg-amber-500 animate-pulse" : match.status === "completed" ? "bg-slate-400" : "bg-amber-500"}`} />
          {match.status}
        </span>
      </div>

      {match.status === "live" ? (
        <div className="mt-4 flex min-w-0 items-end justify-between gap-3">
          {score ? (
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-400">Innings {latestBall?.innings ?? match.innings} · {battingTeam}</p>
              <p className="tabular-nums mt-0.5 text-3xl font-bold tracking-tight text-white">
                {score.runs}/{score.wickets}
                <span className="ml-2 text-sm font-medium text-slate-400">
                  ({score.overs} ov)
                </span>
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-400">Live score is not available yet.</p>
          )}
          {score && (
            <div className="shrink-0 text-right">
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Run rate</p>
              <p className="tabular-nums text-sm font-semibold text-turf-500">
                {score.runRate.toFixed(2)}
              </p>
            </div>
          )}
        </div>
      ) : match.status === "completed" ? (
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate text-slate-300">{match.teamA}</span>
            <span className="tabular-nums shrink-0 font-semibold text-white">{match.teamAScore ?? "Score unavailable"}</span>
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate text-slate-300">{match.teamB}</span>
            <span className="tabular-nums shrink-0 font-semibold text-white">{match.teamBScore ?? "Score unavailable"}</span>
          </div>
          {match.result && <p className="pt-1 text-xs font-medium text-turf-400">{match.result}</p>}
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-xs text-slate-400">Upcoming demo fixture</p>
          <p className="mt-1 text-sm font-semibold text-white">
            {formatScheduledAt(match.scheduledAt)}
          </p>
        </div>
      )}

      <div className="mt-4 flex items-center gap-2">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="min-h-11 flex-1 rounded-xl bg-turf-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-turf-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
          >
            Open match centre
          </button>
        ) : (
          <span className="min-h-11 flex-1 self-center text-xs text-slate-400">
            {match.status === "completed" ? "View scorecard" : match.status === "upcoming" ? "Match details" : "Open match centre"}
          </span>
        )}
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-pressed={favorite}
          aria-label={`${favorite ? "Remove" : "Add"} ${match.teamA} vs ${match.teamB} ${favorite ? "from" : "to"} favorites`}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-pitch-700 text-lg text-amber-500 transition hover:border-amber-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
        >
          {favorite ? "★" : "☆"}
        </button>
      </div>
    </article>
  );
}

function ScorecardInnings({
  facts,
  teamName,
  oversLimit,
}: {
  facts: MatchFactSheet;
  teamName: string;
  oversLimit: number;
}) {
  return (
    <details
      open={facts.totalBallsRecorded > 0}
      className="overflow-hidden rounded-2xl border border-pitch-800 bg-pitch-900"
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-turf-400">
        <span>
          <span className="block text-sm font-semibold text-white">{teamName}</span>
          <span className="text-xs text-slate-400">
            {facts.totalBallsRecorded > 0 ? `${facts.score} (${facts.overs} ov)` : "Innings not started"}
          </span>
          {facts.currentBatters.length > 0 && (
            <span className="mt-1 block text-[10px] text-slate-400">
              At crease: {facts.currentBatters.join(" & ")}
              {facts.currentBowler ? ` · Bowling: ${facts.currentBowler}` : ""}
            </span>
          )}
        </span>
        <span className="text-xs font-semibold text-turf-500">Scorecard</span>
      </summary>

      {facts.totalBallsRecorded > 0 && (
        <div className="space-y-4 border-t border-pitch-800 p-3 sm:p-4">
          <section aria-label={`${teamName} batting`}>
            <h3 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">
              Batting
            </h3>
            <ul className="divide-y divide-pitch-800 sm:hidden">
              {facts.topBatters.map((batter) => (
                <li key={batter.name} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">
                      {batter.name}
                    </p>
                    <p className="truncate text-[11px] text-slate-400">
                      {batter.dismissal ?? (batter.notOut ? "not out" : "dismissal unavailable")} · {batter.balls} balls · {batter.fours}x4 · {batter.sixes}x6
                    </p>
                  </div>
                  <span className="tabular-nums shrink-0 text-sm font-bold text-white">
                    {batter.runs} <span className="text-[10px] font-medium text-slate-400">({batter.strikeRate})</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="py-2 pr-2 font-semibold">Batter</th>
                    <th className="px-2 py-2 text-right font-semibold">R</th>
                    <th className="px-2 py-2 text-right font-semibold">B</th>
                    <th className="px-2 py-2 text-right font-semibold">4s</th>
                    <th className="px-2 py-2 text-right font-semibold">6s</th>
                    <th className="py-2 pl-2 text-right font-semibold">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pitch-800">
                  {facts.topBatters.map((batter) => (
                    <tr key={batter.name}>
                      <td className="py-2 pr-2">
                        <span className="font-semibold text-white">
                          {batter.name}
                        </span>
                        <span className="ml-2 text-[10px] text-slate-400">{batter.dismissal ?? (batter.notOut ? "not out" : "dismissal unavailable")}</span>
                      </td>
                      <td className="tabular-nums px-2 py-2 text-right text-white">{batter.runs}</td>
                      <td className="tabular-nums px-2 py-2 text-right text-slate-300">{batter.balls}</td>
                      <td className="tabular-nums px-2 py-2 text-right text-slate-300">{batter.fours}</td>
                      <td className="tabular-nums px-2 py-2 text-right text-slate-300">{batter.sixes}</td>
                      <td className="tabular-nums py-2 pl-2 text-right text-slate-300">{batter.strikeRate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-label={`${teamName} bowling`}>
            <h3 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">
              Bowling
            </h3>
            <ul className="space-y-1">
              {facts.topBowlers.map((bowler) => (
                <li key={bowler.name} className="flex items-center justify-between gap-3 rounded-xl bg-pitch-950 px-3 py-2.5">
                  <span className="truncate text-sm font-medium text-white">{bowler.name}</span>
                  <span className="tabular-nums shrink-0 text-xs text-slate-300">
                    {bowler.overs}-{bowler.maidens}-{bowler.runsConceded}-{bowler.wickets}
                    <span className="ml-2 text-slate-400">E {bowler.economy}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <div className="grid gap-3 sm:grid-cols-2">
            <section className="rounded-xl bg-pitch-950 p-3">
              <h3 className="text-xs font-bold text-white">Extras</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                {facts.extras.total} total · W {facts.extras.wides} · NB {facts.extras.noBalls} · B {facts.extras.byes} · LB {facts.extras.legByes}
              </p>
            </section>
            <section className="rounded-xl bg-pitch-950 p-3">
              <h3 className="text-xs font-bold text-white">Fall of wickets</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                {facts.fallOfWickets.length > 0
                  ? facts.fallOfWickets.map((wicket) => `${wicket.score} (${wicket.batter} ${wicket.wicketType ?? "out"} b ${wicket.bowler}, ${wicket.over})`).join(" · ")
                  : "No wickets recorded"}
              </p>
            </section>
          </div>
          <p className="text-right text-[10px] text-slate-400">
            Overs limit: {oversLimit}
          </p>
        </div>
      )}
    </details>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <section className="rounded-2xl border border-pitch-800 bg-pitch-900 px-5 py-8 text-center">
      <p className="text-sm font-semibold text-white">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-400">{detail}</p>
    </section>
  );
}

export default function HomePage() {
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [loadingMatch, setLoadingMatch] = useState(true);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [seriesData, setSeriesData] = useState<SeriesInfo[]>([]);
  const [loadingSeries, setLoadingSeries] = useState(true);
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [scorecardError, setScorecardError] = useState<string | null>(null);
  const scorecardMatchRef = useRef<string | null>(null);
  const [archivedBalls, setArchivedBalls] = useState<BallItem[]>([]);
  const [loadingArchivedBalls, setLoadingArchivedBalls] = useState(false);
  const [archivedBallsError, setArchivedBallsError] = useState<string | null>(null);
  const archiveMatchRef = useRef<string | null>(null);
  const [screen, setScreen] = useState<Screen>("home");
  const [matchTab, setMatchTab] = useState<MatchTab>("live");
  const [matchFilter, setMatchFilter] = useState<MatchFilter>("all");
  const [search, setSearch] = useState("");
  const [theme, setTheme] = useState<Theme>("dark");
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const favoriteIdsRef = useRef<string[]>([]);
  const [authOpen, setAuthOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [matches, setMatches] = useState<MatchInfo[]>([]);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [notificationStatus, setNotificationStatus] = useState<
    "unsupported" | "default" | "granted" | "denied"
  >(
    typeof Notification === "undefined"
      ? "unsupported"
      : Notification.permission,
  );

  const {
    balls,
    lastSeq,
    connectionState,
    latestLeaderboard,
    liveChatMessages,
  } = useMatchSocket(match?.id ?? MATCH_ID);

  const loadDashboard = useCallback(async () => {
    try {
      const current = await api.getDashboard();
      setDashboard((previous) => ({ ...previous, ...current }));
      setAnnouncement(current.announcement);
      setDashboardError(null);
    } catch (error) {
      setDashboardError(error instanceof Error ? error.message : "Could not load dashboard data.");
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
        console.error("Service worker registration failed:", error);
      });
    }

    try {
      localStorage.removeItem("krikbuzz_token");
      localStorage.removeItem("krikbuzz_user");
      const savedTheme = localStorage.getItem(THEME_KEY);
      if (savedTheme === "light" || savedTheme === "dark") setTheme(savedTheme);
    } catch (error) {
      console.error("Could not restore saved preferences:", error);
    }

    api.getCurrentUser().then(({ user: currentUser }) => {
      setUser(currentUser);
      setSessionError(null);
    }).catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401) return;
      setSessionError("Could not verify your session. Refresh the page and try again.");
    });
  }, []);

  useEffect(() => {
    void loadDashboard();
    const timer = window.setInterval(() => void loadDashboard(), 30_000);
    return () => window.clearInterval(timer);
  }, [loadDashboard, user]);

  useEffect(() => {
    favoriteIdsRef.current = favoriteIds;
  }, [favoriteIds]);

  useEffect(() => {
    if (!user) {
      favoriteIdsRef.current = [];
      setFavoriteIds([]);
      return;
    }
    let active = true;
    api.getFavorites().then(({ favorites }) => {
      if (!active) return;
      const ids = favorites.map(({ match: favoriteMatch }) => favoriteMatch.id);
      favoriteIdsRef.current = ids;
      setFavoriteIds(ids);
    }).catch((error: unknown) => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        return;
      }
      setSessionError("Could not load your favorite matches.");
    });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (error) {
      console.error("Could not save theme preference:", error);
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    api
      .getMatches()
      .then((response) => {
        if (!active) return;
        setMatches(response.matches);
        const found =
          response.matches.find((item) => item.id === MATCH_ID) ??
          response.matches[0] ??
          null;
        setMatch(found);
        setMatchError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setMatchError(error instanceof Error ? error.message : "Could not load matches");
      })
      .finally(() => {
        if (active) setLoadingMatch(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getSeries()
      .then((response) => {
        if (!active) return;
        setSeriesData(response.series);
        setSeriesError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setSeriesError(error instanceof Error ? error.message : "Could not load series");
      })
      .finally(() => {
        if (active) setLoadingSeries(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const latest = balls[0];
    if (!latest) return;
    try {
      localStorage.setItem("krikbuzz_last_score", JSON.stringify(latest.scoreboard));
    } catch (error) {
      console.error("Could not cache the latest score:", error);
    }
  }, [balls]);

  useEffect(() => {
    if (screen !== "match" || !match) return;
    let active = true;
    if (scorecardMatchRef.current !== match.id) {
      scorecardMatchRef.current = match.id;
      setScorecard(null);
    }
    setScorecardError(null);
    const timeout = setTimeout(() => {
      api
        .getScorecard(match.id)
        .then((response) => {
          if (!active) return;
          setScorecard(response.scorecard);
          setScorecardError(null);
        })
        .catch((error: unknown) => {
          if (!active) return;
          setScorecardError(error instanceof Error ? error.message : "Could not load scorecard");
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [screen, match, lastSeq]);

  useEffect(() => {
    if (screen !== "match" || !match || match.status !== "completed") return;
    let active = true;
    if (archiveMatchRef.current !== match.id) {
      archiveMatchRef.current = match.id;
      setArchivedBalls([]);
    }
    setArchivedBallsError(null);
    setLoadingArchivedBalls(true);
    api.getBalls(match.id).then(({ balls: historicalBalls }) => {
      if (!active) return;
      setArchivedBalls(historicalBalls);
    }).catch((error: unknown) => {
      if (!active) return;
      setArchivedBallsError(error instanceof Error ? error.message : "Could not load full commentary");
    }).finally(() => {
      if (active) setLoadingArchivedBalls(false);
    });
    return () => {
      active = false;
    };
  }, [screen, match]);

  const handleAuthenticated = (newUser: AuthUser) => {
    setUser(newUser);
    setSessionError(null);
  };

  const handleLogout = async () => {
    try {
      await api.logout();
      setUser(null);
      setSessionError(null);
    } catch {
      setSessionError("Could not log out. Please try again.");
    }
  };

  const handleFavorite = async (matchId: string) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    const previous = favoriteIdsRef.current;
    const removing = previous.includes(matchId);
    const next = removing
      ? previous.filter((id) => id !== matchId)
      : [...previous, matchId];
    favoriteIdsRef.current = next;
    setFavoriteIds(next);
    try {
      if (removing) await api.removeFavorite(matchId);
      else await api.addFavorite(matchId);
    } catch {
      favoriteIdsRef.current = previous;
      setFavoriteIds(previous);
      setSessionError("Could not update favorites. Please try again.");
    }
  };

  const latestBall = balls[0]?.matchId === match?.id ? balls[0] : undefined;
  const score = latestBall?.scoreboard;
  const activeSection: AppSection = screen === "match" ? "matches" : screen;
  const displayedMatches = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return matches.filter((item) => {
      const matchesFilter =
        matchFilter === "all" ||
        (matchFilter === "favorites" && favoriteIds.includes(item.id)) ||
        item.status === matchFilter;
      const matchesSearch =
        !normalizedSearch ||
        `${item.title} ${item.teamA} ${item.teamB}`.toLowerCase().includes(normalizedSearch);
      return matchesFilter && matchesSearch;
    });
  }, [favoriteIds, matches, matchFilter, search]);
  const favoriteMatches = useMemo(
    () => matches.filter((item) => favoriteIds.includes(item.id)),
    [favoriteIds, matches],
  );

  const currentOverBalls = useMemo(() => {
    if (!latestBall) return [];
    return balls
      .filter(
        (ball) =>
          ball.cycle === latestBall.cycle &&
          ball.innings === latestBall.innings &&
          ball.overNumber === latestBall.overNumber,
      )
      .sort((a, b) => a.seq - b.seq);
  }, [balls, latestBall]);

  const openMatchCentre = (tab: MatchTab = "live") => {
    setScreen("match");
    setMatchTab(tab);
  };

  const selectMainSection = (section: AppSection) => {
    setScreen(section);
    if (section === "matches") setMatchTab("live");
  };

  const pageTitle =
    screen === "match"
      ? match?.title ?? "Match centre"
      : screen === "ask"
        ? "Ask the match"
        : screen === "more"
          ? "More"
          : screen === "series"
            ? "Series"
            : screen === "matches"
              ? "Matches"
              : "Home";

  return (
    <div className="classic-app min-h-screen" data-theme={theme}>
      <ScoreboardHeader
        match={match}
        latestBall={latestBall}
        connectionState={connectionState}
        lastSeq={lastSeq}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        favorite={match ? favoriteIds.includes(match.id) : false}
        onToggleFavorite={match ? () => void handleFavorite(match.id) : undefined}
        compact={screen !== "match"}
        pageTitle={pageTitle}
      />

      <main className="mx-auto min-h-[55vh] max-w-3xl px-3 py-4 pb-28 sm:px-5 sm:py-6">
        {announcement && (
          <aside className="mb-4 rounded-xl border border-pitch-700 bg-pitch-900 px-3 py-2 text-sm text-slate-200" aria-label="Announcement">
            {announcement}
          </aside>
        )}
        {matchError && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-pitch-700 bg-pitch-900 px-4 py-3 text-xs text-slate-200"
          >
            Unable to connect to Krikbuzz API ({matchError}). The live score may be unavailable.
          </div>
        )}

        {screen === "home" && (
          <HomeDashboard
            data={dashboard}
            loading={loadingDashboard}
            error={dashboardError}
            onRetry={() => void loadDashboard()}
            onResumeMatch={() => {
              const liveMatch = dashboard?.liveMatch;
              if (!liveMatch) return;
              const found = matches.find((item) => item.id === liveMatch.id);
              if (found) setMatch(found);
              openMatchCentre("live");
            }}
            onSelect={selectMainSection}
          />
        )}

        {screen === "matches" && (
          <section className="space-y-4">
            <header className="flex items-start justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold text-white">Matches</h1>
                <p className="mt-1 text-xs text-slate-400">Browse matches currently available in Krikbuzz.</p>
                <p className="mt-1 text-[10px] text-slate-500">Seeded schedules and sample results are illustrative, not official fixtures.</p>
              </div>
              {user?.role === "admin" && (
                <a
                  href="/admin?tab=matches"
                  className="min-h-10 shrink-0 rounded-lg border border-pitch-700 px-3 py-2 text-xs font-semibold text-turf-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
                >
                  Manage matches
                </a>
              )}
            </header>
            <label className="block">
              <span className="sr-only">Search matches</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search teams or matches"
                className="min-h-11 w-full rounded-xl border border-pitch-700 bg-pitch-900 px-3 text-sm text-white focus:border-turf-400 focus:outline-none focus:ring-2 focus:ring-turf-400/30"
              />
            </label>
            <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Match filters">
              {(["all", "live", "upcoming", "completed", "favorites"] as MatchFilter[]).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={matchFilter === filter}
                  onClick={() => setMatchFilter(filter)}
                  className={`min-h-10 shrink-0 rounded-full border px-4 text-xs font-semibold capitalize transition focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400 ${
                    matchFilter === filter
                      ? "border-amber-500 bg-amber-500 text-black"
                      : "border-pitch-700 bg-pitch-900 text-slate-300"
                  }`}
                >
                  {filter}
                </button>
              ))}
            </div>
            {loadingMatch ? (
              <div className="h-52 animate-pulse rounded-2xl border border-pitch-800 bg-pitch-900" />
            ) : displayedMatches.length > 0 ? (
              <div className="space-y-5">
                {(matchFilter === "all" || matchFilter === "favorites"
                  ? ["live", "upcoming", "completed"] as const
                  : [matchFilter] as const
                ).map((status) => {
                  const group = displayedMatches.filter((item) => item.status === status);
                  if (group.length === 0) return null;
                  return (
                    <section key={status} className="space-y-3">
                      <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">{status} matches</h2>
                      {group.map((item) => (
                        <MatchCard
                          key={item.id}
                          match={item}
                          latestBall={item.id === match?.id ? latestBall : undefined}
                          favorite={favoriteIds.includes(item.id)}
                          onToggleFavorite={() => void handleFavorite(item.id)}
                          onOpen={() => {
                            setMatch(item);
                            openMatchCentre(item.status === "completed" ? "scorecard" : "live");
                          }}
                        />
                      ))}
                    </section>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title={matchFilter === "favorites" ? "No favorite matches yet" : `No ${matchFilter === "all" ? "" : `${matchFilter} `}matches found`}
                detail={matchFilter === "favorites"
                  ? user ? "Tap the star on any match to save it to your account." : "Log in to save favorite matches."
                  : "No match records are available for this filter."}
              />
            )}
          </section>
        )}

        {screen === "series" && (
          <section className="space-y-4">
            <header className="flex items-start justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold text-white">Series</h1>
                <p className="mt-1 text-xs text-slate-400">Series and tournament information.</p>
              </div>
              {user?.role === "admin" && (
                <a
                  href="/admin?tab=series"
                  className="min-h-10 shrink-0 rounded-lg border border-pitch-700 px-3 py-2 text-xs font-semibold text-turf-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
                >
                  Manage series
                </a>
              )}
            </header>
            {loadingSeries ? (
              <div role="status" className="h-40 animate-pulse rounded-2xl border border-pitch-800 bg-pitch-900" />
            ) : seriesError ? (
              <p role="alert" className="rounded-xl border border-pitch-700 bg-pitch-900 px-4 py-3 text-xs text-slate-200">
                Could not load series: {seriesError}
              </p>
            ) : seriesData.length > 0 ? (
              seriesData.map((series) => (
                <section key={series.id} className="space-y-3">
                  <header className="flex items-end justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-white">{series.name}</h2>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {series.format} · {formatSeriesDates(series.startDate, series.endDate)} · {series.matches.length} fixtures
                      </p>
                    </div>
                    <a
                      href={`/series/${encodeURIComponent(series.id)}`}
                      className="min-h-10 shrink-0 rounded-lg border border-pitch-700 px-3 py-2 text-xs font-semibold text-turf-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
                    >
                      Series details
                    </a>
                  </header>
                  {series.matches.map((item) => (
                    <MatchCard
                      key={item.id}
                      match={{
                        ...item,
                        series: {
                          id: series.id,
                          name: series.name,
                          season: series.season,
                          format: series.format,
                          startDate: series.startDate,
                          endDate: series.endDate,
                          status: series.status,
                          teams: series.teams,
                        },
                      }}
                      latestBall={item.id === match?.id ? latestBall : undefined}
                      favorite={favoriteIds.includes(item.id)}
                      onToggleFavorite={() => handleFavorite(item.id)}
                      onOpen={() => {
                        setMatch(item);
                        openMatchCentre(item.status === "completed" ? "scorecard" : "live");
                      }}
                    />
                  ))}
                </section>
              ))
            ) : (
              <EmptyState
                title="No series available"
                detail="The backend has not published any series or fixtures."
              />
            )}
          </section>
        )}

        {screen === "ask" && (
          <section className="space-y-4">
            <header>
              <h1 className="text-xl font-bold text-white">Ask the match</h1>
              <p className="mt-1 text-xs text-slate-400">
                Answers use stored match data and clearly decline unavailable facts.
              </p>
            </header>
            <AskMatchPanel matchId={match?.id ?? MATCH_ID} />
          </section>
        )}

        {screen === "more" && (
          <section className="space-y-4">
            <header>
              <h1 className="text-xl font-bold text-white">More</h1>
              <p className="mt-1 text-xs text-slate-400">Profile and application preferences.</p>
            </header>

            <section className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-white">Your account</h2>
                {user && (
                  <span className="rounded-full bg-pitch-800 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-turf-400">
                    {user.role}
                  </span>
                )}
              </div>
              {user ? (
                <>
                  <p className="mt-1 text-xs text-slate-400">
                    {user.name} · {user.email}
                  </p>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="mt-3 min-h-11 rounded-xl border border-pitch-700 px-4 text-sm font-semibold text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
                  >
                    Log out
                  </button>
                </>
              ) : (
                <>
                  <p className="mt-1 text-xs text-slate-400">Sign in to predict and join fan chat.</p>
                  <button
                    type="button"
                    onClick={() => setAuthOpen(true)}
                    className="mt-3 min-h-11 rounded-xl bg-turf-500 px-4 text-sm font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
                  >
                    Log in or sign up
                  </button>
                </>
              )}
            </section>

            <section className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">Appearance</h2>
                  <p className="mt-1 text-xs text-slate-400">Choose a theme for this device.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={theme === "dark"}
                  onClick={() => setTheme((current) => current === "light" ? "dark" : "light")}
                  className="min-h-11 min-w-24 rounded-xl border border-pitch-700 px-3 text-xs font-semibold text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
                >
                  {theme === "dark" ? "Dark" : "Light"}
                </button>
              </div>
            </section>

            {sessionError && (
              <p role="alert" className="rounded-xl border border-pitch-700 bg-pitch-900 px-3 py-2 text-xs text-slate-200">
                {sessionError}
              </p>
            )}

            {user?.role === "admin" && (
              <a
                href="/admin"
                className="flex min-h-12 items-center rounded-xl border border-pitch-800 bg-pitch-900 px-4 text-sm font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
              >
                Admin console
              </a>
            )}

            <section className="space-y-3">
              <header>
                <h2 className="text-sm font-semibold text-white">Favorite Matches</h2>
                <p className="mt-1 text-xs text-slate-400">
                  Saved to your account · {favoriteMatches.length} match{favoriteMatches.length === 1 ? "" : "es"}
                </p>
              </header>
              {favoriteMatches.length ? favoriteMatches.map((item) => (
                <MatchCard
                  key={item.id}
                  match={item}
                  latestBall={item.id === match?.id ? latestBall : undefined}
                  favorite
                  onToggleFavorite={() => void handleFavorite(item.id)}
                  onOpen={() => {
                    setMatch(item);
                    openMatchCentre(item.status === "completed" ? "scorecard" : "live");
                  }}
                />
              )) : (
                <EmptyState
                  title="No favorite matches yet"
                  detail={user ? "Tap the star on a match to save it here." : "Log in to save and sync favorite matches."}
                />
              )}
            </section>

            <button
              type="button"
              onClick={() => {
                setScreen("match");
                setMatchTab("predict");
              }}
              className="min-h-12 w-full rounded-xl border border-pitch-800 bg-pitch-900 px-4 text-left text-sm font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
            >
              Open predictions and live leaderboard
            </button>
            <p className="px-1 text-[11px] text-slate-400">
              Push alerts and prediction history are not available in the current backend.
            </p>
          </section>
        )}

        {screen === "match" && (
          <section className="space-y-4">
            <nav
              aria-label="Match centre sections"
              className="-mx-3 flex snap-x gap-1 overflow-x-auto border-b border-pitch-800 px-3 sm:-mx-5 sm:px-5"
            >
              {MATCH_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={matchTab === tab.id}
                  onClick={() => setMatchTab(tab.id)}
                  className={`min-h-12 shrink-0 snap-start border-b-2 px-3 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-turf-400 ${
                    matchTab === tab.id
                      ? "border-amber-500 text-amber-400"
                      : "border-transparent text-slate-400"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            {matchTab === "live" && (
              <button
                type="button"
                disabled={notificationStatus === "unsupported" || notificationStatus === "denied" || notificationStatus === "granted"}
                onClick={async () => {
                  if (typeof Notification === "undefined") {
                    setNotificationStatus("unsupported");
                    return;
                  }
                  const permission = await Notification.requestPermission();
                  setNotificationStatus(permission);
                }}
                className="min-h-10 rounded-lg border border-pitch-700 bg-pitch-900 px-3 text-xs font-semibold text-slate-200 disabled:cursor-default disabled:opacity-70"
              >
                {notificationStatus === "granted"
                  ? "Wicket alerts enabled"
                  : notificationStatus === "denied"
                    ? "Wicket alerts blocked"
                    : notificationStatus === "unsupported"
                      ? "Wicket alerts unavailable"
                      : "Enable wicket alerts"}
              </button>
            )}

            {scorecardError && (
              <p role="alert" className="rounded-xl border border-pitch-700 bg-pitch-900 px-3 py-2 text-xs text-slate-200">
                Scorecard refresh failed: {scorecardError}
              </p>
            )}

            {matchTab === "live" && (
              <div className="space-y-4">
                {scorecard?.target !== null && scorecard?.target !== undefined && (
                  <section className="rounded-xl border border-pitch-800 bg-pitch-900 px-4 py-3">
                    <p className="text-xs font-semibold text-white">
                      Target {scorecard.target}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {scorecard.runsRequired} needed from {scorecard.ballsRemaining} balls
                      {scorecard.requiredRunRate !== null
                        ? ` · Required rate ${scorecard.requiredRunRate.toFixed(2)}`
                        : ""}
                    </p>
                  </section>
                )}

                <section className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Over {latestBall?.overNumber ?? 1}
                      </h2>
                      <p className="text-[11px] text-slate-400">Current delivery sequence</p>
                    </div>
                    <span className="text-xs font-semibold text-slate-400">
                      {currentOverBalls.reduce((total, ball) => total + ball.totalRuns, 0)} runs
                    </span>
                  </div>
                  {currentOverBalls.length > 0 ? (
                    <ol className="mt-4 flex flex-wrap gap-2" aria-label="Current over deliveries">
                      {currentOverBalls.map((ball) => (
                        <li key={ball.seq} className="flex flex-col items-center gap-1">
                          <span className={`inline-flex h-10 min-w-10 items-center justify-center rounded-full px-2 text-xs font-bold ${outcomeStyle(ball)}`}>
                            {outcomeLabel(ball)}
                          </span>
                          <span className="tabular-nums text-[10px] text-slate-400">
                            {ball.overNumber}.{ball.ballInOver}
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-3 text-xs text-slate-400">Waiting for the first delivery.</p>
                  )}
                </section>

                <section className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">Innings at a glance</h2>
                    <span className="text-[10px] text-slate-400">
                      {match?.status === "live"
                        ? connectionState === "live" ? "Live updates" : connectionState
                        : match?.status === "completed" ? "Completed match" : "Upcoming fixture"}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-pitch-950 p-3">
                      <p className="text-[10px] uppercase text-slate-400">Overs</p>
                      <p className="tabular-nums mt-1 text-sm font-bold text-white">{score?.overs ?? "0.0"}</p>
                    </div>
                    <div className="rounded-xl bg-pitch-950 p-3">
                      <p className="text-[10px] uppercase text-slate-400">Run rate</p>
                      <p className="tabular-nums mt-1 text-sm font-bold text-white">{score?.runRate.toFixed(2) ?? "0.00"}</p>
                    </div>
                    <div className="rounded-xl bg-pitch-950 p-3">
                      <p className="text-[10px] uppercase text-slate-400">Cycle</p>
                      <p className="tabular-nums mt-1 text-sm font-bold text-white">{latestBall?.cycle ?? match?.cycle ?? "—"}</p>
                    </div>
                  </div>
                </section>

                {scorecard?.current.overSummaries && scorecard.current.overSummaries.length > 0 && (
                  <section className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
                    <h2 className="text-sm font-semibold text-white">Recent overs</h2>
                    <ul className="mt-3 space-y-2">
                      {scorecard.current.overSummaries.slice(-5).reverse().map((over) => (
                        <li key={`${over.innings}-${over.overNumber}`} className="flex items-center justify-between rounded-xl bg-pitch-950 px-3 py-2 text-xs">
                          <span className="text-slate-300">Over {over.overNumber}</span>
                          <span className="tabular-nums font-semibold text-white">
                            {over.runs} runs{over.wickets > 0 ? ` · ${over.wickets} wicket${over.wickets === 1 ? "" : "s"}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}

            {matchTab === "scorecard" && (
              <div className="space-y-3">
                {scorecard ? (
                  scorecard.innings.map((facts, index) => (
                    <ScorecardInnings
                      key={`${scorecard.match.cycle}-${index + 1}`}
                      facts={facts}
                      teamName={index === 0 ? scorecard.match.teamA : scorecard.match.teamB}
                      oversLimit={scorecard.match.oversLimit}
                    />
                  ))
                ) : (
                  <EmptyState title="Loading scorecard" detail="Retrieving recorded deliveries and calculated innings statistics." />
                )}
                {scorecard && (
                  <p className="px-1 text-[10px] leading-relaxed text-slate-400">
                    Figures are calculated from recorded deliveries. Demo and seeded sample match data is illustrative and is not an official scorecard.
                  </p>
                )}
              </div>
            )}

            {matchTab === "commentary" && (
              <div>
                {archivedBallsError && match?.status === "completed" && (
                  <p role="alert" className="rounded-xl border border-pitch-700 bg-pitch-900 px-3 py-2 text-xs text-slate-200">
                    Could not load full commentary: {archivedBallsError}
                  </p>
                )}
                {!(archivedBallsError && match?.status === "completed") && (
                <BallFeed
                  balls={match?.status === "completed" ? archivedBalls : balls.slice(0, 60)}
                  loading={match?.status === "completed" ? loadingArchivedBalls : loadingMatch}
                />
                )}
              </div>
            )}

            {matchTab === "analysis" && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-white">Runs by over</h2>
                    <span className="text-[10px] text-slate-400">Recorded data · current innings</span>
                  </div>
                  {scorecard?.current.overSummaries.length ? (
                    <div className="mt-5 grid grid-cols-6 items-end gap-2 sm:grid-cols-10">
                      {scorecard.current.overSummaries.slice(-10).map((over) => {
                        const height = Math.max(8, Math.min(96, over.runs * 4));
                        return (
                          <div key={over.overNumber} className="flex min-w-0 flex-col items-center gap-1">
                            <span className="tabular-nums text-[10px] font-semibold text-slate-300">{over.runs}</span>
                            <div
                              className={`w-full rounded-t-md ${over.wickets ? "bg-amber-500" : "bg-turf-500"}`}
                              style={{ height }}
                              role="img"
                              aria-label={`Over ${over.overNumber}: ${over.runs} runs, ${over.wickets} wickets`}
                            />
                            <span className="text-[9px] text-slate-400">{over.overNumber}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-slate-400">No over data is available yet.</p>
                  )}
                </section>
                {scorecard?.current && (
                  <section className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
                      <h2 className="text-sm font-semibold text-white">Batting leaders</h2>
                      <ul className="mt-3 space-y-2">
                        {scorecard.current.topBatters.slice(0, 3).map((batter) => (
                          <li key={batter.name} className="flex justify-between gap-2 text-xs">
                            <span className="text-slate-300">{batter.name}</span>
                            <span className="tabular-nums font-semibold text-white">{batter.runs} ({batter.strikeRate})</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
                      <h2 className="text-sm font-semibold text-white">Bowling figures</h2>
                      <ul className="mt-3 space-y-2">
                        {scorecard.current.topBowlers.slice(0, 3).map((bowler) => (
                          <li key={bowler.name} className="flex justify-between gap-2 text-xs">
                            <span className="text-slate-300">{bowler.name}</span>
                            <span className="tabular-nums font-semibold text-white">{bowler.wickets}/{bowler.runsConceded} · E {bowler.economy}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </section>
                )}
              </div>
            )}

            {matchTab === "predict" && (
              <PredictionsPanel
                matchId={match?.id ?? MATCH_ID}
                status={match?.status ?? "live"}
                latestBall={latestBall}
                liveLeaderboard={latestLeaderboard}
                user={user}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}

            {matchTab === "chat" && (
              <ChatPanel
                matchId={match?.id ?? MATCH_ID}
                liveMessages={liveChatMessages}
                user={user}
                onRequireAuth={() => setAuthOpen(true)}
              />
            )}

            {matchTab === "info" && (
              <section className="space-y-3">
                <div className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-turf-500">
                    {match?.format ?? "T20"} · {match?.status ?? "Match"}
                  </p>
                  <h2 className="mt-1 text-base font-semibold text-white">{match?.title ?? "Krikbuzz Live"}</h2>
                  <dl className="mt-4 divide-y divide-pitch-800 text-xs">
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="text-slate-400">Format</dt><dd className="text-slate-200">{match?.format ?? "T20"} · {match?.oversLimit ?? 20} overs per innings</dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="text-slate-400">Teams</dt><dd className="text-right text-slate-200">{match?.teamA ?? "—"} · {match?.teamB ?? "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="text-slate-400">Match state</dt><dd className="text-slate-200">{match?.status ?? "Unavailable"}</dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="text-slate-400">Cycle</dt><dd className="tabular-nums text-slate-200">{match?.cycle ?? "—"}</dd>
                    </div>
                  </dl>
                  {match?.result && (
                    <p className="mt-3 rounded-xl bg-pitch-950 p-3 text-sm font-semibold text-turf-400">
                      {match.result}
                    </p>
                  )}
                  {match?.playerOfMatch && (
                    <p className="mt-2 text-xs text-slate-300">
                      Player of the match: <strong className="text-white">{match.playerOfMatch}</strong>
                    </p>
                  )}
                </div>
                <EmptyState
                  title="Additional match details"
                  detail={[
                    match?.venue ? `Venue: ${match.venue}.` : "Venue is not available.",
                    "Toss, match officials, squads, and playing XIs are not stored by the current backend.",
                  ].join(" ")}
                />
              </section>
            )}
          </section>
        )}
      </main>

      <BottomNavigation
        active={activeSection}
        onSelect={selectMainSection}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
