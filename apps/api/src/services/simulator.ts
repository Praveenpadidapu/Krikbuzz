import { ExtraType, MatchStatus } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { DeliveryInput, recordDelivery } from "./ballWriter";
import { HttpError } from "../middleware/errorHandler";
import { getBattingOrder, getBowlingOrder } from "./lineups";

const WICKET_TYPES = ["caught", "bowled", "lbw", "caught behind"];

export const BALL_INTERVAL_MIN_MS = 30_000;
export const BALL_INTERVAL_MAX_MS = 40_000;

let tickCounter = 0;
let timer: NodeJS.Timeout | null = null;
let inFlight = false;
let running = false;
let intervalMs = BALL_INTERVAL_MAX_MS;
let simulatorStatus: "running" | "paused" | "stopped" = "stopped";

interface WeightedOutcome {
  weight: number;
  build: () => Omit<DeliveryInput, "matchId" | "batter" | "bowler">;
}

const OUTCOMES: WeightedOutcome[] = [
  { weight: 28, build: () => ({ runsBatter: 0, extraType: ExtraType.none }) },
  { weight: 30, build: () => ({ runsBatter: 1, extraType: ExtraType.none }) },
  { weight: 10, build: () => ({ runsBatter: 2, extraType: ExtraType.none }) },
  { weight: 2, build: () => ({ runsBatter: 3, extraType: ExtraType.none }) },
  { weight: 12, build: () => ({ runsBatter: 4, extraType: ExtraType.none }) },
  { weight: 6, build: () => ({ runsBatter: 6, extraType: ExtraType.none }) },
  { weight: 4, build: () => ({ runsBatter: 0, runsExtras: 1, extraType: ExtraType.wide }) },
  { weight: 2, build: () => ({ runsBatter: 0, runsExtras: 1, extraType: ExtraType.noball }) },
  {
    weight: 6,
    build: () => ({
      runsBatter: 0,
      extraType: ExtraType.none,
      isWicket: true,
      wicketType: WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)],
    }),
  },
];

const TOTAL_WEIGHT = OUTCOMES.reduce((sum, item) => sum + item.weight, 0);

function pickOutcome(): Omit<DeliveryInput, "matchId" | "batter" | "bowler"> {
  let roll = Math.random() * TOTAL_WEIGHT;
  for (const outcome of OUTCOMES) {
    roll -= outcome.weight;
    if (roll <= 0) return outcome.build();
  }
  return OUTCOMES[0].build();
}

export function generateSimulatedDelivery(
  matchId: string,
  innings = 1,
  active?: { batter: string; bowler: string },
  teams: { teamA: string; teamB: string } = { teamA: "India", teamB: "Australia" },
): DeliveryInput {
  tickCounter += 1;
  const battingTeam = innings === 1 ? teams.teamA : teams.teamB;
  const bowlingTeam = innings === 1 ? teams.teamB : teams.teamA;
  const batters = getBattingOrder(battingTeam);
  const bowlers = getBowlingOrder(bowlingTeam);

  const batter = active?.batter ?? batters[tickCounter % batters.length];
  const bowler = active?.bowler ?? bowlers[Math.floor(tickCounter / 6) % bowlers.length];

  return {
    matchId,
    batter,
    bowler,
    ...pickOutcome(),
  };
}

export function startSimulator(
  matchId = "demo",
  options: { force?: boolean; intervalMs?: number } = {},
): void {
  if (!env.RUN_SIMULATOR && !options.force) {
    console.log("Ball simulator disabled (RUN_SIMULATOR != true).");
    return;
  }
  if (options.intervalMs !== undefined) {
    intervalMs = Math.max(BALL_INTERVAL_MIN_MS, Math.min(BALL_INTERVAL_MAX_MS, options.intervalMs));
  }
  if (timer) return;
  running = true;
  simulatorStatus = "running";

  console.log(`Shared ball simulator started for match='${matchId}'.`);

  const scheduleNext = () => {
    if (!running) return;
    const delay =
      BALL_INTERVAL_MIN_MS +
      Math.random() * (intervalMs - BALL_INTERVAL_MIN_MS);
    timer = setTimeout(async () => {
      if (inFlight) {
        scheduleNext();
        return;
      }
      inFlight = true;
      try {
        const match = await prisma.match.findUnique({
          where: { id: matchId },
          select: { innings: true, cycle: true, teamA: true, teamB: true, status: true },
        });
        if (!match) {
          throw new HttpError(404, `Match '${matchId}' not found`);
        }
        if (match.status !== MatchStatus.live) return;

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
        const delivery = generateSimulatedDelivery(
          matchId,
          match.innings,
          { batter: state.striker, bowler: state.currentBowler },
          { teamA: match.teamA, teamB: match.teamB },
        );
        await recordDelivery(delivery);
      } catch (err) {
        console.error("Simulator tick error:", err);
      } finally {
        inFlight = false;
        scheduleNext();
      }
    }, delay);
  };

  scheduleNext();
}

export function stopSimulator(): void {
  running = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  simulatorStatus = "stopped";
}

export function pauseSimulator(): void {
  running = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  simulatorStatus = "paused";
}

export function getSimulatorState(): {
  status: "running" | "paused" | "stopped";
  intervalMs: number;
} {
  return { status: simulatorStatus, intervalMs };
}
