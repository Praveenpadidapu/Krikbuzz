import { ExtraType } from "@prisma/client";
import { env } from "../config/env";
import { DeliveryInput, recordDelivery } from "./ballWriter";

const TEAM_A_BATTERS = [
  "R. Sharma",
  "V. Kohli",
  "S. Yadav",
  "H. Pandya",
  "R. Pant",
  "R. Jadeja",
  "A. Patel",
];

const TEAM_B_BATTERS = [
  "T. Head",
  "M. Marsh",
  "G. Maxwell",
  "M. Stoinis",
  "T. David",
  "P. Cummins",
  "M. Starc",
];

const TEAM_A_BOWLERS = ["J. Bumrah", "A. Singh", "M. Siraj", "K. Yadav", "H. Pandya"];
const TEAM_B_BOWLERS = ["P. Cummins", "M. Starc", "J. Hazlewood", "A. Zampa", "G. Maxwell"];

const WICKET_TYPES = ["caught", "bowled", "lbw", "caught behind"];

let tickCounter = 0;
let timer: NodeJS.Timeout | null = null;
let inFlight = false;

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
): DeliveryInput {
  tickCounter += 1;
  const batters = innings === 1 ? TEAM_A_BATTERS : TEAM_B_BATTERS;
  const bowlers = innings === 1 ? TEAM_B_BOWLERS : TEAM_A_BOWLERS;

  const batter = batters[tickCounter % batters.length];
  const bowler = bowlers[Math.floor(tickCounter / 6) % bowlers.length];

  return {
    matchId,
    batter,
    bowler,
    ...pickOutcome(),
  };
}

export function startSimulator(matchId = "demo"): void {
  if (!env.RUN_SIMULATOR) {
    console.log("Ball simulator disabled (RUN_SIMULATOR != true).");
    return;
  }
  if (timer) return;

  console.log(
    `Ball simulator started for match='${matchId}' (interval=${env.SIMULATOR_INTERVAL_MS}ms).`,
  );

  timer = setInterval(async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      const delivery = generateSimulatedDelivery(matchId);
      await recordDelivery(delivery);
    } catch (err) {
      console.error("Simulator tick error:", err);
    } finally {
      inFlight = false;
    }
  }, env.SIMULATOR_INTERVAL_MS);
}

export function stopSimulator(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
