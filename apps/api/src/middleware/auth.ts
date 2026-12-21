import { NextFunction, Request, Response } from "express";
import { UserRole } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AuthTokenPayload, verifyToken } from "../lib/jwt";

declare global {
  namespace Express {
    interface Request {
      user?: AuthTokenPayload;
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) return null;
  return token.trim();
}

function getSessionToken(req: Request): string | null {
  const sessionCookie = req.headers.cookie
    ?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("krikbuzz_session="))
    ?.slice("krikbuzz_session=".length);
  return sessionCookie || extractBearerToken(req);
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = getSessionToken(req);
  if (!token) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  try {
    const claims = verifyToken(token);
    void prisma.user
      .findUnique({
        where: { id: claims.sub },
        select: { id: true, email: true, name: true, role: true, suspendedAt: true },
      })
      .then((user) => {
        if (!user) {
          res.status(401).json({ error: "Invalid or expired session" });
          return;
        }
        if (user.suspendedAt) {
          res.status(403).json({ error: "This account is suspended" });
          return;
        }
        req.user = {
          sub: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        };
        next();
      })
      .catch(next);
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = getSessionToken(req);
  if (!token) {
    next();
    return;
  }

  try {
    const claims = verifyToken(token);
    void prisma.user
      .findUnique({
        where: { id: claims.sub },
        select: { id: true, email: true, name: true, role: true, suspendedAt: true },
      })
      .then((user) => {
        if (user && !user.suspendedAt) {
          req.user = {
            sub: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
          };
        }
        next();
      })
      .catch(next);
  } catch {
    next();
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: "Forbidden: insufficient permissions" });
      return;
    }
    next();
  };
}

export const requireAdmin = requireRole(UserRole.admin);
