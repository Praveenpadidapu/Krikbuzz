import { Router } from "express";
import { ExtraType } from "@prisma/client";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { prisma } from "../lib/prisma";
import { HttpError } from "../middleware/errorHandler";
import { recordDelivery } from "../services/ballWriter";
import { generateSimulatedDelivery } from "../services/simulator";
import { getBattingOrder, getBowlingOrder } from "../services/lineups";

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
      const match = await prisma.match.findUnique({
        where: { id: matchId },
        select: { innings: true, cycle: true, teamA: true, teamB: true },
      });
      if (!match) {
        throw new HttpError(404, `Match '${matchId}' not found`);
      }
      const battingTeam = match.innings === 1 ? match.teamA : match.teamB;
      const bowlingTeam = match.innings === 1 ? match.teamB : match.teamA;
      const state = await prisma.inningsState.upsert({
        where: {
          matchId_cycle_innings: {
            matchId,
            cycle: match.cycle,
            innings: match.innings,
          },
        },
        update: {},
        create: {
          matchId,
          cycle: match.cycle,
          innings: match.innings,
          battingTeam,
          striker: getBattingOrder(battingTeam)[0],
          nonStriker: getBattingOrder(battingTeam)[1],
          currentBowler: getBowlingOrder(bowlingTeam)[0],
        },
      });
      const generated = generateSimulatedDelivery(
        matchId,
        match.innings,
        { batter: state.striker, bowler: state.currentBowler },
        { teamA: match.teamA, teamB: match.teamB },
      );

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
