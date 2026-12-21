import { MatchStatus, Prisma, SeriesStatus, UserRole } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth, requireRole } from "../middleware/auth";
import { HttpError } from "../middleware/errorHandler";
import { recordDelivery } from "../services/ballWriter";
import { getAppSettings } from "../services/appSettings";
import { getLeaderboard } from "../services/predictions";
import { getSimulatorState, pauseSimulator, startSimulator, stopSimulator } from "../services/simulator";
import { wsHub } from "../ws/hub";

export const adminRouter = Router();

const adminOnly = [requireAuth, requireRole(UserRole.admin)];
const idSchema = z.string().trim().min(1).max(100);
const slugSchema = z.string().trim().regex(/^[a-z0-9][a-z0-9-]*$/).max(100);
const dateSchema = z.coerce.date().nullable().optional();

const seriesSchema = z.object({
  id: slugSchema.optional(),
  name: z.string().trim().min(1).max(120),
  season: z.string().trim().max(40).nullable().optional(),
  format: z.string().trim().min(1).max(30).default("T20"),
  startDate: dateSchema,
  endDate: dateSchema,
  status: z.nativeEnum(SeriesStatus).default(SeriesStatus.upcoming),
  teams: z.array(z.string().trim().min(1).max(80)).max(32).default([]),
});

const matchSchema = z.object({
  id: slugSchema.optional(),
  title: z.string().trim().min(1).max(160).optional(),
  seriesId: idSchema.nullable().optional(),
  teamA: z.string().trim().min(1).max(80),
  teamB: z.string().trim().min(1).max(80),
  venue: z.string().trim().max(120).nullable().optional(),
  startTime: dateSchema,
  format: z.string().trim().min(1).max(30).default("T20"),
  status: z.nativeEnum(MatchStatus).default(MatchStatus.upcoming),
  result: z.string().trim().max(300).nullable().optional(),
  oversLimit: z.number().int().min(1).max(100).default(20),
});

adminRouter.patch("/admin/teams/:id", ...adminOnly, async (req, res, next) => {
  try {
    const input = teamSchema.partial().refine((value) => Object.keys(value).length > 0).parse(req.body);
    const team = await prisma.$transaction(async (tx) => {
      const updated = await tx.team.update({ where: { id: req.params.id }, data: input });
      await writeAudit(tx, adminId(req), "update", "team", updated.id);
      return updated;
    });
    res.json({ team });
  } catch (error) {
    next(error);
  }
});

const matchUpdateSchema = matchSchema
  .omit({ id: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one match field")
  .refine(
    (value) => value.status !== MatchStatus.completed || Boolean(value.result?.trim()),
    "Result text is required to complete a match",
  );

const teamSchema = z.object({
  name: z.string().trim().min(1).max(80),
  shortName: z.string().trim().max(12).nullable().optional(),
});

adminRouter.patch("/admin/players/:id", ...adminOnly, async (req, res, next) => {
  try {
    const input = playerSchema.partial().refine((value) => Object.keys(value).length > 0).parse(req.body);
    const player = await prisma.$transaction(async (tx) => {
      const updated = await tx.player.update({ where: { id: req.params.id }, data: input });
      await writeAudit(tx, adminId(req), "update", "player", updated.id);
      return updated;
    });
    res.json({ player });
  } catch (error) {
    next(error);
  }
});

const playerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  role: z.string().trim().max(40).nullable().optional(),
  teamId: idSchema.nullable().optional(),
});

adminRouter.patch("/admin/users/:id/suspension", ...adminOnly, async (req, res, next) => {
  try {
    const { suspended } = suspensionSchema.parse(req.body);
    const user = await prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: req.params.id } });
      if (!current) throw new HttpError(404, "User not found");
      if (current.id === adminId(req) && suspended) {
        throw new HttpError(409, "You cannot suspend your own admin account");
      }
      if (current.role === UserRole.admin && suspended) {
        const adminCount = await tx.user.count({ where: { role: UserRole.admin, suspendedAt: null } });
        if (adminCount <= 1) throw new HttpError(409, "At least one active admin account must remain");
      }
      const updated = await tx.user.update({
        where: { id: current.id },
        data: { suspendedAt: suspended ? new Date() : null },
        select: { id: true, name: true, email: true, role: true, suspendedAt: true },
      });
      await writeAudit(tx, adminId(req), suspended ? "suspend" : "unsuspend", "user", updated.id);
      return updated;
    });
    res.json({ user });
  } catch (error) {
    next(error);
  }
});

