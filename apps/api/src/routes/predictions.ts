import { Router } from "express";
import { MatchStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { HttpError } from "../middleware/errorHandler";
import { getLeaderboard, PREDICTION_BUCKETS } from "../services/predictions";

export const predictionsRouter = Router();

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(PREDICTION_BUCKETS),
});

predictionsRouter.post(
  "/matches/:id/predictions",
  requireAuth,
  async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const input = predictionSchema.parse(req.body);
      const userId = req.user!.sub;
      const prediction = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM matches WHERE id = ${matchId} FOR UPDATE`;
        const match = await tx.match.findUnique({
          where: { id: matchId },
          select: { id: true, cycle: true, innings: true, oversLimit: true, status: true },
        });
        if (!match) {
          throw new HttpError(404, `Match '${matchId}' not found`);
        }
        if (match.status !== MatchStatus.live) {
          throw new HttpError(409, "Predictions are only open during live matches");
        }

        if (input.over > match.oversLimit) {
          throw new HttpError(
            400,
            `Over ${input.over} exceeds match limit (${match.oversLimit})`,
          );
        }
        if (input.innings !== match.innings) {
          throw new HttpError(409, "Predictions are only open for the current innings");
        }

        // The match row lock serializes this check with delivery creation.
        const startedBall = await tx.ball.findFirst({
          where: {
            matchId,
            cycle: match.cycle,
            innings: input.innings,
            overNumber: { gte: input.over },
          },
          select: { id: true },
        });
        if (startedBall) {
          throw new HttpError(
            409,
            `Predictions for innings ${input.innings}, over ${input.over} are locked`,
          );
        }

        return tx.prediction.create({
          data: {
            matchId,
            userId,
            cycle: match.cycle,
            innings: input.innings,
            overNumber: input.over,
            bucket: input.bucket,
          },
          select: {
            id: true,
            matchId: true,
            userId: true,
            cycle: true,
            innings: true,
            overNumber: true,
            bucket: true,
            actualRuns: true,
            pointsAwarded: true,
            scoredAt: true,
            createdAt: true,
          },
        });
      });

      res.status(201).json({ prediction });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        next(
          new HttpError(
            409,
            "You already submitted a prediction for this match cycle, innings, and over",
          ),
        );
        return;
      }
      next(err);
    }
  },
);

predictionsRouter.get(
  "/matches/:id/predictions/me",
  requireAuth,
  async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const match = await prisma.match.findUnique({
        where: { id: matchId },
        select: { cycle: true },
      });
      if (!match) {
        throw new HttpError(404, `Match '${matchId}' not found`);
      }
      const predictions = await prisma.prediction.findMany({
        where: { matchId, userId: req.user!.sub, cycle: match.cycle },
        orderBy: [{ innings: "asc" }, { overNumber: "asc" }],
      });
      res.json({ predictions });
    } catch (err) {
      next(err);
    }
  },
);

predictionsRouter.get("/matches/:id/leaderboard", async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new HttpError(404, `Match '${matchId}' not found`);
    }

    const leaderboard = await getLeaderboard(matchId);
    res.json({ leaderboard });
  } catch (err) {
    next(err);
  }
});
