import { Server } from "node:http";
import bcrypt from "bcryptjs";
import { User, UserRole } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app";
import { env } from "../../config/env";
import { signToken } from "../../lib/jwt";
import { prisma } from "../../lib/prisma";
import { resetMemoryRateLimiter } from "../../services/rateLimiter";

describe("authentication and role enforcement", () => {
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    env.REDIS_URL = undefined;
    resetMemoryRateLimiter();
    server = createApp().listen(0);
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Test server did not bind to a TCP port");
    }
    baseUrl = `http://127.0.0.1:${address.port}/api`;
  });

  afterEach(async () => {
    env.REDIS_URL = process.env.REDIS_URL;
    vi.restoreAllMocks();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it("creates public signups as fans even if an admin role is submitted", async () => {
    const user: User = {
      id: "new-fan",
      email: "new-fan@example.com",
      passwordHash: "hashed-password",
      name: "New Fan",
      role: UserRole.fan,
      suspendedAt: null,
      chatMutedUntil: null,
      chatBannedAt: null,
      createdAt: new Date(),
    };
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue(null);
    const createUser = vi.spyOn(prisma.user, "create").mockResolvedValue(user);

    const response = await fetch(`${baseUrl}/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: user.email,
        name: user.name,
        password: "fan-password",
        role: "admin",
      }),
    });
    const payload = (await response.json()) as { token: string; user: { role: string } };

    expect(response.status).toBe(201);
    expect(payload.user.role).toBe(UserRole.fan);
    expect(payload.token).toBeTruthy();
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(response.headers.get("set-cookie")).toMatch(/SameSite=Lax/i);
    expect(createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ role: UserRole.fan }),
      }),
    );
  });

  it("logs in an existing user and returns the server-assigned role", async () => {
    const user: User = {
      id: "admin-1",
      email: "admin@example.com",
      passwordHash: await bcrypt.hash("admin-password", 4),
      name: "Match Admin",
      role: UserRole.admin,
      suspendedAt: null,
      chatMutedUntil: null,
      chatBannedAt: null,
      createdAt: new Date(),
    };
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue(user);

    const response = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password: "admin-password" }),
    });
    const payload = (await response.json()) as { token: string; user: { role: string } };

    expect(response.status).toBe(200);
    expect(payload.user.role).toBe(UserRole.admin);
    expect(payload.token).toBeTruthy();
    expect(response.headers.get("set-cookie")).toMatch(/krikbuzz_session=/);
  });

  it("uses secure cross-site cookies in production", async () => {
    const previousNodeEnv = env.NODE_ENV;
    env.NODE_ENV = "production";

    const user: User = {
      id: "production-fan",
      email: "production-fan@example.com",
      passwordHash: await bcrypt.hash("fan-password", 4),
      name: "Production Fan",
      role: UserRole.fan,
      suspendedAt: null,
      chatMutedUntil: null,
      chatBannedAt: null,
      createdAt: new Date(),
    };
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue(user);

    try {
      const response = await fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user.email, password: "fan-password" }),
      });

      expect(response.status).toBe(200);
      expect(response.headers.get("set-cookie")).toMatch(/SameSite=None/i);
      expect(response.headers.get("set-cookie")).toMatch(/;\s*Secure/i);
    } finally {
      env.NODE_ENV = previousNodeEnv;
    }
  });

  it("clears the secure session cookie on logout and protects favorites", async () => {
    const logout = await fetch(`${baseUrl}/auth/logout`, { method: "POST" });
    const favorites = await fetch(`${baseUrl}/favorites`);

    expect(logout.status).toBe(204);
    expect(logout.headers.get("set-cookie")).toMatch(/krikbuzz_session=;.*Expires=Thu, 01 Jan 1970/i);
    expect(favorites.status).toBe(401);
  });

  it("rejects unauthenticated and fan requests to the admin simulation route", async () => {
    const path = `${baseUrl}/matches/demo/simulate`;
    const headers = { "Content-Type": "application/json" };
    const unauthenticated = await fetch(path, {
      method: "POST",
      headers,
      body: JSON.stringify({ runsBatter: 4 }),
    });
    const fanToken = signToken({
      sub: "fan-1",
      email: "fan@example.com",
      name: "Fan",
      role: UserRole.fan,
    });
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
      id: "fan-1",
      email: "fan@example.com",
      name: "Fan",
      passwordHash: "unused",
      role: UserRole.fan,
      suspendedAt: null,
      chatMutedUntil: null,
      chatBannedAt: null,
      createdAt: new Date(),
    });
    const fanRequest = await fetch(path, {
      method: "POST",
      headers: { ...headers, Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ runsBatter: 4 }),
    });

    expect(unauthenticated.status).toBe(401);
    expect(fanRequest.status).toBe(403);
  });

  it("uses the current database role for protected admin routes", async () => {
    const adminToken = signToken({
      sub: "promoted-token",
      email: "former-admin@example.com",
      name: "Former Admin",
      role: UserRole.admin,
    });
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
      id: "promoted-token",
      email: "former-admin@example.com",
      name: "Former Admin",
      passwordHash: "unused",
      role: UserRole.fan,
      suspendedAt: null,
      chatMutedUntil: null,
      chatBannedAt: null,
      createdAt: new Date(),
    });

    const response = await fetch(`${baseUrl}/admin/users`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(response.status).toBe(403);
  });

  it("allows admins and denies fans on the server-protected settings route", async () => {
    const fanToken = signToken({
      sub: "settings-fan",
      email: "fan@example.com",
      name: "Fan",
      role: UserRole.fan,
    });
    const adminToken = signToken({
      sub: "settings-admin",
      email: "admin@example.com",
      name: "Admin",
      role: UserRole.admin,
    });
    const currentUser = vi.spyOn(prisma.user, "findUnique");
    currentUser.mockResolvedValueOnce({
      id: "settings-fan",
      email: "fan@example.com",
      name: "Fan",
      passwordHash: "unused",
      role: UserRole.fan,
      suspendedAt: null,
      chatMutedUntil: null,
      chatBannedAt: null,
      createdAt: new Date(),
    });
    currentUser.mockResolvedValueOnce({
      id: "settings-admin",
      email: "admin@example.com",
      name: "Admin",
      passwordHash: "unused",
      role: UserRole.admin,
      suspendedAt: null,
      chatMutedUntil: null,
      chatBannedAt: null,
      createdAt: new Date(),
    });
    vi.spyOn(prisma.appSetting, "findUnique").mockResolvedValue({
      id: "global",
      simulatorStatus: "stopped",
      simulatorIntervalMs: 3_000,
      aiCommentaryEnabled: true,
      askMatchEnabled: true,
      aiModerationEnabled: true,
      announcement: null,
      updatedAt: new Date(),
    });

    const fanResponse = await fetch(`${baseUrl}/admin/settings`, {
      headers: { Authorization: `Bearer ${fanToken}` },
    });
    const adminResponse = await fetch(`${baseUrl}/admin/settings`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    expect(fanResponse.status).toBe(403);
    expect(adminResponse.status).toBe(200);
  });
});
