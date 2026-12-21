import { AppSetting } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";

export const DEFAULT_APP_SETTINGS = {
  id: "global",
  simulatorStatus: env.RUN_SIMULATOR ? "running" : "stopped",
  simulatorIntervalMs: 40_000,
  aiCommentaryEnabled: true,
  askMatchEnabled: true,
  aiModerationEnabled: true,
  announcement: null,
};

export type AppSettings = Pick<
  AppSetting,
  | "simulatorStatus"
  | "simulatorIntervalMs"
  | "aiCommentaryEnabled"
  | "askMatchEnabled"
  | "aiModerationEnabled"
  | "announcement"
>;

export async function getAppSettings(): Promise<AppSettings> {
  const settings = await prisma.appSetting.findUnique({ where: { id: "global" } });
  if (settings) return settings;
  return prisma.appSetting.create({ data: DEFAULT_APP_SETTINGS });
}

export async function updateAppSettings(
  data: Partial<AppSettings>,
): Promise<AppSettings> {
  return prisma.appSetting.upsert({
    where: { id: "global" },
    create: { ...DEFAULT_APP_SETTINGS, ...data },
    update: data,
  });
}
