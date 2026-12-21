import { Router } from "express";
import { z } from "zod";
import { HttpError } from "../middleware/errorHandler";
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
