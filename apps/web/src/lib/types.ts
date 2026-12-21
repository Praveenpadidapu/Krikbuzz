export type ExtraType = "none" | "wide" | "noball" | "bye" | "legbye";
export type PredictionBucket = "0-5" | "6-10" | "11+";
export type ConnectionState = "connecting" | "live" | "reconnecting" | "offline";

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

export interface SeriesSummary {
  id: string;
  name: string;
  season: string | null;
  format: string;
  startDate: string | null;
  endDate: string | null;
  status: "live" | "completed" | "upcoming";
  teams: string[];
}

export interface MatchInfo {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  venue?: string | null;
  startTime?: string | null;
  format?: string;
  playerOfMatch?: string | null;
  status: "live" | "completed" | "upcoming";
  series?: SeriesSummary | null;
  scheduledAt?: string | null;
  result?: string | null;
  teamAScore?: string | null;
  teamBScore?: string | null;
  liveScore?: ScoreboardSummary | null;
  innings: number;
  oversLimit: number;
  lastSeq: number;
  cycle: number;
  updatedAt?: string;
}

export interface SeriesInfo extends SeriesSummary {
  matches: MatchInfo[];
  pointsTable: PointsTableEntry[];
}

export interface PointsTableEntry {
  id: string;
  teamName: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  netRunRate: number;
}

export interface BallItem {
  type: "ball";
  seq: number;
  matchId: string;
  id: string;
  cycle: number;
  innings: number;
  overNumber: number;
  ballInOver: number;
  batter: string;
  bowler: string;
  striker?: string;
  nonStriker?: string;
  currentBowler?: string;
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
  correctPredictions: number;
  accuracy: number;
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
  cycle: number;
  innings: number;
  overNumber: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  pointsAwarded: number | null;
  scoredAt: string | null;
  createdAt: string;
}

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  dismissal: string | null;
  notOut: boolean;
}

export interface BowlerStat {
  name: string;
  wickets: number;
  maidens: number;
  runsConceded: number;
  legalBalls: number;
  overs: string;
  economy: number;
}

export interface OverSummary {
  innings: number;
  overNumber: number;
  runs: number;
  wickets: number;
}

export interface MatchFactSheet {
  matchId: string;
  title: string;
  currentInnings: number;
  totalBallsRecorded: number;
  score: string;
  runs: number;
  wickets: number;
  currentBatters: string[];
  currentBowler: string | null;
  legalBalls: number;
  overs: string;
  runRate: number;
  topBatters: BatterStat[];
  topBowlers: BowlerStat[];
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    total: number;
  };
  overSummaries: OverSummary[];
  fallOfWickets: Array<{
    seq: number;
    innings: number;
    over: string;
    batter: string;
    bowler: string;
    wicketType: string | null;
    score: string;
  }>;
  recentBalls: Array<{
    seq: number;
    over: string;
    batter: string;
    bowler: string;
    totalRuns: number;
    extraType: ExtraType;
    isWicket: boolean;
  }>;
}

export interface MatchScorecard {
  match: MatchInfo;
  innings: MatchFactSheet[];
  current: MatchFactSheet;
  target: number | null;
  runsRequired: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
}
