import { ExtraType } from "@prisma/client";
import { ScoreboardSummary } from "../services/scoreboard";

export interface BallWsEvent {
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
  striker: string;
  nonStriker: string;
  currentBowler: string;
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

export interface CommentaryPatchEvent {
  type: "commentary";
  matchId: string;
  seq: number;
  commentary: string;
}

export interface LeaderboardWsEvent {
  type: "leaderboard";
  matchId: string;
  leaderboard: Array<{
    userId: string;
    name: string;
    points: number;
    predictionsCount: number;
  }>;
}

export interface ChatWsEvent {
  type: "chat";
  matchId: string;
  message: {
    id: string;
    userId: string;
    userName: string;
    text: string;
    createdAt: string;
  };
}

export type MatchWsEvent =
  | BallWsEvent
  | CommentaryPatchEvent
  | LeaderboardWsEvent
  | ChatWsEvent;
