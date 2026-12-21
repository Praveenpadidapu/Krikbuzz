export type ExtraType = "none" | "wide" | "noball" | "bye" | "legbye";
export type PredictionBucket = "0-5" | "6-10" | "11+";
export type ConnectionState = "connecting" | "live" | "reconnecting";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: "fan" | "admin";
  createdAt?: string;
}

export interface ScoreboardSummary {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
}

export interface MatchInfo {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: "live" | "completed";
  innings: number;
  oversLimit: number;
  lastSeq: number;
  cycle: number;
}

export interface BallItem {
  type: "ball";
  seq: number;
  matchId: string;
  id: string;
  innings: number;
  overNumber: number;
  ballInOver: number;
  batter: string;
  bowler: string;
  runsBatter: number;
  runsExtras: number;
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  commentary: string | null;
  scoreboard: ScoreboardSummary;
  createdAt: string;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  predictionsCount: number;
}

export interface ChatMessageItem {
  id: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface PredictionItem {
  id: string;
  matchId: string;
  userId: string;
  innings: number;
  overNumber: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  pointsAwarded: number | null;
  scoredAt: string | null;
  createdAt: string;
}
