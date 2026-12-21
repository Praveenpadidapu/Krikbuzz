import "dotenv/config";
import bcrypt from "bcryptjs";
import {
  ExtraType,
  MatchStatus,
  Prisma,
  PrismaClient,
  SeriesStatus,
  UserRole,
} from "@prisma/client";
import { getNextBallPosition, isLegalDelivery } from "../src/services/scoreboard";

const prisma = new PrismaClient();

interface FixtureSeed {
  id: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
  startTime: Date | null;
  venue: string;
}

interface SeriesSeed {
  id: string;
  name: string;
  season: string;
  format: string;
  startDate: Date;
  endDate: Date;
  status: SeriesStatus;
  teams: string[];
  fixtures: FixtureSeed[];
}

const completedDates = [
  new Date("2026-12-18T14:00:00.000Z"),
  new Date("2026-12-16T14:00:00.000Z"),
];

const seriesSeeds: SeriesSeed[] = [
  {
    id: "krikbuzz-demo-tour",
    name: "Krikbuzz Demo Tour",
    season: "2026–27",
    format: "T20",
    startDate: new Date("2026-12-16T00:00:00.000Z"),
    endDate: new Date("2026-12-30T00:00:00.000Z"),
    status: SeriesStatus.live,
    teams: ["India", "Australia", "Harbor Hawks", "Metro Strikers", "River Rangers", "Coastal Comets"],
    fixtures: [
      { id: "demo", teamA: "India", teamB: "Australia", status: MatchStatus.live, startTime: new Date("2026-12-21T14:00:00.000Z"), venue: "Melbourne Cricket Ground" },
      { id: "demo-upcoming-harbor-metro", teamA: "Harbor Hawks", teamB: "Metro Strikers", status: MatchStatus.upcoming, startTime: new Date("2026-12-23T13:30:00.000Z"), venue: "Harbour Oval" },
      { id: "demo-upcoming-river-coastal", teamA: "River Rangers", teamB: "Coastal Comets", status: MatchStatus.upcoming, startTime: new Date("2026-12-27T13:30:00.000Z"), venue: "Coastal Park" },
      { id: "demo-completed-harbor-coastal", teamA: "Harbor Hawks", teamB: "Coastal Comets", status: MatchStatus.completed, startTime: completedDates[0], venue: "Harbour Oval" },
      { id: "demo-completed-metro-river", teamA: "Metro Strikers", teamB: "River Rangers", status: MatchStatus.completed, startTime: completedDates[1], venue: "Metro Ground" },
    ],
  },
  {
    id: "asia-cup-t20-2026",
    name: "Asia Cup T20",
    season: "2026",
    format: "T20",
    startDate: new Date("2027-01-05T00:00:00.000Z"),
    endDate: new Date("2027-01-25T00:00:00.000Z"),
    status: SeriesStatus.upcoming,
    teams: ["India", "Pakistan", "Sri Lanka", "Bangladesh"],
    fixtures: [
      { id: "asia-cup-ind-pak", teamA: "India", teamB: "Pakistan", status: MatchStatus.upcoming, startTime: new Date("2027-01-06T14:00:00.000Z"), venue: "Colombo International Stadium" },
      { id: "asia-cup-sri-ban", teamA: "Sri Lanka", teamB: "Bangladesh", status: MatchStatus.upcoming, startTime: new Date("2027-01-07T14:00:00.000Z"), venue: "Kandy Cricket Ground" },
      { id: "asia-cup-ind-sri", teamA: "India", teamB: "Sri Lanka", status: MatchStatus.upcoming, startTime: new Date("2027-01-09T14:00:00.000Z"), venue: "Colombo International Stadium" },
    ],
  },
  {
    id: "world-odi-championship-2027",
    name: "World ODI Championship",
    season: "2027",
    format: "ODI",
    startDate: new Date("2027-02-01T00:00:00.000Z"),
    endDate: new Date("2027-03-15T00:00:00.000Z"),
    status: SeriesStatus.upcoming,
    teams: ["Australia", "England", "South Africa", "New Zealand"],
    fixtures: [
      { id: "odi-aus-eng", teamA: "Australia", teamB: "England", status: MatchStatus.upcoming, startTime: new Date("2027-02-03T04:00:00.000Z"), venue: "Sydney Cricket Ground" },
      { id: "odi-sa-nz", teamA: "South Africa", teamB: "New Zealand", status: MatchStatus.upcoming, startTime: new Date("2027-02-05T12:00:00.000Z"), venue: "Newlands" },
      { id: "odi-eng-sa", teamA: "England", teamB: "South Africa", status: MatchStatus.upcoming, startTime: new Date("2027-02-08T10:00:00.000Z"), venue: "Lord's" },
    ],
  },
  {
    id: "coastal-premier-league-2027",
    name: "Coastal Premier League",
    season: "2027",
    format: "T20",
    startDate: new Date("2027-03-01T00:00:00.000Z"),
    endDate: new Date("2027-03-20T00:00:00.000Z"),
    status: SeriesStatus.upcoming,
    teams: ["Coastal Comets", "Harbor Hawks", "Island Kings", "Bay Warriors"],
    fixtures: [
      { id: "coastal-comets-island", teamA: "Coastal Comets", teamB: "Island Kings", status: MatchStatus.upcoming, startTime: new Date("2027-03-02T13:00:00.000Z"), venue: "Coastal Park" },
      { id: "coastal-harbor-bay", teamA: "Harbor Hawks", teamB: "Bay Warriors", status: MatchStatus.upcoming, startTime: new Date("2027-03-04T13:00:00.000Z"), venue: "Harbour Oval" },
      { id: "coastal-island-harbor", teamA: "Island Kings", teamB: "Harbor Hawks", status: MatchStatus.upcoming, startTime: new Date("2027-03-06T13:00:00.000Z"), venue: "Island Ground" },
    ],
  },
];

