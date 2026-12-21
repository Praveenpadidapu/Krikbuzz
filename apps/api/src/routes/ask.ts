import { Router } from "express";
import { z } from "zod";
import { HttpError } from "../middleware/errorHandler";
import { prisma } from "../lib/prisma";
import { askMatch } from "../services/askMatch";

export const askRouter = Router();

const askBodySchema = z.object({
  question: z.string().trim().min(2, "Question is too short").max(300),
});

askRouter.post("/matches/:id/ask", async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const { question } = askBodySchema.parse(req.body);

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
    const summaries = await prisma.matchSummary.findMany({
      where: { matchId },
      orderBy: { innings: "asc" },
    });

    res.json({
      summaries: summaries.map((s) => ({
        innings: s.innings,
        highlights: JSON.parse(s.highlightsJson) as string[],
        createdAt: s.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});
