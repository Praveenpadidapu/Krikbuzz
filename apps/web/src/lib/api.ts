import {
  AuthUser,
  BallItem,
  ChatMessageItem,
  LeaderboardEntry,
  MatchScorecard,
  MatchInfo,
  PredictionBucket,
  PredictionItem,
  SeriesInfo,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:4000";

export const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL?.replace(/\/$/, "") ||
  API_BASE.replace(/^http/, "ws");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export const api = {
  getDashboard: () => request<{
    generatedAt: string;
    counts: { liveNow: number; today: number; upcoming: number; completed: number; activeSeries: number };
    liveMatch: { id: string; title: string; teamA: string; teamB: string } | null;
    favorites: number | null;
    predictions: { points: number; rank: number | null; accuracy: number } | null;
    topPerformer: { name: string; runs: number } | null;
    runsByOver: Array<{ over: number; runs: number; wickets: number }>;
    recentActivity: Array<{ id: string; at: string; matchId: string; text: string }>;
    announcement: string | null;
  }>("/api/dashboard"),
  getAnnouncement: () => request<{ announcement: string | null }>("/api/announcement"),
  getMatches: () => request<{ matches: MatchInfo[] }>("/api/matches"),
  getSeries: () => request<{ series: SeriesInfo[] }>("/api/series"),
  getSeriesDetail: (seriesId: string) =>
    request<{ series: SeriesInfo }>(`/api/series/${encodeURIComponent(seriesId)}`),
  getCurrentUser: () => request<{ user: AuthUser }>("/api/auth/me"),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  getFavorites: () =>
    request<{ favorites: Array<{ match: MatchInfo }> }>("/api/favorites"),
  addFavorite: (matchId: string) =>
    request<{ favorite: { match: MatchInfo } }>("/api/favorites", {
      method: "POST",
      body: JSON.stringify({ matchId }),
    }),
  removeFavorite: (matchId: string) =>
    request<void>("/api/favorites", {
      method: "DELETE",
      body: JSON.stringify({ matchId }),
    }),
  adminRequest: <T>(path: string, options: RequestInit = {}) =>
    request<T>(`/api/admin/${path.replace(/^\/+/, "")}`, options),
  getBalls: (matchId: string, since = 0) =>
    request<{ balls: BallItem[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`,
    ),
  getScorecard: (matchId: string) =>
    request<{ scorecard: MatchScorecard }>(
      `/api/matches/${encodeURIComponent(matchId)}/scorecard`,
    ),

  signup: (payload: { email: string; password: string; name: string }) =>
    request<{ token: string; user: AuthUser }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getLeaderboard: (matchId: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${matchId}/leaderboard`,
    ),

  getMyPredictions: (matchId: string) =>
    request<{ predictions: PredictionItem[] }>(
      `/api/matches/${matchId}/predictions/me`,
    ),

  submitPrediction: (
    matchId: string,
    payload: { innings: number; over: number; bucket: PredictionBucket },
  ) =>
    request<{ prediction: PredictionItem }>(
      `/api/matches/${matchId}/predictions`,
      { method: "POST", body: JSON.stringify(payload) },
    ),

  getChatHistory: (matchId: string) =>
    request<{ messages: ChatMessageItem[] }>(`/api/matches/${matchId}/chat`),

  sendChat: (matchId: string, text: string) =>
    request<{ message: ChatMessageItem }>(
      `/api/matches/${matchId}/chat`,
      { method: "POST", body: JSON.stringify({ text }) },
    ),

  askMatch: (matchId: string, question: string) =>
    request<{ answer: string }>(`/api/matches/${matchId}/ask`, {
      method: "POST",
      body: JSON.stringify({ question }),
    }),
};