function playerName(team: string, index: number): string {
  const knownPlayers: Record<string, string[]> = {
    India: ["R. Sharma", "V. Kohli", "S. Yadav", "H. Pandya", "R. Pant", "R. Jadeja", "A. Patel", "J. Bumrah", "M. Siraj", "K. Yadav", "A. Singh"],
    Australia: ["T. Head", "M. Marsh", "G. Maxwell", "M. Stoinis", "T. David", "P. Cummins", "M. Starc", "J. Hazlewood", "A. Zampa", "J. Inglis", "N. Lyon"],
  };
  return knownPlayers[team]?.[index] ?? `${team.split(" ")[0]} Player ${index + 1}`;
}

function generateCompletedInnings(
  matchId: string,
  teamA: string,
  teamB: string,
  innings: number,
  firstSeq: number,
): { balls: Prisma.BallCreateManyInput[]; runs: number; wickets: number; topScorer: string } {
  const battingTeam = innings === 1 ? teamA : teamB;
  const bowlingTeam = innings === 1 ? teamB : teamA;
  const batters = Array.from({ length: 11 }, (_, i) => playerName(battingTeam, i));
  const bowlers = Array.from({ length: 5 }, (_, i) => playerName(bowlingTeam, i + 6));
  const pattern = innings === 1 ? [1, 0, 2, 4, 0, 2] : [0, 1, 1, 4, 0, 1];
  const dismissalAt = new Set([18, 37, 59, 82, 102]);
  const batterRuns = new Map<string, number>();
  const balls: Prisma.BallCreateManyInput[] = [];
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let seq = firstSeq;
  let strikerIndex = 0;
  let nonStrikerIndex = 1;
  let nextBatterIndex = 2;
  let addedWide = false;
  let addedBye = false;

  while (legalBalls < 120) {
    const plannedLegal = legalBalls + 1;
    if (plannedLegal === 37 && !addedWide) {
      const position = getNextBallPosition(legalBalls, false);
      seq += 1;
      balls.push({
        id: `${matchId}-${innings}-${seq}`,
        matchId,
        seq,
        cycle: 1,
        innings,
        overNumber: position.overNumber,
        ballInOver: position.ballInOver,
        batter: batters[strikerIndex],
        bowler: bowlers[Math.floor(legalBalls / 6) % bowlers.length],
        runsBatter: 0,
        runsExtras: 1,
        totalRuns: 1,
        extraType: ExtraType.wide,
        isLegal: false,
        isWicket: false,
        wicketType: null,
        commentary: `${batters[strikerIndex]} leaves a wide outside off.`,
        scoreRuns: ++runs,
        scoreWickets: wickets,
        scoreLegalBalls: legalBalls,
      });
      addedWide = true;
      continue;
    }

    const wicket = dismissalAt.has(plannedLegal) && wickets < 9;
    const extraType = plannedLegal === 43 && !addedBye ? ExtraType.bye : ExtraType.none;
    const runsExtras = extraType === ExtraType.bye ? 1 : 0;
    if (runsExtras) addedBye = true;
    const runsBatter = wicket ? 0 : pattern[(legalBalls + innings) % pattern.length];
    const totalRuns = runsBatter + runsExtras;
    const batter = batters[strikerIndex];
    const bowler = bowlers[Math.floor(legalBalls / 6) % bowlers.length];
    const position = getNextBallPosition(legalBalls, true);
    seq += 1;
    legalBalls = position.nextLegalBalls;
    runs += totalRuns;
    batterRuns.set(batter, (batterRuns.get(batter) ?? 0) + runsBatter);
    if (wicket) wickets += 1;
    balls.push({
      id: `${matchId}-${innings}-${seq}`,
      matchId,
      seq,
      cycle: 1,
      innings,
      overNumber: position.overNumber,
      ballInOver: position.ballInOver,
      batter,
      bowler,
      runsBatter,
      runsExtras,
      totalRuns,
      extraType,
      isLegal: true,
      isWicket: wicket,
      wicketType: wicket ? "caught" : null,
      commentary: wicket
        ? `${batter} is caught by the keeper off ${bowler}.`
        : `${batter} scores ${totalRuns} run${totalRuns === 1 ? "" : "s"}.`,
      scoreRuns: runs,
      scoreWickets: wickets,
      scoreLegalBalls: legalBalls,
    });

    if (wicket) {
      strikerIndex = Math.min(nextBatterIndex, batters.length - 1);
      nextBatterIndex += 1;
    } else if (totalRuns % 2 === 1) {
      [strikerIndex, nonStrikerIndex] = [nonStrikerIndex, strikerIndex];
    }
    if (position.overCompleted) {
      [strikerIndex, nonStrikerIndex] = [nonStrikerIndex, strikerIndex];
    }
  }

  const topScorer = [...batterRuns.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? batters[0];
  return { balls, runs, wickets, topScorer };
}

interface TeamStanding {
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  runsFor: number;
  ballsFaced: number;
  runsAgainst: number;
  ballsBowled: number;
}

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "admin@krikbuzz.live").toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const fanEmail = (process.env.SEED_FAN_EMAIL || "fan@krikbuzz.live").toLowerCase();
  const fanPassword = process.env.SEED_FAN_PASSWORD;

  if (!adminPassword) {
    throw new Error("SEED_ADMIN_PASSWORD must be set before seeding the admin account.");
  }
  const adminHash = await bcrypt.hash(adminPassword, 10);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash: adminHash,
      name: "Match Admin",
      role: UserRole.admin,
    },
  });

  if (fanPassword) {
    const fanHash = await bcrypt.hash(fanPassword, 10);
    await prisma.user.upsert({
      where: { email: fanEmail },
      update: {},
      create: {
        email: fanEmail,
        passwordHash: fanHash,
        name: "Demo Fan",
        role: UserRole.fan,
      },
    });
  }

  for (const seriesSeed of seriesSeeds) {
    const { fixtures: _fixtures, ...seriesData } = seriesSeed;
    await prisma.series.upsert({
      where: { id: seriesSeed.id },
      update: {
        name: seriesSeed.name,
        season: seriesSeed.season,
        format: seriesSeed.format,
        startDate: seriesSeed.startDate,
        endDate: seriesSeed.endDate,
        status: seriesSeed.status,
        teams: seriesSeed.teams,
      },
      create: seriesData,
    });

    for (const teamName of seriesSeed.teams) {
      const teamId = teamName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      await prisma.team.upsert({
        where: { id: teamId },
        update: { name: teamName },
        create: { id: teamId, name: teamName, shortName: teamName.slice(0, 3).toUpperCase() },
      });
      for (let i = 0; i < 2; i += 1) {
        const playerId = `${teamId}-player-${i + 1}`;
        await prisma.player.upsert({
          where: { id: playerId },
          update: { name: playerName(teamName, i), teamId },
          create: { id: playerId, name: playerName(teamName, i), role: i === 0 ? "Batter" : "Bowler", teamId },
        });
      }
    }

    for (const fixture of seriesSeed.fixtures) {
      const isDemo = fixture.id === "demo";
      const match = await prisma.match.upsert({
        where: { id: fixture.id },
        update: {
          title: `${fixture.teamA} vs ${fixture.teamB}${isDemo ? " — Live Demo T20" : ""}`,
          teamA: fixture.teamA,
          teamB: fixture.teamB,
          venue: fixture.venue,
          startTime: fixture.startTime,
          scheduledAt: fixture.startTime,
          format: seriesSeed.format,
          seriesId: seriesSeed.id,
          status: fixture.status,
          ...(fixture.status === MatchStatus.completed
            ? { innings: 2, oversLimit: 20 }
            : {}),
        },
        create: {
          id: fixture.id,
          title: `${fixture.teamA} vs ${fixture.teamB}${isDemo ? " — Live Demo T20" : ""}`,
          teamA: fixture.teamA,
          teamB: fixture.teamB,
          venue: fixture.venue,
          startTime: fixture.startTime,
          scheduledAt: fixture.startTime,
          format: seriesSeed.format,
          seriesId: seriesSeed.id,
          status: fixture.status,
          innings: fixture.status === MatchStatus.completed ? 2 : 1,
          oversLimit: 20,
          cycle: 1,
        },
      });

      if (fixture.status === MatchStatus.completed) {
        const existing = await prisma.ball.count({ where: { matchId: match.id, cycle: 1 } });
        if (existing === 0) {
          const firstInnings = generateCompletedInnings(match.id, fixture.teamA, fixture.teamB, 1, 0);
          const secondInnings = generateCompletedInnings(
            match.id,
            fixture.teamA,
            fixture.teamB,
            2,
            firstInnings.balls.length,
          );
          await prisma.ball.createMany({ data: [...firstInnings.balls, ...secondInnings.balls] });
          const result = firstInnings.runs > secondInnings.runs
            ? `${fixture.teamA} won by ${firstInnings.runs - secondInnings.runs} runs (sample result)`
            : `${fixture.teamB} won by ${Math.max(1, 10 - secondInnings.wickets)} wickets (sample result)`;
          await prisma.match.update({
            where: { id: match.id },
            data: {
              lastSeq: firstInnings.balls.length + secondInnings.balls.length,
              teamAScore: `${firstInnings.runs}/${firstInnings.wickets} (20.0 ov)`,
              teamBScore: `${secondInnings.runs}/${secondInnings.wickets} (20.0 ov)`,
              result,
              playerOfMatch: firstInnings.topScorer,
            },
          });
        }
      }

      const standings = new Map<string, TeamStanding>(
        seriesSeed.teams.map((teamName) => [
          teamName,
          {
            played: 0,
            won: 0,
            lost: 0,
            tied: 0,
            points: 0,
            runsFor: 0,
            ballsFaced: 0,
            runsAgainst: 0,
            ballsBowled: 0,
          },
        ]),
      );
      const completedMatches = await prisma.match.findMany({
        where: { seriesId: seriesSeed.id, status: MatchStatus.completed },
        select: { id: true, cycle: true, teamA: true, teamB: true },
      });
      for (const completedMatch of completedMatches) {
        const [firstInnings, secondInnings] = await Promise.all([
          prisma.ball.findFirst({
            where: { matchId: completedMatch.id, cycle: completedMatch.cycle, innings: 1 },
            orderBy: { seq: "desc" },
            select: { scoreRuns: true, scoreLegalBalls: true },
          }),
          prisma.ball.findFirst({
            where: { matchId: completedMatch.id, cycle: completedMatch.cycle, innings: 2 },
            orderBy: { seq: "desc" },
            select: { scoreRuns: true, scoreLegalBalls: true },
          }),
        ]);
        if (!firstInnings || !secondInnings) continue;

        const teamA = standings.get(completedMatch.teamA);
        const teamB = standings.get(completedMatch.teamB);
        if (!teamA || !teamB) continue;
        teamA.played += 1;
        teamB.played += 1;
        teamA.runsFor += firstInnings.scoreRuns;
        teamA.ballsFaced += firstInnings.scoreLegalBalls;
        teamA.runsAgainst += secondInnings.scoreRuns;
        teamA.ballsBowled += secondInnings.scoreLegalBalls;
        teamB.runsFor += secondInnings.scoreRuns;
        teamB.ballsFaced += secondInnings.scoreLegalBalls;
        teamB.runsAgainst += firstInnings.scoreRuns;
        teamB.ballsBowled += firstInnings.scoreLegalBalls;

        if (firstInnings.scoreRuns === secondInnings.scoreRuns) {
          teamA.tied += 1;
          teamB.tied += 1;
          teamA.points += 1;
          teamB.points += 1;
        } else {
          const winner = firstInnings.scoreRuns > secondInnings.scoreRuns ? teamA : teamB;
          const loser = winner === teamA ? teamB : teamA;
          winner.won += 1;
          winner.points += 2;
          loser.lost += 1;
        }
      }

      for (const [teamName, standing] of standings) {
        const scoringOvers = standing.ballsFaced > 0 ? standing.ballsFaced / 6 : 0;
        const bowlingOvers = standing.ballsBowled > 0 ? standing.ballsBowled / 6 : 0;
        const netRunRate =
          scoringOvers > 0 && bowlingOvers > 0
            ? Number(
                (
                  standing.runsFor / scoringOvers -
                  standing.runsAgainst / bowlingOvers
                ).toFixed(3),
              )
            : 0;
        const { played, won, lost, tied, points } = standing;
        await prisma.pointsTableEntry.upsert({
          where: { seriesId_teamName: { seriesId: seriesSeed.id, teamName } },
          update: { played, won, lost, tied, points, netRunRate },
          create: { seriesId: seriesSeed.id, teamName, played, won, lost, tied, points, netRunRate },
        });
      }
    }
  }

  console.log("Seed complete: four series, 14 matches, sample scorecards, teams, players, and auth users are ready.");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
