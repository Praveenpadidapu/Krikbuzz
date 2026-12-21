import { prisma } from "../lib/prisma";
import { wsHub } from "../ws/hub";
import { onOverCompleted } from "./ballWriter";

export const PREDICTION_BUCKETS = ["0-5", "6-10", "11+"] as const;
export type PredictionBucket = (typeof PREDICTION_BUCKETS)[number];

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  predictionsCount: number;
}

/**
 * Maps total runs scored in an over to its prediction bucket.
 */
export function runsToBucket(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

/**
 * Scores a prediction against actual over runs:
 * - Exact bucket match: 10 points
 * - Adjacent bucket match: 3 points
 * - Opposite bucket: 0 points
 */
export function scorePrediction(
  predicted: PredictionBucket,
  actualRuns: number,
): number {
  const actualBucket = runsToBucket(actualRuns);
  if (predicted === actualBucket) return 10;

  const predictedIndex = PREDICTION_BUCKETS.indexOf(predicted);
  const actualIndex = PREDICTION_BUCKETS.indexOf(actualBucket);

  if (Math.abs(predictedIndex - actualIndex) === 1) return 3;
  return 0;
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const grouped = await prisma.prediction.groupBy({
    by: ["userId"],
    where: {
      matchId,
      scoredAt: { not: null },
    },
    _sum: { pointsAwarded: true },
    _count: { id: true },
  });

  if (grouped.length === 0) return [];

  const users = await prisma.user.findMany({
    where: { id: { in: grouped.map((g) => g.userId) } },
    select: { id: true, name: true },
  });
  const nameById = new Map(users.map((u) => [u.id, u.name]));

  return grouped
    .map((row) => ({
      userId: row.userId,
      name: nameById.get(row.userId) ?? "Fan",
      points: row._sum.pointsAwarded ?? 0,
      predictionsCount: row._count.id,
    }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
}

/**
 * Scores all unscored predictions for a completed over and broadcasts the updated leaderboard.
 */
export async function scoreOverPredictions(
  matchId: string,
  innings: number,
  overNumber: number,
): Promise<number> {
  const pending = await prisma.prediction.findMany({
    where: {
      matchId,
      innings,
      overNumber,
      scoredAt: null,
    },
  });

  if (pending.length === 0) return 0;

  const sumResult = await prisma.ball.aggregate({
    where: {
      matchId,
      innings,
      overNumber,
    },
    _sum: { totalRuns: true },
  });

  const actualRuns = sumResult._sum.totalRuns ?? 0;
  const now = new Date();

  await prisma.$transaction(
    pending.map((prediction) =>
      prisma.prediction.update({
        where: { id: prediction.id },
        data: {
          actualRuns,
          pointsAwarded: scorePrediction(
            prediction.bucket as PredictionBucket,
            actualRuns,
          ),
          scoredAt: now,
        },
      }),
    ),
  );

  const leaderboard = await getLeaderboard(matchId);
  wsHub.broadcastEvent({
    type: "leaderboard",
    matchId,
    leaderboard,
  });

  return pending.length;
}

let hookRegistered = false;

export function registerPredictionScoringHook(): void {
  if (hookRegistered) return;
  hookRegistered = true;

  onOverCompleted(async ({ matchId, innings, overNumber }) => {
    await scoreOverPredictions(matchId, innings, overNumber);
  });
}
