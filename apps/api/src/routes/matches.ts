import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../middleware/errorHandler";

export const matchesRouter = Router();

const sinceSchema = z.coerce.number().int().min(0).default(0);

matchesRouter.get("/matches", async (_req, res, next) => {
  try {
    const matches = await prisma.match.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        title: true,
        teamA: true,
        teamB: true,
        status: true,
        innings: true,
        oversLimit: true,
        lastSeq: true,
        cycle: true,
        updatedAt: true,
      },
    });

    res.json({ matches });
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

    res.json({ balls });
  } catch (err) {
    next(err);
  }
});
