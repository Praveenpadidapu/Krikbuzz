import { ExtraType } from "@prisma/client";

export interface ScoreboardSummary {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
}

export interface BallPosition {
  overNumber: number;
  ballInOver: number;
  nextLegalBalls: number;
  overCompleted: boolean;
}

/**
 * Returns true if the delivery counts toward the over (legal ball).
 * Wides and no-balls add runs but do NOT count as legal balls.
 */
export function isLegalDelivery(extraType: ExtraType): boolean {
  return extraType !== ExtraType.wide && extraType !== ExtraType.noball;
}

/**
 * Formats legal ball count into standard cricket overs notation (e.g., 10 -> "1.4").
 */
export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsInCurrentOver = safeBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

/**
 * Calculates current run rate rounded to 2 decimal places.
 * Returns 0 when no legal deliveries have been bowled.
 */
export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  const rate = runs / (legalBalls / 6);
  return Number(rate.toFixed(2));
}

/**
 * Computes the over number (1-indexed), ball number inside that over (1-6+),
 * updated legal ball count, and whether this delivery completed the over.
 */
export function getNextBallPosition(
  currentLegalBalls: number,
  isLegal: boolean,
): BallPosition {
  const safeCurrent = Math.max(0, Math.floor(currentLegalBalls));
  const overNumber = Math.floor(safeCurrent / 6) + 1;
  const ballInOver = (safeCurrent % 6) + 1;
  const nextLegalBalls = isLegal ? safeCurrent + 1 : safeCurrent;
  const overCompleted = isLegal && nextLegalBalls > 0 && nextLegalBalls % 6 === 0;

  return {
    overNumber,
    ballInOver,
    nextLegalBalls,
    overCompleted,
  };
}

/**
 * Builds the canonical scoreboard summary object from cumulative inning totals.
 */
export function buildScoreboardSummary(
  runs: number,
  wickets: number,
  legalBalls: number,
): ScoreboardSummary {
  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
  };
}
