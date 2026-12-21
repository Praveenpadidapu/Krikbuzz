import { Router } from "express";
import { Prisma } from "@prisma/client";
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

      const match = await prisma.match.findUnique({
        where: { id: matchId },
        select: { id: true, oversLimit: true },
      });
      if (!match) {
        throw new HttpError(404, `Match '${matchId}' not found`);
      }

      if (input.over > match.oversLimit) {
        throw new HttpError(
          400,
          `Over ${input.over} exceeds match limit (${match.oversLimit})`,
        );
      }

      // Lock rule: once any ball of the target over (or later) has been bowled, reject predictions.
      const startedBall = await prisma.ball.findFirst({
        where: {
          matchId,
          innings: input.innings,
          overNumber: { gte: input.over },
        },
        select: { id: true, overNumber: true },
      });
      if (startedBall) {
        throw new HttpError(
          409,
          `Predictions for innings ${input.innings}, over ${input.over} are locked`,
        );
      }

      try {
        const prediction = await prisma.prediction.create({
          data: {
            matchId,
            userId,
            innings: input.innings,
            overNumber: input.over,
            bucket: input.bucket,
          },
          select: {
            id: true,
            matchId: true,
            userId: true,
            innings: true,
            overNumber: true,
            bucket: true,
            actualRuns: true,
            pointsAwarded: true,
            scoredAt: true,
            createdAt: true,
          },
        });

        res.status(201).json({ prediction });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        ) {
          throw new HttpError(
            409,
            `You already submitted a prediction for innings ${input.innings}, over ${input.over}`,
          );
        }
        throw err;
      }
    } catch (err) {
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
      const predictions = await prisma.prediction.findMany({
        where: { matchId, userId: req.user!.sub },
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
