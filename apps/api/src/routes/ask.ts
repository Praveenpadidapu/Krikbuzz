import { Router } from "express";
import { z } from "zod";
import { HttpError } from "../middleware/errorHandler";
import { prisma } from "../lib/prisma";
import { askMatch } from "../services/askMatch";
import { getAppSettings } from "../services/appSettings";

export const askRouter = Router();

const askBodySchema = z.object({
  question: z.string().trim().min(2, "Question is too short").max(300),
});

askRouter.post("/matches/:id/ask", async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const { question } = askBodySchema.parse(req.body);
    const settings = await getAppSettings();
    if (!settings.askMatchEnabled) {
      throw new HttpError(503, "Ask the match is currently unavailable");
    }

    const answer = await askMatch(matchId, question);
    if (answer === null) {
      throw new HttpError(404, `Match '${matchId}' not found`);
    }

    res.json({ answer });
  } catch (err) {
    next(err);
  }
});

askRouter.get("/matches/:id/summary", async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true, cycle: true },
    });
    if (!match) {
      throw new HttpError(404, `Match '${matchId}' not found`);
    }

    const summaries = await prisma.matchSummary.findMany({
      where: { matchId, cycle: { gte: Math.max(1, match.cycle - 1) } },
      orderBy: [{ cycle: "desc" }, { innings: "asc" }],
    });

    res.json({
      summaries: summaries.map((s) => ({
        cycle: s.cycle,
        innings: s.innings,
        highlights: JSON.parse(s.highlightsJson) as string[],
        createdAt: s.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});
