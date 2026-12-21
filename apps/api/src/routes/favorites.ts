import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { HttpError } from "../middleware/errorHandler";
import { getLiveScores } from "../services/liveScores";

export const favoritesRouter = Router();

const favoriteSchema = z.object({
  matchId: z.string().trim().min(1).max(100),
});

favoritesRouter.get("/favorites", requireAuth, async (req, res, next) => {
  try {
    const favorites = await prisma.favorite.findMany({
      where: { userId: req.user!.sub },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        createdAt: true,
        match: {
          select: {
            id: true,
            title: true,
            teamA: true,
            teamB: true,
            status: true,
            seriesId: true,
            venue: true,
            startTime: true,
            format: true,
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
    const liveScores = await getLiveScores(favorites.map(({ match }) => match));
    res.json({
      favorites: favorites.map((favorite) => ({
        ...favorite,
        match: {
          ...favorite.match,
          liveScore: liveScores.get(favorite.match.id) ?? null,
        },
      })),
    });
  } catch (error) {
    next(error);
  }
});

favoritesRouter.post("/favorites", requireAuth, async (req, res, next) => {
  try {
    const { matchId } = favoriteSchema.parse(req.body);
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) throw new HttpError(404, "Match not found");

    const favorite = await prisma.favorite.upsert({
      where: { userId_matchId: { userId: req.user!.sub, matchId } },
      update: {},
      create: { userId: req.user!.sub, matchId },
      select: {
        id: true,
        createdAt: true,
        match: {
          select: {
            id: true,
            title: true,
            teamA: true,
            teamB: true,
            status: true,
            seriesId: true,
            venue: true,
            startTime: true,
            format: true,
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
    const liveScores = await getLiveScores([favorite.match]);
    res.status(201).json({
      favorite: {
        ...favorite,
        match: {
          ...favorite.match,
          liveScore: liveScores.get(favorite.match.id) ?? null,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

favoritesRouter.delete("/favorites", requireAuth, async (req, res, next) => {
  try {
    const { matchId } = favoriteSchema.parse(req.body);
    await prisma.favorite.deleteMany({
      where: { userId: req.user!.sub, matchId },
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});