const scoreSchema = z.object({
  batter: z.string().trim().min(1).max(80),
  bowler: z.string().trim().min(1).max(80),
  runsBatter: z.number().int().min(0).max(6),
  runsExtras: z.number().int().min(0).max(5).default(0),
  extraType: z.enum(["none", "wide", "noball", "bye", "legbye"]).default("none"),
  isWicket: z.boolean().default(false),
  wicketType: z.string().trim().max(40).nullable().optional(),
  commentary: z.string().trim().max(240).nullable().optional(),
});

const completionSchema = z.object({
  inningsOnly: z.boolean().default(false),
  result: z.string().trim().min(1).max(300).nullable().optional(),
  playerOfMatch: z.string().trim().max(100).nullable().optional(),
}).refine(
  (value) => value.inningsOnly || Boolean(value.result?.trim()),
  "Result text is required to complete a match",
);

const roleSchema = z.object({ role: z.nativeEnum(UserRole) });
const suspensionSchema = z.object({ suspended: z.boolean() });
const settingsUpdateSchema = z.object({
  simulatorIntervalMs: z.number().int().min(30_000).max(40_000).optional(),
  aiCommentaryEnabled: z.boolean().optional(),
  askMatchEnabled: z.boolean().optional(),
  aiModerationEnabled: z.boolean().optional(),
  announcement: z.string().trim().max(500).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one setting");
const moderationActionSchema = z.object({
  action: z.enum(["dismiss", "delete", "mute", "ban"]),
  muteMinutes: z.number().int().min(1).max(10080).default(60),
});

adminRouter.get("/admin/dashboard", ...adminOnly, async (_req, res, next) => {
  try {
    const now = new Date();
    const [users, matches, messagesPerMinute, predictions, settings] = await Promise.all([
      prisma.user.count(),
      prisma.match.count({ where: { status: MatchStatus.live } }),
      prisma.chatMessage.count({ where: { createdAt: { gte: new Date(now.getTime() - 60_000) } } }),
      prisma.prediction.count(),
      getAppSettings(),
    ]);
    res.json({
      users,
      activeMatches: matches,
      websocketClients: wsHub.getClientCount(),
      chatMessagesPerMinute: messagesPerMinute,
      predictions,
      simulator: { status: settings.simulatorStatus, intervalMs: settings.simulatorIntervalMs },
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/settings", ...adminOnly, async (_req, res, next) => {
  try {
    res.json({ settings: await getAppSettings() });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/admin/settings", ...adminOnly, async (req, res, next) => {
  try {
    const input = settingsUpdateSchema.parse(req.body);
    const defaults = await getAppSettings();
    const settings = await prisma.$transaction(async (tx) => {
      const current = await tx.appSetting.findUnique({ where: { id: "global" } });
      const saved = await tx.appSetting.upsert({
        where: { id: "global" },
        create: {
          simulatorStatus: current?.simulatorStatus ?? defaults.simulatorStatus,
          simulatorIntervalMs: current?.simulatorIntervalMs ?? defaults.simulatorIntervalMs,
          aiCommentaryEnabled: current?.aiCommentaryEnabled ?? defaults.aiCommentaryEnabled,
          askMatchEnabled: current?.askMatchEnabled ?? defaults.askMatchEnabled,
          aiModerationEnabled: current?.aiModerationEnabled ?? defaults.aiModerationEnabled,
          announcement: current?.announcement ?? defaults.announcement,
          ...input,
        },
        update: input,
      });
      await writeAudit(tx, adminId(req), "update-settings", "app-settings", "global");
      return saved;
    });
    if (input.simulatorIntervalMs !== undefined) {
      const state = getSimulatorState();
      if (state.status === "running") {
        startSimulator("demo", { force: true, intervalMs: input.simulatorIntervalMs });
      }
    }
    res.json({ settings });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/admin/simulator/:action", ...adminOnly, async (req, res, next) => {
  try {
    const action = z.enum(["start", "pause", "stop"]).parse(req.params.action);
    const settings = await getAppSettings();
    const status =
      action === "start" ? "running" : action === "pause" ? "paused" : "stopped";
    const saved = await prisma.$transaction(async (tx) => {
      const updated = await tx.appSetting.update({
        where: { id: "global" },
        data: { simulatorStatus: status },
      });
      await writeAudit(tx, adminId(req), `simulator-${action}`, "simulator", "demo");
      return updated;
    });
    if (action === "start") {
      startSimulator("demo", { force: true, intervalMs: settings.simulatorIntervalMs });
    } else if (action === "pause") {
      pauseSimulator();
    } else {
      stopSimulator();
    }
    res.json({ simulator: { status: saved.simulatorStatus, intervalMs: saved.simulatorIntervalMs } });
  } catch (error) {
    next(error);
  }
});

adminRouter.param("id", (_req, _res, next, value) => {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) {
    next(new HttpError(400, "Invalid resource id"));
    return;
  }
  next();
});

adminRouter.param("messageId", (_req, _res, next, value) => {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) {
    next(new HttpError(400, "Invalid resource id"));
    return;
  }
  next();
});

adminRouter.use((req, _res, next) => {
  if (req.path !== "/admin/chat" || req.query.matchId === undefined) {
    next();
    return;
  }
  const parsed = idSchema.safeParse(req.query.matchId);
  if (!parsed.success) {
    next(new HttpError(400, "Invalid match id"));
    return;
  }
  next();
});

function makeSlug(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return `${slug || "entry"}-${Date.now().toString(36)}`;
}

function adminId(req: Parameters<typeof requireAuth>[0]): string {
  return req.user!.sub;
}

async function writeAudit(
  tx: Prisma.TransactionClient,
  userId: string,
  action: string,
  entity: string,
  entityId: string | null,
): Promise<void> {
  await tx.auditLog.create({
    data: { adminId: userId, action, entity, entityId },
  });
}

adminRouter.post("/admin/series", ...adminOnly, async (req, res, next) => {
  try {
    const input = seriesSchema.parse(req.body);
    const id = input.id ?? makeSlug(input.name);
    const series = await prisma.$transaction(async (tx) => {
      const created = await tx.series.create({
        data: { ...input, id },
      });
      await writeAudit(tx, adminId(req), "create", "series", created.id);
      return created;
    });
    res.status(201).json({ series });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/admin/series/:id", ...adminOnly, async (req, res, next) => {
  try {
    const input = seriesSchema.omit({ id: true }).partial().parse(req.body);
    if (Object.keys(input).length === 0) throw new HttpError(400, "Provide series fields to update");
    const series = await prisma.$transaction(async (tx) => {
      const updated = await tx.series.update({
        where: { id: req.params.id },
        data: input,
      });
      await writeAudit(tx, adminId(req), "update", "series", updated.id);
      return updated;
    });
    res.json({ series });
  } catch (error) {
    next(error);
  }
});

adminRouter.delete("/admin/series/:id", ...adminOnly, async (req, res, next) => {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.series.delete({ where: { id: req.params.id } });
      await writeAudit(tx, adminId(req), "delete", "series", req.params.id);
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/admin/matches", ...adminOnly, async (req, res, next) => {
  try {
    const input = matchSchema.parse(req.body);
    if (input.status === MatchStatus.completed) {
      throw new HttpError(400, "Create the match as upcoming or live, then complete it with a result");
    }
    const id = input.id ?? makeSlug(`${input.teamA}-${input.teamB}`);
    const title = input.title ?? `${input.teamA} vs ${input.teamB}`;
    const match = await prisma.$transaction(async (tx) => {
      const created = await tx.match.create({
        data: {
          ...input,
          id,
          title,
          scheduledAt: input.startTime ?? null,
        },
      });
      await writeAudit(tx, adminId(req), "create", "match", created.id);
      return created;
    });
    res.status(201).json({ match });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/admin/matches/:id", ...adminOnly, async (req, res, next) => {
  try {
    const input = matchUpdateSchema.parse(req.body);
    const { startTime, ...fields } = input;
    const match = await prisma.$transaction(async (tx) => {
      const updated = await tx.match.update({
        where: { id: req.params.id },
        data: {
          ...fields,
          ...(startTime !== undefined
            ? { startTime, scheduledAt: startTime }
            : {}),
        },
      });
      await writeAudit(tx, adminId(req), "update", "match", updated.id);
      return updated;
    });
    res.json({ match });
  } catch (error) {
    next(error);
  }
});

adminRouter.delete("/admin/matches/:id", ...adminOnly, async (req, res, next) => {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.match.delete({ where: { id: req.params.id } });
      await writeAudit(tx, adminId(req), "delete", "match", req.params.id);
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/admin/matches/:id/balls", ...adminOnly, async (req, res, next) => {
  try {
    const input = scoreSchema.parse(req.body);
    const result = await recordDelivery({ ...input, matchId: req.params.id });
    await prisma.auditLog.create({
      data: {
        adminId: adminId(req),
        action: "add-ball",
        entity: "match",
        entityId: req.params.id,
      },
    });
    res.status(201).json({ ball: result.ball, scoreboard: result.scoreboard });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/admin/matches/:id/undo-last-ball", ...adminOnly, async (req, res, next) => {
  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM matches WHERE id = ${req.params.id} FOR UPDATE`;
      const last = await tx.ball.findFirst({
        where: { matchId: req.params.id },
        orderBy: { seq: "desc" },
      });
      if (!last) throw new HttpError(404, "There is no delivery to undo");
      await tx.ball.delete({ where: { id: last.id } });
      const previous = await tx.ball.findFirst({
        where: {
          matchId: req.params.id,
          cycle: last.cycle,
          innings: last.innings,
        },
        orderBy: { seq: "desc" },
      });
      await tx.match.update({
        where: { id: req.params.id },
        data: {
          lastSeq: last.seq - 1,
          cycle: last.cycle,
          innings: last.innings,
          status: MatchStatus.live,
        },
      });
      await tx.inningsState.updateMany({
        where: { matchId: req.params.id, cycle: last.cycle, innings: last.innings },
        data: { completed: false },
      });
      await writeAudit(tx, adminId(req), "undo-last-ball", "match", req.params.id);
      return {
        seq: last.seq,
        scoreboard: {
          runs: previous?.scoreRuns ?? 0,
          wickets: previous?.scoreWickets ?? 0,
          legalBalls: previous?.scoreLegalBalls ?? 0,
        },
      };
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/admin/matches/:id/complete", ...adminOnly, async (req, res, next) => {
  try {
    const input = completionSchema.parse(req.body);
    const match = await prisma.$transaction(async (tx) => {
      const current = await tx.match.findUnique({ where: { id: req.params.id } });
      if (!current) throw new HttpError(404, "Match not found");
      const updated = await tx.match.update({
        where: { id: current.id },
        data: input.inningsOnly
          ? { innings: Math.min(2, current.innings + 1) }
          : {
              status: MatchStatus.completed,
              ...(input.result !== undefined ? { result: input.result } : {}),
              ...(input.playerOfMatch !== undefined
                ? { playerOfMatch: input.playerOfMatch }
                : {}),
            },
      });
      await tx.inningsState.updateMany({
        where: { matchId: current.id, cycle: current.cycle, innings: current.innings },
        data: { completed: true },
      });
      await writeAudit(
        tx,
        adminId(req),
        input.inningsOnly ? "complete-innings" : "complete-match",
        "match",
        current.id,
      );
      return updated;
    });
    res.json({ match });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/admin/teams", ...adminOnly, async (req, res, next) => {
  try {
    const input = teamSchema.parse(req.body);
    const team = await prisma.$transaction(async (tx) => {
      const created = await tx.team.create({ data: input });
      await writeAudit(tx, adminId(req), "create", "team", created.id);
      return created;
    });
    res.status(201).json({ team });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/teams", ...adminOnly, async (_req, res, next) => {
  try {
    const teams = await prisma.team.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { players: true } } },
    });
    res.json({ teams });
  } catch (error) {
    next(error);
  }
});

adminRouter.delete("/admin/teams/:id", ...adminOnly, async (req, res, next) => {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.team.delete({ where: { id: req.params.id } });
      await writeAudit(tx, adminId(req), "delete", "team", req.params.id);
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/admin/players", ...adminOnly, async (req, res, next) => {
  try {
    const input = playerSchema.parse(req.body);
    const player = await prisma.$transaction(async (tx) => {
      const created = await tx.player.create({ data: input });
      await writeAudit(tx, adminId(req), "create", "player", created.id);
      return created;
    });
    res.status(201).json({ player });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/players", ...adminOnly, async (_req, res, next) => {
  try {
    const players = await prisma.player.findMany({
      orderBy: [{ team: { name: "asc" } }, { name: "asc" }],
      include: { team: { select: { id: true, name: true } } },
    });
    res.json({ players });
  } catch (error) {
    next(error);
  }
});

adminRouter.delete("/admin/players/:id", ...adminOnly, async (req, res, next) => {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.player.delete({ where: { id: req.params.id } });
      await writeAudit(tx, adminId(req), "delete", "player", req.params.id);
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/chat", ...adminOnly, async (req, res, next) => {
  try {
    const matchId = typeof req.query.matchId === "string" ? req.query.matchId : undefined;
    const messages = await prisma.chatMessage.findMany({
      where: matchId ? { matchId } : undefined,
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    res.json({ messages });
  } catch (error) {
    next(error);
  }
});

adminRouter.delete("/admin/chat/:messageId", ...adminOnly, async (req, res, next) => {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.chatMessage.delete({ where: { id: req.params.messageId } });
      await writeAudit(tx, adminId(req), "delete", "chat-message", req.params.messageId);
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/moderation-flags", ...adminOnly, async (_req, res, next) => {
  try {
    const flags = await prisma.moderationFlag.findMany({
      where: { resolvedAt: null },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { match: { select: { id: true, title: true } } },
    });
    res.json({ flags });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/admin/moderation-flags/:id/action", ...adminOnly, async (req, res, next) => {
  try {
    const { action, muteMinutes } = moderationActionSchema.parse(req.body);
    const flag = await prisma.$transaction(async (tx) => {
      const current = await tx.moderationFlag.findUnique({ where: { id: req.params.id } });
      if (!current) throw new HttpError(404, "Moderation flag not found");
      if (action === "mute") {
        await tx.user.update({
          where: { id: current.userId },
          data: { chatMutedUntil: new Date(Date.now() + muteMinutes * 60_000) },
        });
      } else if (action === "ban") {
        await tx.user.update({
          where: { id: current.userId },
          data: { chatBannedAt: new Date() },
        });
      }
      if (action === "delete") {
        await tx.moderationFlag.delete({ where: { id: current.id } });
        await writeAudit(tx, adminId(req), "delete-flagged-message", "moderation-flag", current.id);
        return null;
      }
      const resolved = await tx.moderationFlag.update({
        where: { id: current.id },
        data: { resolvedAt: new Date() },
      });
      await writeAudit(tx, adminId(req), `moderation-${action}`, "moderation-flag", current.id);
      return resolved;
    });
    res.json({ flag });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/matches/:id/predictions", ...adminOnly, async (req, res, next) => {
  try {
    const match = await prisma.match.findUnique({ where: { id: req.params.id }, select: { id: true } });
    if (!match) throw new HttpError(404, "Match not found");
    const [leaderboard, predictions] = await Promise.all([
      getLeaderboard(match.id),
      prisma.prediction.findMany({
        where: { matchId: match.id },
        orderBy: [{ createdAt: "desc" }],
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
    ]);
    res.json({ leaderboard, predictions });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/admin/matches/:id/predictions/reset", ...adminOnly, async (req, res, next) => {
  try {
    const deleted = await prisma.$transaction(async (tx) => {
      const match = await tx.match.findUnique({ where: { id: req.params.id }, select: { id: true } });
      if (!match) throw new HttpError(404, "Match not found");
      const result = await tx.prediction.deleteMany({ where: { matchId: req.params.id } });
      await writeAudit(tx, adminId(req), "reset-leaderboard", "match", req.params.id);
      return result.count;
    });
    res.json({ deleted });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/users", ...adminOnly, async (req, res, next) => {
  try {
    const query = z.string().trim().max(100).optional().parse(req.query.q);
    const users = await prisma.user.findMany({
      where: query
        ? { OR: [{ name: { contains: query, mode: "insensitive" } }, { email: { contains: query, mode: "insensitive" } }] }
        : undefined,
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        suspendedAt: true,
        chatMutedUntil: true,
        chatBannedAt: true,
      },
    });
    res.json({ users });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/admin/users/:id/role", ...adminOnly, async (req, res, next) => {
  try {
    const { role } = roleSchema.parse(req.body);
    const user = await prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: req.params.id } });
      if (!current) throw new HttpError(404, "User not found");
      if (current.role === UserRole.admin && role !== UserRole.admin) {
        const adminCount = await tx.user.count({
          where: { role: UserRole.admin, suspendedAt: null },
        });
        if (adminCount <= 1) throw new HttpError(409, "At least one active admin account must remain");
      }
      const updated = await tx.user.update({
        where: { id: current.id },
        data: { role },
        select: { id: true, name: true, email: true, role: true, createdAt: true },
      });
      await writeAudit(tx, adminId(req), "change-role", "user", updated.id);
      return updated;
    });
    res.json({ user });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/admin/audit-log", ...adminOnly, async (_req, res, next) => {
  try {
    const entries = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { admin: { select: { id: true, name: true, email: true } } },
    });
    res.json({ entries });
  } catch (error) {
    next(error);
  }
});
