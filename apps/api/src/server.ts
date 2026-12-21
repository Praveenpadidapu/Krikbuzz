import http from "http";
import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { closeRedis, getRedis } from "./lib/redis";
import { wsHub } from "./ws/hub";
import { startSimulator, stopSimulator } from "./services/simulator";
import { registerPredictionScoringHook } from "./services/predictions";

async function main() {
  getRedis();
  registerPredictionScoringHook();

  const app = createApp();
  const server = http.createServer(app);
  const persistedSimulator = await prisma.appSetting.findUnique({
    where: { id: "global" },
    select: { simulatorStatus: true, simulatorIntervalMs: true },
  });

  wsHub.attach(server);

  server.listen(env.PORT, () => {
    console.log(`Krikbuzz API listening on http://localhost:${env.PORT}`);
    console.log(`WebSocket hub ready on ws://localhost:${env.PORT}/ws`);
    if (persistedSimulator?.simulatorStatus === "running") {
      startSimulator("demo", {
        force: true,
        intervalMs: persistedSimulator.simulatorIntervalMs,
      });
    } else if (!persistedSimulator) {
      startSimulator("demo");
    }
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    stopSimulator();
    wsHub.close();
    server.close(async () => {
      await closeRedis();
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch(async (err) => {
  console.error("Failed to start server:", err);
  stopSimulator();
  wsHub.close();
  await closeRedis();
  await prisma.$disconnect();
  process.exit(1);
});
