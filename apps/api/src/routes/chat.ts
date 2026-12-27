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
  text: z.string().trim().min(1, "Message cannot be empty").max(300),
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

    const account = await prisma.user.findUnique({
      where: { id: user.sub },
      select: { suspendedAt: true, chatMutedUntil: true, chatBannedAt: true },
    });
    if (!account || account.suspendedAt) {
      throw new HttpError(403, "This account cannot post in chat");
    }
    if (account.chatBannedAt) {
      throw new HttpError(403, "This account is banned from chat");
    }
    if (account.chatMutedUntil && account.chatMutedUntil > new Date()) {
      const retryAfter = Math.ceil((account.chatMutedUntil.getTime() - Date.now()) / 1000);
      res.setHeader("Retry-After", retryAfter.toString());
      throw new HttpError(429, "Your chat access is temporarily muted");
    }

    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new HttpError(404, `Match '${matchId}' not found`);
    }

    // Five messages are allowed in any rolling 10-second window.
    const rateLimit = await checkChatRateLimit(user.sub, 5, 10_000);
    if (rateLimit.unavailable) {
      throw new HttpError(503, "Chat rate limiting is temporarily unavailable");
    }
    if (!rateLimit.allowed) {
      res.setHeader(
        "Retry-After",
        Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
      );
      throw new HttpError(
        429,
        "Chat limit exceeded: maximum 5 messages per 10 seconds",
      );
    }

    // 2. AI + rule-based moderation before storing or broadcasting.
    const moderation = await moderateChatMessage(text);
    if (!moderation.allowed) {
      await prisma.moderationFlag.create({
        data: {
          matchId,
          userId: user.sub,
          userName: user.name,
          text,
          reason: moderation.reason || "Message blocked by moderation",
          source: moderation.source,
        },
      });
      throw new HttpError(
        422,
        moderation.reason || "Message blocked by moderation",
      );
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
