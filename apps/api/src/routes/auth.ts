import { Request, Response, Router } from "express";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { signToken } from "../lib/jwt";
import { requireAuth } from "../middleware/auth";
import { HttpError } from "../middleware/errorHandler";
import { env } from "../config/env";
import { checkNamedRateLimit } from "../services/rateLimiter";

export const authRouter = Router();
const SESSION_COOKIE = "krikbuzz_session";
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function sessionCookieOptions() {
  const isProduction = env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? ("none" as const) : ("lax" as const),
    path: "/",
  };
}

async function applyAuthRateLimit(
  req: Request,
  res: Response,
  route: "signup" | "login",
): Promise<void> {
  const result = await checkNamedRateLimit(
    `auth-${route}`,
    req.ip || req.socket.remoteAddress || "unknown",
    route === "signup" ? 5 : 10,
    route === "signup" ? 60 * 60 * 1000 : 5 * 60 * 1000,
  );
  if (result.unavailable) {
    throw new HttpError(503, "Authentication is temporarily unavailable");
  }
  if (!result.allowed) {
    res.setHeader("Retry-After", Math.ceil(result.retryAfterMs / 1000).toString());
    throw new HttpError(429, "Too many authentication attempts. Try again later.");
  }
}

const signupSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(255),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
  name: z.string().trim().min(1, "Name is required").max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
});

authRouter.post("/auth/signup", async (req, res, next) => {
  try {
    await applyAuthRateLimit(req, res, "signup");
    const input = signupSchema.parse(req.body);
    const email = input.email.toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new HttpError(409, "An account with this email already exists");
    }

    const passwordHash = await bcrypt.hash(input.password, 10);

    // Role is always forced to `fan` on public signup (never trust client input).
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name: input.name,
        role: UserRole.fan,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });

    const token = signToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    res.cookie(SESSION_COOKIE, token, {
      ...sessionCookieOptions(),
      maxAge: SESSION_MAX_AGE_MS,
    });
    res.status(201).json({ token, user });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/auth/login", async (req, res, next) => {
  try {
    await applyAuthRateLimit(req, res, "login");
    const input = loginSchema.parse(req.body);
    const email = input.email.toLowerCase();

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new HttpError(401, "Invalid email or password");
    }
    if (user.suspendedAt) {
      throw new HttpError(403, "This account is suspended");
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new HttpError(401, "Invalid email or password");
    }

    const token = signToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    res.cookie(SESSION_COOKIE, token, {
      ...sessionCookieOptions(),
      maxAge: SESSION_MAX_AGE_MS,
    });
    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/auth/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions());
  res.status(204).end();
});

authRouter.get("/auth/me", requireAuth, (req, res) => {
  const user = req.user!;
  res.json({
    user: {
      id: user.sub,
      email: user.email,
      name: user.name,
      role: user.role,
    },
  });
});
