"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { MatchInfo, SeriesInfo } from "@/lib/types";

interface TeamInfo {
  id: string;
  name: string;
  shortName: string | null;
  _count?: { players: number };
}

interface PlayerInfo {
  id: string;
  name: string;
  role: string | null;
  teamId: string | null;
  team: { id: string; name: string } | null;
}

interface UserInfo {
  id: string;
  name: string;
  email: string;
  role: "fan" | "admin";
  suspendedAt: string | null;
  chatMutedUntil: string | null;
  chatBannedAt: string | null;
}

interface AdminOverview {
  users: number;
  activeMatches: number;
  websocketClients: number;
  chatMessagesPerMinute: number;
  predictions: number;
  simulator: { status: "running" | "paused" | "stopped"; intervalMs: number };
}

interface AdminSettings {
  simulatorStatus: "running" | "paused" | "stopped";
  simulatorIntervalMs: number;
  aiCommentaryEnabled: boolean;
  askMatchEnabled: boolean;
  aiModerationEnabled: boolean;
  announcement: string | null;
}

interface ModerationFlag {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  reason: string;
  source: string;
  createdAt: string;
  match: { id: string; title: string };
}

interface AdminChatMessage {
  id: string;
  matchId: string;
  userName: string;
  text: string;
  createdAt: string;
}

interface AdminPrediction {
  id: string;
  user: { id: string; name: string; email: string };
  innings: number;
  overNumber: number;
  bucket: string;
  actualRuns: number | null;
  pointsAwarded: number | null;
}

interface AdminLeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  predictionsCount: number;
  correctPredictions: number;
  accuracy: number;
}

interface AuditEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
  admin: { name: string; email: string };
}

type AdminTab =
  | "overview"
  | "matches"
  | "series"
  | "scoring"
  | "teams-players"
  | "chat"
  | "users"
  | "predictions"
  | "ai"
  | "announcement"
  | "audit";

const TABS: Array<{ id: AdminTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "matches", label: "Matches" },
  { id: "series", label: "Series" },
  { id: "scoring", label: "Scoring" },
  { id: "teams-players", label: "Teams & players" },
  { id: "chat", label: "Moderation" },
  { id: "users", label: "Users" },
  { id: "predictions", label: "Predictions" },
  { id: "ai", label: "AI controls" },
  { id: "announcement", label: "Announcement" },
  { id: "audit", label: "Audit log" },
];

function isAdminTab(value: string | null): value is AdminTab {
  return value !== null && TABS.some((item) => item.id === value);
}

