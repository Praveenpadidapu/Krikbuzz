import { MatchStatus } from "@prisma/client";
import { Router } from "express";
import { prisma } from "../lib/prisma";
import { optionalAuth } from "../middleware/auth";
import { getAppSettings } from "../services/appSettings";

export const dashboardRouter = Router();

dashboardRouter.get("/dashboard", optionalAuth, async (req, res, next) => {
  try {
    const now = new Date();
    const indiaOffsetMs = 330 * 60_000;
    const indiaDate = new Date(now.getTime() + indiaOffsetMs);
    const todayStart = new Date(
      Date.UTC(indiaDate.getUTCFullYear(), indiaDate.getUTCMonth(), indiaDate.getUTCDate()) -
        indiaOffsetMs,
    );
    const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
    const liveMatches = await prisma.match.findMany({
      where: { status: MatchStatus.live },
      orderBy: { updatedAt: "desc" },
      take: 5,
      include: { series: { select: { id: true, name: true } } },
    });
    const liveMatch = liveMatches[0] ?? null;
    const currentCycleBalls = liveMatch
      ? await prisma.ball.findMany({
          where: {
            matchId: liveMatch.id,
            cycle: liveMatch.cycle,
            innings: liveMatch.innings,
          },
          orderBy: { seq: "desc" },
          take: 120,
          select: { overNumber: true, totalRuns: true, isWicket: true },
        })
      : [];
    const [todayMatches, upcomingMatches, completedMatches, activeSeries, topScorers, recentBalls, recentResults, settings] =
      await Promise.all([
        prisma.match.count({
          where: {
            OR: [
              { startTime: { gte: todayStart, lt: tomorrowStart } },
              { startTime: null, scheduledAt: { gte: todayStart, lt: tomorrowStart } },
            ],
          },
        }),
        prisma.match.count({ where: { status: MatchStatus.upcoming } }),
        prisma.match.count({ where: { status: MatchStatus.completed } }),
        prisma.series.count({ where: { status: "live" } }),
        prisma.ball.groupBy({
          by: ["batter"],
          where: { match: { status: { in: [MatchStatus.live, MatchStatus.completed] } } },
          _sum: { runsBatter: true },
          orderBy: { _sum: { runsBatter: "desc" } },
          take: 1,
        }),
        liveMatches.length
          ? prisma.ball.findMany({
              where: {
                matchId: { in: liveMatches.map((item) => item.id) },
                OR: [{ isWicket: true }, { runsBatter: { gte: 4 } }],
              },
              orderBy: { createdAt: "desc" },
              take: 8,
              include: { match: { select: { teamA: true, teamB: true, title: true } } },
            })
          : Promise.resolve([]),
        prisma.match.findMany({
          where: { status: MatchStatus.completed, result: { not: null } },
          orderBy: { updatedAt: "desc" },
          take: 5,
          select: { id: true, title: true, result: true, updatedAt: true },
        }),
        getAppSettings(),
      ]);

    const overRuns = new Map<number, { runs: number; wickets: number }>();
    for (const ball of currentCycleBalls) {
      const current = overRuns.get(ball.overNumber) ?? { runs: 0, wickets: 0 };
      current.runs += ball.totalRuns;
      current.wickets += Number(ball.isWicket);
      overRuns.set(ball.overNumber, current);
    }

    const recentActivity = [
      ...recentBalls.map((ball) => ({
        id: `ball-${ball.id}`,
        at: ball.createdAt,
        matchId: ball.matchId,
        text: ball.isWicket
          ? `Wicket: ${ball.batter} dismissed by ${ball.bowler}`
          : `${ball.runsBatter === 6 ? "Six" : ball.runsBatter === 4 ? "Four" : `${ball.runsBatter} runs`}: ${ball.batter} · ${ball.match.title}`,
      })),
      ...recentResults.map((item) => ({
        id: `result-${item.id}`,
        at: item.updatedAt,
        matchId: item.id,
        text: `${item.title}: ${item.result}`,
      })),
    ]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, 5)
      .map(({ at, ...item }) => ({ ...item, at: at.toISOString() }));

    let personal: {
      favoriteCount: number;
      predictionPoints: number;
      predictionRank: number | null;
      predictionAccuracy: number;
    } | null = null;
    if (req.user) {
      const [favoriteCount, predictions, correctPredictions, leaderboardRows] = await Promise.all([
        prisma.favorite.count({ where: { userId: req.user.sub } }),
        prisma.prediction.aggregate({
          where: { userId: req.user.sub, scoredAt: { not: null } },
          _sum: { pointsAwarded: true },
          _count: { id: true },
        }),
        prisma.prediction.count({
          where: { userId: req.user.sub, scoredAt: { not: null }, pointsAwarded: 10 },
        }),
        prisma.prediction.groupBy({
          by: ["userId"],
          where: { scoredAt: { not: null } },
          _sum: { pointsAwarded: true },
          orderBy: { _sum: { pointsAwarded: "desc" } },
        }),
      ]);
      const rankIndex = leaderboardRows.findIndex((entry) => entry.userId === req.user!.sub);
      const count = predictions._count.id;
      personal = {
        favoriteCount,
        predictionPoints: predictions._sum.pointsAwarded ?? 0,
        predictionRank: rankIndex < 0 ? null : rankIndex + 1,
        predictionAccuracy: count
          ? Number(((correctPredictions / count) * 100).toFixed(1))
          : 0,
      };
    }

    res.json({
      generatedAt: now.toISOString(),
      counts: {
        liveNow: await prisma.match.count({ where: { status: MatchStatus.live } }),
        today: todayMatches,
        upcoming: upcomingMatches,
        completed: completedMatches,
        activeSeries,
        users: req.user?.role === "admin" ? await prisma.user.count() : undefined,
      },
      liveMatch: liveMatch
        ? {
            id: liveMatch.id,
            title: liveMatch.title,
            teamA: liveMatch.teamA,
            teamB: liveMatch.teamB,
            cycle: liveMatch.cycle,
            innings: liveMatch.innings,
            lastSeq: liveMatch.lastSeq,
            series: liveMatch.series,
          }
        : null,
      favorites: personal?.favoriteCount ?? null,
      predictions: personal
        ? {
            points: personal.predictionPoints,
            rank: personal.predictionRank,
            accuracy: personal.predictionAccuracy,
          }
        : null,
      topPerformer: topScorers[0]
        ? { name: topScorers[0].batter, runs: topScorers[0]._sum.runsBatter ?? 0 }
        : null,
      runsByOver: [...overRuns.entries()]
        .sort(([a], [b]) => a - b)
        .slice(-8)
        .map(([over, values]) => ({ over, ...values })),
      recentActivity,
      announcement: settings.announcement,
    });
  } catch (error) {
    next(error);
  }
});

dashboardRouter.get("/announcement", async (_req, res, next) => {
  try {
    const settings = await getAppSettings();
    res.json({ announcement: settings.announcement });
  } catch (error) {
    next(error);
  }
});
