import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { HttpError } from "../middleware/errorHandler";
import { moderateChatMessage } from "../services/moderation";
import { checkChatRateLimit } from "../services/rateLimiter";
import { wsHub } from "../ws/hub";

export const chatRouter = Router();

const chatBodySchema = z.object({
  text: z.string().trim().min(1, "Message cannot be empty").max(500),
});

chatRouter.get("/matches/:id/chat", async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new HttpError(404, `Match '${matchId}' not found`);
    }

    const messages = await prisma.chatMessage.findMany({
      where: { matchId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        userId: true,
        userName: true,
        text: true,
        createdAt: true,
      },
    });

    res.json({ messages: messages.reverse() });
  } catch (err) {
    next(err);
  }
});

chatRouter.post("/matches/:id/chat", requireAuth, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const { text } = chatBodySchema.parse(req.body);
    const user = req.user!;

    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new HttpError(404, `Match '${matchId}' not found`);
    }

    // 1. Rate limit: 5 messages per 10 seconds per user.
    const rateLimit = await checkChatRateLimit(user.sub, 5, 10_000);
    if (!rateLimit.allowed) {
      res.setHeader(
        "Retry-After",
        Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
      );
      throw new HttpError(
        429,
        "Rate limit exceeded: max 5 messages per 10 seconds",
      );
    }

    // 2. AI + rule-based moderation before storing or broadcasting.
    const moderation = await moderateChatMessage(text);
    if (!moderation.allowed) {
      throw new HttpError(422, moderation.reason || "Message blocked by moderation");
    }

    const saved = await prisma.chatMessage.create({
      data: {
        matchId,
        userId: user.sub,
        userName: user.name,
        text,
      },
      select: {
        id: true,
        userId: true,
        userName: true,
        text: true,
        createdAt: true,
      },
    });

    wsHub.broadcastEvent({
      type: "chat",
      matchId,
      message: {
        id: saved.id,
        userId: saved.userId,
        userName: saved.userName,
        text: saved.text,
        createdAt: saved.createdAt.toISOString(),
      },
    });

    res.status(201).json({ message: saved });
  } catch (err) {
    next(err);
  }
});