function nullableDate(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string" || !value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export default function AdminClient() {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [series, setSeries] = useState<SeriesInfo[]>([]);
  const [matches, setMatches] = useState<MatchInfo[]>([]);
  const [teams, setTeams] = useState<TeamInfo[]>([]);
  const [players, setPlayers] = useState<PlayerInfo[]>([]);
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [messages, setMessages] = useState<AdminChatMessage[]>([]);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [flags, setFlags] = useState<ModerationFlag[]>([]);
  const [leaderboard, setLeaderboard] = useState<AdminLeaderboardEntry[]>([]);
  const [predictionRows, setPredictionRows] = useState<AdminPrediction[]>([]);
  const [simulatorInterval, setSimulatorInterval] = useState(40_000);
  const [userSearch, setUserSearch] = useState("");
  const [announcementDraft, setAnnouncementDraft] = useState("");
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const requestedTab = new URLSearchParams(window.location.search).get("tab");
    if (isAdminTab(requestedTab)) setTab(requestedTab);
  }, []);

  const loadData = useCallback(async () => {
    const [
      seriesResult,
      matchesResult,
      teamsResult,
      playersResult,
      usersResult,
      auditResult,
      overviewResult,
      settingsResult,
      flagsResult,
    ] =
      await Promise.all([
        api.getSeries(),
        api.getMatches(),
        api.adminRequest<{ teams: TeamInfo[] }>("teams"),
        api.adminRequest<{ players: PlayerInfo[] }>("players"),
        api.adminRequest<{ users: UserInfo[] }>("users"),
        api.adminRequest<{ entries: AuditEntry[] }>("audit-log"),
        api.adminRequest<AdminOverview>("dashboard"),
        api.adminRequest<{ settings: AdminSettings }>("settings"),
        api.adminRequest<{ flags: ModerationFlag[] }>("moderation-flags"),
      ]);
    setSeries(seriesResult.series);
    setMatches(matchesResult.matches);
    setTeams(teamsResult.teams);
    setPlayers(playersResult.players);
    setUsers(usersResult.users);
    setAuditEntries(auditResult.entries);
    setOverview(overviewResult);
    setSettings(settingsResult.settings);
    setSimulatorInterval(settingsResult.settings.simulatorIntervalMs);
    setAnnouncementDraft(settingsResult.settings.announcement ?? "");
    setFlags(flagsResult.flags);
    setSelectedMatchId((current) => current || matchesResult.matches[0]?.id || "");
  }, []);

  const loadPredictions = useCallback(async () => {
    if (!selectedMatchId) {
      setLeaderboard([]);
      setPredictionRows([]);
      return;
    }
    try {
      const result = await api.adminRequest<{
        leaderboard: AdminLeaderboardEntry[];
        predictions: AdminPrediction[];
      }>(`matches/${encodeURIComponent(selectedMatchId)}/predictions`);
      setLeaderboard(result.leaderboard);
      setPredictionRows(result.predictions);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not load predictions.");
    }
  }, [selectedMatchId]);

  useEffect(() => {
    let active = true;
    loadData().catch(() => {
      if (active) setError("Could not load admin data. Check your admin session and try again.");
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  useEffect(() => {
    if (tab === "predictions") void loadPredictions();
  }, [loadPredictions, tab]);

  useEffect(() => {
    let active = true;
    const refreshOverview = async () => {
      try {
        const current = await api.adminRequest<AdminOverview>("dashboard");
        if (active) setOverview(current);
      } catch (failure) {
        if (active) {
          setError(failure instanceof ApiError ? failure.message : "Could not refresh admin metrics.");
        }
      }
    };
    const timer = window.setInterval(() => void refreshOverview(), 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const runAction = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await action();
      await loadData();
      setFeedback(success);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "The admin action failed.");
    } finally {
      setBusy(false);
    }
  };

  const submitSeries = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await runAction(
      () => api.adminRequest("series", {
        method: "POST",
        body: JSON.stringify({
          name: data.get("name"),
          season: data.get("season") || null,
          format: data.get("format"),
          startDate: nullableDate(data.get("startDate")),
          endDate: nullableDate(data.get("endDate")),
          status: data.get("status"),
          teams: String(data.get("teams") ?? "").split(",").map((team) => team.trim()).filter(Boolean),
        }),
      }),
      "Series created.",
    );
    form.reset();
  };

  const submitMatch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await runAction(
      () => api.adminRequest("matches", {
        method: "POST",
        body: JSON.stringify({
          seriesId: data.get("seriesId") || null,
          teamA: data.get("teamA"),
          teamB: data.get("teamB"),
          venue: data.get("venue") || null,
          startTime: nullableDate(data.get("startTime")),
          format: data.get("format"),
          status: data.get("status"),
        }),
      }),
      "Match created.",
    );
    form.reset();
  };

  const submitBall = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedMatchId) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    await runAction(
      () => api.adminRequest(`matches/${encodeURIComponent(selectedMatchId)}/balls`, {
        method: "POST",
        body: JSON.stringify({
          batter: data.get("batter"),
          bowler: data.get("bowler"),
          runsBatter: Number(data.get("runsBatter")),
          runsExtras: Number(data.get("runsExtras")),
          extraType: data.get("extraType"),
          isWicket: data.get("isWicket") === "on",
          wicketType: data.get("wicketType") || null,
        }),
      }),
      "Delivery added.",
    );
    form.reset();
  };

  const submitTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await runAction(
      () => api.adminRequest("teams", {
        method: "POST",
        body: JSON.stringify({ name: data.get("name"), shortName: data.get("shortName") || null }),
      }),
      "Team created.",
    );
    form.reset();
  };

  const submitPlayer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await runAction(
      () => api.adminRequest("players", {
        method: "POST",
        body: JSON.stringify({ name: data.get("name"), role: data.get("role") || null, teamId: data.get("teamId") || null }),
      }),
      "Player created.",
    );
    form.reset();
  };

  const updateSettings = (update: Partial<AdminSettings>, success: string) =>
    runAction(
      () => api.adminRequest("settings", {
        method: "PATCH",
        body: JSON.stringify(update),
      }),
      success,
    );

  const moderateFlag = (
    flag: ModerationFlag,
    action: "dismiss" | "delete" | "mute" | "ban",
  ) => {
    const destructive = action !== "dismiss";
    if (destructive && !window.confirm(`${action === "delete" ? "Delete" : action} ${flag.userName}'s flagged message?`)) {
      return;
    }
    void runAction(
      () => api.adminRequest(`moderation-flags/${encodeURIComponent(flag.id)}/action`, {
        method: "POST",
        body: JSON.stringify({ action }),
      }),
      action === "dismiss" ? "Flag dismissed." : `Flagged message ${action} action applied.`,
    );
  };

  const removeWithConfirmation = (
    label: string,
    action: () => Promise<unknown>,
  ) => {
    if (window.confirm(`Delete ${label}? This action cannot be undone.`)) {
      void runAction(action, `${label} deleted.`);
    }
  };

  const filteredUsers = users.filter((item) =>
    `${item.name} ${item.email}`.toLowerCase().includes(userSearch.trim().toLowerCase()),
  );

  return (
    <main className="classic-app min-h-screen px-3 py-5 pb-10 sm:px-5">
      <div className="mx-auto max-w-5xl space-y-5">
        <header className="flex items-start justify-between gap-3">
          <div>
            <a href="/" className="text-xs font-semibold text-turf-400 underline underline-offset-4">← Krikbuzz</a>
            <h1 className="mt-2 text-2xl font-bold text-white">Admin console</h1>
            <p className="mt-1 text-xs text-slate-400">Changes are server-authorized and recorded in the audit log.</p>
          </div>
        </header>

        {error && <p role="alert" className="rounded-xl border border-pitch-700 bg-pitch-900 px-4 py-3 text-sm text-slate-200">{error}</p>}
        {feedback && <p role="status" className="rounded-xl border border-pitch-700 bg-pitch-900 px-4 py-3 text-sm text-slate-200">{feedback}</p>}

        <nav aria-label="Admin sections" className="flex gap-2 overflow-x-auto pb-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-10 shrink-0 rounded-full border px-4 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400 ${
                tab === item.id ? "border-amber-500 bg-amber-500 text-black" : "border-pitch-700 bg-pitch-900 text-slate-300"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {tab === "overview" && (
          <section className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <article className="rounded-xl border border-pitch-800 bg-pitch-900 p-3"><p className="text-xs text-slate-400">Users</p><p className="mt-1 text-2xl font-semibold text-white">{overview?.users ?? "—"}</p></article>
              <article className="rounded-xl border border-pitch-800 bg-pitch-900 p-3"><p className="text-xs text-slate-400">Active matches</p><p className="mt-1 text-2xl font-semibold text-white">{overview?.activeMatches ?? "—"}</p></article>
              <article className="rounded-xl border border-pitch-800 bg-pitch-900 p-3"><p className="text-xs text-slate-400">WebSocket clients</p><p className="mt-1 text-2xl font-semibold text-white">{overview?.websocketClients ?? "—"}</p></article>
              <article className="rounded-xl border border-pitch-800 bg-pitch-900 p-3"><p className="text-xs text-slate-400">Chat / minute</p><p className="mt-1 text-2xl font-semibold text-white">{overview?.chatMessagesPerMinute ?? "—"}</p></article>
              <article className="rounded-xl border border-pitch-800 bg-pitch-900 p-3"><p className="text-xs text-slate-400">Predictions</p><p className="mt-1 text-2xl font-semibold text-white">{overview?.predictions ?? "—"}</p></article>
              <article className="rounded-xl border border-pitch-800 bg-pitch-900 p-3"><p className="text-xs text-slate-400">Simulator</p><p className="mt-1 text-sm font-semibold capitalize text-turf-400">{overview?.simulator.status ?? "Loading"}</p></article>
            </div>
            <p className="text-xs text-slate-400">Live service metrics refresh when this console reloads or after an admin action.</p>
          </section>
        )}

        {tab === "series" && (
          <section className="space-y-4">
            <form onSubmit={(event) => void submitSeries(event)} className="grid gap-3 rounded-2xl border border-pitch-800 bg-pitch-900 p-4 sm:grid-cols-2">
              <h2 className="text-sm font-bold text-white sm:col-span-2">Create series</h2>
              <input name="name" required maxLength={120} placeholder="Series name" aria-label="Series name" className="admin-input" />
              <input name="season" maxLength={40} placeholder="Season" aria-label="Season" className="admin-input" />
              <select name="format" aria-label="Series format" className="admin-input"><option>T20</option><option>ODI</option><option>Test</option></select>
              <select name="status" aria-label="Series status" className="admin-input"><option value="upcoming">Upcoming</option><option value="live">Live</option><option value="completed">Completed</option></select>
              <input name="startDate" type="date" aria-label="Series start date" className="admin-input" />
              <input name="endDate" type="date" aria-label="Series end date" className="admin-input" />
              <input name="teams" placeholder="Teams, separated by commas" aria-label="Series teams" className="admin-input sm:col-span-2" />
              <button disabled={busy} className="admin-primary sm:col-span-2">Create series</button>
            </form>
            <div className="space-y-2">
              {series.map((item) => (
                <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-pitch-800 bg-pitch-900 p-3">
                  <div><p className="text-sm font-semibold text-white">{item.name}</p><p className="text-xs text-slate-400">{item.format} · {item.status} · {item.matches.length} matches</p></div>
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} onClick={() => {
                      const name = window.prompt("Series name", item.name)?.trim();
                      if (name && name !== item.name) void runAction(() => api.adminRequest(`series/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify({ name }) }), "Series updated.");
                    }} className="admin-secondary">Edit</button>
                    <button type="button" disabled={busy} onClick={() => removeWithConfirmation(item.name, () => api.adminRequest(`series/${encodeURIComponent(item.id)}`, { method: "DELETE" }))} className="admin-danger">Delete</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {tab === "matches" && (
          <section className="space-y-4">
            <section className="space-y-3 rounded-xl border border-pitch-800 bg-pitch-900 p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-white">Match control room</h2>
                  <p className="mt-1 text-xs text-slate-400">Simulator: {settings?.simulatorStatus ?? "loading"} · random 30–{simulatorInterval / 1000}s</p>
                </div>
              </div>
              <label className="block text-xs text-slate-300">
                Maximum ball interval · 30–40 seconds
                <input
                  type="range"
                  min={30_000}
                  max={40_000}
                  step={1_000}
                  value={simulatorInterval}
                  onChange={(event) => setSimulatorInterval(Number(event.target.value))}
                  className="mt-2 w-full accent-amber-500"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => void updateSettings({ simulatorIntervalMs: simulatorInterval }, "Ball interval updated.")} className="admin-secondary">Save speed</button>
                {(["start", "pause", "stop"] as const).map((action) => (
                  <button
                    key={action}
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction(
                      () => api.adminRequest(`simulator/${action}`, { method: "POST" }),
                      `Simulator ${action === "start" ? "started" : action === "pause" ? "paused" : "stopped"}.`,
                    )}
                    className="admin-secondary capitalize"
                  >
                    {action}
                  </button>
                ))}
              </div>
            </section>
            <form onSubmit={(event) => void submitMatch(event)} className="grid gap-3 rounded-2xl border border-pitch-800 bg-pitch-900 p-4 sm:grid-cols-2">
              <h2 className="text-sm font-bold text-white sm:col-span-2">Create match</h2>
              <input name="teamA" required placeholder="Team A" aria-label="Team A" className="admin-input" />
              <input name="teamB" required placeholder="Team B" aria-label="Team B" className="admin-input" />
              <select name="seriesId" aria-label="Series" className="admin-input"><option value="">No series</option>{series.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
              <input name="venue" placeholder="Venue" aria-label="Venue" className="admin-input" />
              <input name="startTime" type="datetime-local" aria-label="Start time" className="admin-input" />
              <select name="format" aria-label="Match format" className="admin-input"><option>T20</option><option>ODI</option><option>Test</option></select>
              <select name="status" aria-label="Match status" className="admin-input"><option value="upcoming">Upcoming</option><option value="live">Live</option></select>
              <button disabled={busy} className="admin-primary sm:col-span-2">Create match</button>
            </form>
            <div className="space-y-2">
              {matches.map((item) => (
                <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-pitch-800 bg-pitch-900 p-3">
                  <div><p className="text-sm font-semibold text-white">{item.teamA} vs {item.teamB}</p><p className="text-xs text-slate-400">{item.venue ?? "Venue not set"} · {item.format ?? "T20"}</p></div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select aria-label={`Status for ${item.title}`} value={item.status} disabled={busy} onChange={(event) => {
                      const status = event.target.value;
                      const result = status === "completed" ? window.prompt("Result text")?.trim() : undefined;
                      if (status === "completed" && !result) {
                        event.currentTarget.value = item.status;
                        setError("Result text is required to complete a match.");
                        return;
                      }
                      void runAction(() => api.adminRequest(`matches/${encodeURIComponent(item.id)}`, {
                        method: "PATCH",
                        body: JSON.stringify({ status, ...(result ? { result } : {}) }),
                      }), "Match status updated.");
                    }} className="admin-input min-h-9">
                      <option value="upcoming">Upcoming</option><option value="live">Live</option><option value="completed">Completed</option>
                    </select>
                    <button type="button" disabled={busy} onClick={() => {
                      const title = window.prompt("Match title", item.title)?.trim();
                      if (title && title !== item.title) void runAction(() => api.adminRequest(`matches/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify({ title }) }), "Match updated.");
                    }} className="admin-secondary">Edit</button>
                    <button type="button" disabled={busy} onClick={() => removeWithConfirmation(`${item.teamA} vs ${item.teamB}`, () => api.adminRequest(`matches/${encodeURIComponent(item.id)}`, { method: "DELETE" }))} className="admin-danger">Delete</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {tab === "scoring" && (
          <section className="space-y-4 rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
            <h2 className="text-sm font-bold text-white">Score a delivery</h2>
            <label className="block text-xs text-slate-300">Match
              <select value={selectedMatchId} onChange={(event) => setSelectedMatchId(event.target.value)} className="admin-input mt-1 w-full">
                {matches.map((item) => <option key={item.id} value={item.id}>{item.teamA} vs {item.teamB} · {item.status}</option>)}
              </select>
            </label>
            <form onSubmit={(event) => void submitBall(event)} className="grid gap-3 sm:grid-cols-2">
              <input name="batter" required placeholder="Batter" aria-label="Batter" className="admin-input" />
              <input name="bowler" required placeholder="Bowler" aria-label="Bowler" className="admin-input" />
              <input name="runsBatter" type="number" min="0" max="6" defaultValue="0" aria-label="Batter runs" className="admin-input" />
              <input name="runsExtras" type="number" min="0" max="5" defaultValue="0" aria-label="Extra runs" className="admin-input" />
              <select name="extraType" aria-label="Extra type" className="admin-input"><option value="none">No extra</option><option value="wide">Wide</option><option value="noball">No ball</option><option value="bye">Bye</option><option value="legbye">Leg bye</option></select>
              <input name="wicketType" placeholder="Wicket type (optional)" aria-label="Wicket type" className="admin-input" />
              <label className="flex items-center gap-2 text-xs text-slate-300"><input name="isWicket" type="checkbox" /> Wicket</label>
              <button disabled={busy || !selectedMatchId} className="admin-primary">Add ball</button>
            </form>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || !selectedMatchId} onClick={() => void runAction(() => api.adminRequest(`matches/${encodeURIComponent(selectedMatchId)}/undo-last-ball`, { method: "POST" }), "Last delivery undone.")} className="admin-secondary">Undo last ball</button>
              <button type="button" disabled={busy || !selectedMatchId} onClick={() => {
                if (window.confirm("Complete the current innings?")) {
                  void runAction(() => api.adminRequest(`matches/${encodeURIComponent(selectedMatchId)}/complete`, { method: "POST", body: JSON.stringify({ inningsOnly: true }) }), "Innings completed.");
                }
              }} className="admin-secondary">Complete innings</button>
              <button type="button" disabled={busy || !selectedMatchId} onClick={() => {
                const result = window.prompt("Result text")?.trim();
                if (!result) {
                  setError("Result text is required to complete a match.");
                  return;
                }
                if (window.confirm("Complete this match?")) void runAction(() => api.adminRequest(`matches/${encodeURIComponent(selectedMatchId)}/complete`, { method: "POST", body: JSON.stringify({ result }) }), "Match completed.");
              }} className="admin-danger">Complete match</button>
            </div>
          </section>
        )}

        {tab === "teams-players" && (
          <section className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
              <h2 className="text-sm font-bold text-white">Teams</h2>
              <form onSubmit={(event) => void submitTeam(event)} className="grid gap-2">
                <input name="name" required placeholder="Team name" aria-label="Team name" className="admin-input" />
                <input name="shortName" maxLength={12} placeholder="Short name" aria-label="Team short name" className="admin-input" />
                <button disabled={busy} className="admin-primary">Add team</button>
              </form>
              {teams.map((team) => <div key={team.id} className="flex items-center justify-between gap-2 border-t border-pitch-800 pt-2 text-xs"><span className="text-slate-200">{team.name} · {team._count?.players ?? 0} players</span><div className="flex gap-2"><button type="button" disabled={busy} onClick={() => {
                const name = window.prompt("Team name", team.name)?.trim();
                if (name && name !== team.name) void runAction(() => api.adminRequest(`teams/${encodeURIComponent(team.id)}`, { method: "PATCH", body: JSON.stringify({ name }) }), "Team updated.");
              }} className="admin-secondary">Edit</button><button type="button" disabled={busy} onClick={() => removeWithConfirmation(team.name, () => api.adminRequest(`teams/${encodeURIComponent(team.id)}`, { method: "DELETE" }))} className="admin-danger">Delete</button></div></div>)}
            </div>
            <div className="space-y-3 rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
              <h2 className="text-sm font-bold text-white">Players</h2>
              <form onSubmit={(event) => void submitPlayer(event)} className="grid gap-2">
                <input name="name" required placeholder="Player name" aria-label="Player name" className="admin-input" />
                <input name="role" placeholder="Role" aria-label="Player role" className="admin-input" />
                <select name="teamId" aria-label="Player team" className="admin-input"><option value="">No team</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select>
                <button disabled={busy} className="admin-primary">Add player</button>
              </form>
              {players.map((player) => <div key={player.id} className="flex items-center justify-between gap-2 border-t border-pitch-800 pt-2 text-xs"><span className="text-slate-200">{player.name} · {player.team?.name ?? "No team"}</span><div className="flex gap-2"><button type="button" disabled={busy} onClick={() => {
                const name = window.prompt("Player name", player.name)?.trim();
                if (name && name !== player.name) void runAction(() => api.adminRequest(`players/${encodeURIComponent(player.id)}`, { method: "PATCH", body: JSON.stringify({ name }) }), "Player updated.");
              }} className="admin-secondary">Edit</button><button type="button" disabled={busy} onClick={() => removeWithConfirmation(player.name, () => api.adminRequest(`players/${encodeURIComponent(player.id)}`, { method: "DELETE" }))} className="admin-danger">Delete</button></div></div>)}
            </div>
          </section>
        )}

        {tab === "chat" && (
          <section className="space-y-4 rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
            <div>
              <h2 className="text-sm font-bold text-white">Flagged message queue</h2>
              <p className="mt-1 text-xs text-slate-400">Messages blocked by local rules or AI moderation.</p>
            </div>
            {flags.map((flag) => (
              <article key={flag.id} className="space-y-2 border-t border-pitch-800 pt-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-turf-400">{flag.userName} · {flag.match.title}</p>
                    <p className="mt-1 break-words text-sm text-slate-200">{flag.text}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{flag.reason} · {flag.source}</p>
                  </div>
                  <time className="shrink-0 text-[10px] text-slate-500" dateTime={flag.createdAt}>{new Date(flag.createdAt).toLocaleTimeString()}</time>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => moderateFlag(flag, "dismiss")} className="admin-secondary">Dismiss</button>
                  <button type="button" disabled={busy} onClick={() => moderateFlag(flag, "delete")} className="admin-danger">Delete</button>
                  <button type="button" disabled={busy} onClick={() => moderateFlag(flag, "mute")} className="admin-secondary">Mute 1 hour</button>
                  <button type="button" disabled={busy} onClick={() => moderateFlag(flag, "ban")} className="admin-danger">Ban from chat</button>
                </div>
              </article>
            ))}
            {!flags.length && <p className="text-xs text-slate-400">No unresolved moderation flags.</p>}
            <div className="border-t border-pitch-800 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">Recent fan chat</h2>
              <button type="button" disabled={busy} onClick={() => void api.adminRequest<{ messages: AdminChatMessage[] }>("chat").then((result) => setMessages(result.messages)).catch(() => setError("Could not load chat messages."))} className="admin-secondary">Load messages</button>
            </div>
            {messages.map((message) => (
              <article key={message.id} className="flex items-start justify-between gap-3 border-t border-pitch-800 pt-3">
                <div><p className="text-xs font-semibold text-turf-400">{message.userName}</p><p className="text-sm text-slate-200">{message.text}</p></div>
                <button type="button" disabled={busy} onClick={() => removeWithConfirmation("chat message", () => api.adminRequest(`chat/${encodeURIComponent(message.id)}`, { method: "DELETE" }))} className="admin-danger">Delete</button>
              </article>
            ))}
            {!messages.length && <p className="text-xs text-slate-400">Load messages to moderate chat.</p>}
            </div>
          </section>
        )}

        {tab === "users" && (
          <section className="space-y-2 rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
            <h2 className="mb-3 text-sm font-bold text-white">Users and roles</h2>
            <input type="search" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} placeholder="Search name or email" aria-label="Search users" className="admin-input mb-2" />
            {filteredUsers.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-pitch-800 py-3">
                <div><p className="text-sm font-semibold text-white">{item.name} {item.suspendedAt ? <span className="text-xs text-slate-400">(suspended)</span> : ""}</p><p className="text-xs text-slate-400">{item.email}</p></div>
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label={`Role for ${item.email}`} value={item.role} disabled={busy} onChange={(event) => void runAction(() => api.adminRequest(`users/${encodeURIComponent(item.id)}/role`, { method: "PATCH", body: JSON.stringify({ role: event.target.value }) }), "User role updated.")} className="admin-input min-h-9 w-auto"><option value="fan">Fan</option><option value="admin">Admin</option></select>
                  <button type="button" disabled={busy} onClick={() => void runAction(() => api.adminRequest(`users/${encodeURIComponent(item.id)}/suspension`, { method: "PATCH", body: JSON.stringify({ suspended: !item.suspendedAt }) }), item.suspendedAt ? "User restored." : "User suspended.")} className="admin-secondary">{item.suspendedAt ? "Restore" : "Suspend"}</button>
                </div>
              </div>
            ))}
            {!filteredUsers.length && <p className="text-xs text-slate-400">No users match that search.</p>}
          </section>
        )}

        {tab === "predictions" && (
          <section className="space-y-3 rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
            <label className="block text-xs text-slate-300">Match
              <select value={selectedMatchId} onChange={(event) => setSelectedMatchId(event.target.value)} className="admin-input mt-1">
                {matches.map((item) => <option key={item.id} value={item.id}>{item.teamA} vs {item.teamB}</option>)}
              </select>
            </label>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-white">Leaderboard</h2>
              <button type="button" disabled={busy || !selectedMatchId} onClick={() => {
                if (window.confirm("Reset all predictions and scores for this match?")) {
                  void runAction(() => api.adminRequest(`matches/${encodeURIComponent(selectedMatchId)}/predictions/reset`, { method: "POST" }), "Leaderboard reset.");
                }
              }} className="admin-danger">Reset leaderboard</button>
            </div>
            {leaderboard.map((entry, index) => (
              <article key={entry.userId} className="flex justify-between gap-3 border-t border-pitch-800 py-2 text-xs">
                <span className="text-slate-200">{index + 1}. {entry.name}</span>
                <span className="tabular-nums text-slate-300">{entry.points} pts · {entry.accuracy}%</span>
              </article>
            ))}
            <h3 className="pt-2 text-xs font-semibold text-slate-300">Recent predictions</h3>
            {predictionRows.slice(0, 20).map((prediction) => (
              <div key={prediction.id} className="flex justify-between gap-3 border-t border-pitch-800 py-2 text-[11px]">
                <span className="text-slate-300">{prediction.user.name} · Innings {prediction.innings}, over {prediction.overNumber}: {prediction.bucket}</span>
                <span className="text-slate-400">{prediction.pointsAwarded === null ? "Pending" : `${prediction.pointsAwarded} pts`}</span>
              </div>
            ))}
            {!predictionRows.length && <p className="text-xs text-slate-400">No predictions have been placed.</p>}
          </section>
        )}

        {tab === "ai" && settings && (
          <section className="space-y-3 rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
            <h2 className="text-sm font-bold text-white">AI controls</h2>
            {([
              ["aiCommentaryEnabled", "AI commentary", "Generate one-line commentary after each ball."],
              ["askMatchEnabled", "Ask the match", "Allow fans to ask questions grounded in match data."],
              ["aiModerationEnabled", "AI moderation", "Use provider moderation in addition to local rules."],
            ] as const).map(([key, label, detail]) => (
              <label key={key} className="flex items-start justify-between gap-4 border-t border-pitch-800 py-3">
                <span><span className="block text-sm font-medium text-slate-200">{label}</span><span className="mt-1 block text-xs text-slate-400">{detail}</span></span>
                <input type="checkbox" checked={settings[key]} disabled={busy} onChange={(event) => void updateSettings({ [key]: event.target.checked }, `${label} setting updated.`)} className="mt-1 h-4 w-4 accent-amber-500" />
              </label>
            ))}
            <p className="text-xs text-slate-400">Local chat safety rules remain enabled if AI moderation is turned off.</p>
          </section>
        )}

        {tab === "announcement" && (
          <section className="space-y-3 rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
            <h2 className="text-sm font-bold text-white">Fan announcement</h2>
            <p className="text-xs text-slate-400">Shown as a compact banner on the fan app.</p>
            <textarea value={announcementDraft} onChange={(event) => setAnnouncementDraft(event.target.value)} maxLength={500} rows={4} aria-label="Announcement text" placeholder="Write an announcement for all fans" className="admin-input" />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => void updateSettings({ announcement: announcementDraft.trim() || null }, "Announcement published.")} className="admin-primary">Publish</button>
              <button type="button" disabled={busy} onClick={() => {
                setAnnouncementDraft("");
                void updateSettings({ announcement: null }, "Announcement cleared.");
              }} className="admin-secondary">Clear banner</button>
            </div>
          </section>
        )}

        {tab === "audit" && (
          <section className="space-y-2 rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
            <h2 className="mb-3 text-sm font-bold text-white">Recent admin actions</h2>
            {auditEntries.map((entry) => (
              <div key={entry.id} className="border-t border-pitch-800 py-3">
                <p className="text-xs font-semibold text-white">{entry.action} · {entry.entity}{entry.entityId ? ` · ${entry.entityId}` : ""}</p>
                <p className="text-[11px] text-slate-400">{entry.admin.name} · {new Date(entry.createdAt).toLocaleString("en-IN")}</p>
              </div>
            ))}
            {!auditEntries.length && <p className="text-xs text-slate-400">No admin actions have been recorded.</p>}
          </section>
        )}
      </div>
      <style jsx>{`
        .admin-input { min-height: 2.5rem; width: 100%; border: 1px solid var(--border-strong); border-radius: .65rem; background: var(--page-bg); padding: .5rem .75rem; color: var(--text-primary); font-size: .875rem; }
        .admin-input::placeholder { color: var(--text-muted); }
        .admin-primary { min-height: 2.5rem; border-radius: .65rem; background: var(--primary); padding: .5rem .875rem; color: var(--on-primary); font-size: .875rem; font-weight: 700; }
        .admin-secondary { min-height: 2.25rem; border: 1px solid var(--border-strong); border-radius: .65rem; padding: .4rem .8rem; color: var(--text-secondary); font-size: .75rem; font-weight: 600; }
        .admin-danger { min-height: 2.25rem; border: 1px solid var(--border-strong); border-radius: .65rem; padding: .4rem .8rem; color: var(--danger); font-size: .75rem; font-weight: 600; }
        .admin-input:focus, .admin-primary:focus-visible, .admin-secondary:focus-visible, .admin-danger:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
        button:disabled { opacity: .55; }
      `}</style>
    </main>
  );
}
