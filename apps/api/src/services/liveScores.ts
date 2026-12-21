import { MatchStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { buildScoreboardSummary, ScoreboardSummary } from "./scoreboard";

export async function getLiveScores(
  matches: Array<{ id: string; status: MatchStatus }>,
): Promise<Map<string, ScoreboardSummary>> {
  const liveMatchIds = matches
    .filter((match) => match.status === MatchStatus.live)
    .map((match) => match.id);
  if (liveMatchIds.length === 0) return new Map();

  const balls = await prisma.ball.findMany({
    where: { matchId: { in: liveMatchIds } },
    orderBy: { seq: "desc" },
    distinct: ["matchId"],
    select: {
      matchId: true,
      scoreRuns: true,
      scoreWickets: true,
      scoreLegalBalls: true,
    },
  });
  const latestByMatch = new Map<string, (typeof balls)[number]>();
  for (const ball of balls) {
    if (!latestByMatch.has(ball.matchId)) latestByMatch.set(ball.matchId, ball);
  }

  return new Map(
    [...latestByMatch.entries()].map(([matchId, ball]) => [
      matchId,
      buildScoreboardSummary(ball.scoreRuns, ball.scoreWickets, ball.scoreLegalBalls),
    ]),
  );
}

export function attachLiveScores<T extends { id: string }>(
  matches: T[],
  liveScores: Map<string, ScoreboardSummary>,
): Array<T & { liveScore: ScoreboardSummary | null }> {
  return matches.map((match) => ({
    ...match,
    liveScore: liveScores.get(match.id) ?? null,
  }));
}
