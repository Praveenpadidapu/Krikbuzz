import { Router } from "express";
import { ExtraType } from "@prisma/client";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { recordDelivery } from "../services/ballWriter";
import { generateSimulatedDelivery } from "../services/simulator";

export const simulateRouter = Router();

const simulateBodySchema = z
  .object({
    batter: z.string().trim().min(1).max(80).optional(),
    bowler: z.string().trim().min(1).max(80).optional(),
    runsBatter: z.number().int().min(0).max(6).optional(),
    runsExtras: z.number().int().min(0).max(5).optional(),
    extraType: z.nativeEnum(ExtraType).optional(),
    isWicket: z.boolean().optional(),
    wicketType: z.string().trim().max(40).nullable().optional(),
    commentary: z.string().trim().max(240).nullable().optional(),
  })
  .optional();

// Admin only: strictly enforces 401 (unauthenticated) and 403 (fan role).
simulateRouter.post(
  "/matches/:id/simulate",
  requireAuth,
  requireAdmin,
  async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const body = simulateBodySchema.parse(req.body);
      const generated = generateSimulatedDelivery(matchId);

      const recorded = await recordDelivery({
        matchId,
        batter: body?.batter ?? generated.batter,
        bowler: body?.bowler ?? generated.bowler,
        runsBatter: body?.runsBatter ?? generated.runsBatter,
        runsExtras: body?.runsExtras ?? generated.runsExtras,
        extraType: body?.extraType ?? generated.extraType,
        isWicket: body?.isWicket ?? generated.isWicket,
        wicketType: body?.wicketType ?? generated.wicketType,
        commentary: body?.commentary ?? null,
      });

      res.status(201).json({
        ball: recorded.ball,
        scoreboard: recorded.scoreboard,
        overCompleted: recorded.overCompleted,
      });
    } catch (err) {
      next(err);
    }
  },
);
