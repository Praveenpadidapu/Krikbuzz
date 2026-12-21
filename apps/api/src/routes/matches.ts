import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../middleware/errorHandler";
import { calculateRunRate } from "../services/scoreboard";
import { buildMatchFactSheetFromBalls } from "../services/matchFacts";
import { attachLiveScores, getLiveScores } from "../services/liveScores";
import { serializeBallEvent } from "../ws/hub";

export const matchesRouter = Router();

const sinceSchema = z.coerce.number().int().min(0).default(0);

matchesRouter.get("/matches", async (_req, res, next) => {
  try {
    const matches = await prisma.match.findMany({
      orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        title: true,
        teamA: true,
        teamB: true,
        venue: true,
        startTime: true,
        format: true,
        status: true,
        scheduledAt: true,
        result: true,
        teamAScore: true,
        teamBScore: true,
        playerOfMatch: true,
        series: {
          select: {
            id: true,
            name: true,
            season: true,
            format: true,
            startDate: true,
            endDate: true,
            status: true,
            teams: true,
          },
        },
        innings: true,
        oversLimit: true,
        lastSeq: true,
        cycle: true,
        updatedAt: true,
      },
    });

    const liveScores = await getLiveScores(matches);
    res.json({ matches: attachLiveScores(matches, liveScores) });
  } catch (err) {
    next(err);
  }
});

matchesRouter.get("/series", async (_req, res, next) => {
  try {
    const series = await prisma.series.findMany({
      orderBy: [{ season: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        season: true,
        format: true,
        startDate: true,
        endDate: true,
        status: true,
        teams: true,
        pointsTable: {
          orderBy: [{ points: "desc" }, { netRunRate: "desc" }],
          select: {
            id: true,
            teamName: true,
            played: true,
            won: true,
            lost: true,
            tied: true,
            noResult: true,
            points: true,
            netRunRate: true,
          },
        },
        matches: {
          orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            title: true,
            teamA: true,
            teamB: true,
            venue: true,
            startTime: true,
            format: true,
            status: true,
            scheduledAt: true,
            result: true,
            teamAScore: true,
            teamBScore: true,
            playerOfMatch: true,
            innings: true,
            oversLimit: true,
            lastSeq: true,
            cycle: true,
            updatedAt: true,
          },
        },
      },
    });
    const allMatches = series.flatMap(({ matches: fixtures }) => fixtures);
    const liveScores = await getLiveScores(allMatches);
    res.json({
      series: series.map((item) => ({
        ...item,
        matches: attachLiveScores(item.matches, liveScores),
      })),
    });
  } catch (err) {
    next(err);
  }
});

matchesRouter.get("/series/:id", async (req, res, next) => {
  try {
    const series = await prisma.series.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        name: true,
        season: true,
        format: true,
        startDate: true,
        endDate: true,
        status: true,
        teams: true,
        pointsTable: {
          orderBy: [{ points: "desc" }, { netRunRate: "desc" }],
        },
        matches: {
          orderBy: [{ startTime: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            title: true,
            teamA: true,
            teamB: true,
            venue: true,
            startTime: true,
            format: true,
            status: true,
            scheduledAt: true,
            result: true,
            teamAScore: true,
            teamBScore: true,
            playerOfMatch: true,
            innings: true,
            oversLimit: true,
            lastSeq: true,
            cycle: true,
            updatedAt: true,
          },
        },
      },
    });
    if (!series) throw new HttpError(404, `Series '${req.params.id}' not found`);
    const liveScores = await getLiveScores(series.matches);
    res.json({
      series: {
        ...series,
        matches: attachLiveScores(series.matches, liveScores),
      },
    });
  } catch (error) {
    next(error);
  }
});

matchesRouter.get("/matches/:id/scorecard", async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: {
        id: true,
        title: true,
        teamA: true,
        teamB: true,
        venue: true,
        startTime: true,
        format: true,
        status: true,
        result: true,
        playerOfMatch: true,
        teamAScore: true,
        teamBScore: true,
        innings: true,
        cycle: true,
        oversLimit: true,
      },
    });
    if (!match) {
      throw new HttpError(404, `Match '${matchId}' not found`);
    }

    const balls = await prisma.ball.findMany({
      where: { matchId, cycle: match.cycle },
      orderBy: { seq: "asc" },
    });

    const innings = [1, 2].map((inningsNumber) =>
      buildMatchFactSheetFromBalls(
        { id: match.id, title: match.title, innings: inningsNumber },
        balls,
      ),
    );
    const activeStates = await prisma.inningsState.findMany({
      where: { matchId, cycle: match.cycle },
      select: {
        innings: true,
        striker: true,
        nonStriker: true,
        currentBowler: true,
      },
    });
    for (const state of activeStates) {
      const facts = innings[state.innings - 1];
      if (!facts) continue;
      facts.currentBatters = [state.striker, state.nonStriker];
      facts.currentBowler = state.currentBowler;
    }
    const current = innings[match.innings - 1];
    const firstInningsRuns =
      innings[0].totalBallsRecorded > 0 ? innings[0].runs : null;
    const target =
      match.innings === 2 && firstInningsRuns !== null
        ? firstInningsRuns + 1
        : null;
    const runsRequired =
      target === null ? null : Math.max(0, target - current.runs);
    const ballsRemaining =
      match.innings === 2
        ? Math.max(0, match.oversLimit * 6 - current.legalBalls)
        : null;

    res.json({
      scorecard: {
        match,
        innings,
        current,
        target,
        runsRequired,
        ballsRemaining,
        requiredRunRate:
          runsRequired === null || ballsRemaining === null
            ? null
            : calculateRunRate(runsRequired, ballsRemaining),
      },
    });
  } catch (err) {
    next(err);
  }
});

matchesRouter.get("/matches/:id/balls", async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const since = sinceSchema.parse(req.query.since ?? 0);
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new HttpError(404, `Match '${matchId}' not found`);
    }

    const balls = await prisma.ball.findMany({
      where: {
        matchId,
        seq: { gt: since },
      },
      orderBy: { seq: "asc" },
    });

    res.json({ balls: balls.map(serializeBallEvent) });
  } catch (err) {
    next(err);
  }
});
