import { Ball, ExtraType, MatchStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { HttpError } from "../middleware/errorHandler";
import {
  buildScoreboardSummary,
  getNextBallPosition,
  isLegalDelivery,
  ScoreboardSummary,
} from "./scoreboard";
import { serializeBallEvent, wsHub } from "../ws/hub";
import { generateAndBroadcastCommentary } from "./aiCommentary";
import { generateInningsSummary } from "./inningsSummary";
import { getBattingOrder, getBowlingOrder } from "./lineups";

export interface DeliveryInput {
  matchId: string;
  batter: string;
  bowler: string;
  runsBatter: number;
  runsExtras?: number;
  extraType?: ExtraType;
  isWicket?: boolean;
  wicketType?: string | null;
  commentary?: string | null;
}

export interface RecordedDelivery {
  ball: Ball;
  scoreboard: ScoreboardSummary;
  overCompleted: boolean;
  inningsCompleted: boolean;
  matchCycleRolledOver: boolean;
}

export type OverCompletedListener = (payload: {
  matchId: string;
  cycle: number;
  innings: number;
  overNumber: number;
}) => Promise<void> | void;

const overCompletedListeners: OverCompletedListener[] = [];

export function onOverCompleted(listener: OverCompletedListener): void {
  overCompletedListeners.push(listener);
}

export async function recordDelivery(input: DeliveryInput): Promise<RecordedDelivery> {
  const extraType = input.extraType ?? ExtraType.none;
  const runsExtras = input.runsExtras ?? 0;
  const runsBatter = input.runsBatter;
  const totalRuns = runsBatter + runsExtras;
  const isLegal = isLegalDelivery(extraType);
  const isWicket = Boolean(input.isWicket);
  const wicketType = isWicket ? input.wicketType ?? "caught" : null;

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM matches WHERE id = ${input.matchId} FOR UPDATE`;
    const match = await tx.match.findUnique({ where: { id: input.matchId } });
    if (!match) {
      throw new HttpError(404, `Match '${input.matchId}' not found`);
    }
    if (match.status === MatchStatus.completed) {
      throw new HttpError(409, "Cannot record deliveries for a completed match");
    }

    const battingTeam = match.innings === 1 ? match.teamA : match.teamB;
    const bowlingTeam = match.innings === 1 ? match.teamB : match.teamA;
    const battingOrder = getBattingOrder(battingTeam);
    const bowlingOrder = getBowlingOrder(bowlingTeam);
    const state = await tx.inningsState.upsert({
      where: {
        matchId_cycle_innings: {
          matchId: match.id,
          cycle: match.cycle,
          innings: match.innings,
        },
      },
      update: {},
      create: {
        matchId: match.id,
        cycle: match.cycle,
        innings: match.innings,
        battingTeam,
        striker: input.batter,
        nonStriker: battingOrder.find((player) => player !== input.batter) ?? battingOrder[1],
        currentBowler: input.bowler,
      },
    });

    // Find latest ball for the current innings to compute accurate running totals.
    const latestBall = await tx.ball.findFirst({
      where: {
        matchId: match.id,
        cycle: match.cycle,
        innings: match.innings,
      },
      orderBy: { seq: "desc" },
    });

    const prevRuns = latestBall?.scoreRuns ?? 0;
    const prevWickets = latestBall?.scoreWickets ?? 0;
    const prevLegalBalls = latestBall?.scoreLegalBalls ?? 0;

    const position = getNextBallPosition(prevLegalBalls, isLegal);
    const nextSeq = match.lastSeq + 1;
    const nextScoreRuns = prevRuns + totalRuns;
    const nextScoreWickets = Math.min(10, prevWickets + (isWicket ? 1 : 0));
    const maxLegalBalls = match.oversLimit * 6;
    const inningsCompleted =
      nextScoreWickets >= 10 || position.nextLegalBalls >= maxLegalBalls;

    let nextStriker = input.batter || state.striker;
    let nextNonStriker = state.nonStriker;
    let nextBatterIndex = state.nextBatterIndex;
    let nextBowlerIndex = state.nextBowlerIndex;
    let nextBowler = input.bowler || state.currentBowler;
    if (isWicket) {
      nextStriker = battingOrder[nextBatterIndex] ?? nextStriker;
      nextBatterIndex += 1;
    } else {
      const completedRuns =
        extraType === ExtraType.wide
          ? 0
          : runsBatter +
            (extraType === ExtraType.bye || extraType === ExtraType.legbye
              ? runsExtras
              : 0);
      if (completedRuns % 2 === 1) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      }
    }

    if (position.overCompleted) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      nextBowler = bowlingOrder[nextBowlerIndex % bowlingOrder.length];
      nextBowlerIndex = (nextBowlerIndex + 1) % bowlingOrder.length;
    }

    let nextInnings = match.innings;
    let nextCycle = match.cycle;
    let matchCycleRolledOver = false;
    if (inningsCompleted) {
      if (match.innings === 1) {
        nextInnings = 2;
      } else {
        nextInnings = 1;
        nextCycle = match.cycle + 1;
        matchCycleRolledOver = true;
      }
    }

    const nextBattingTeam = nextInnings === 1 ? match.teamA : match.teamB;
    const nextBowlingTeam = nextInnings === 1 ? match.teamB : match.teamA;
    const eventStriker = inningsCompleted
      ? getBattingOrder(nextBattingTeam)[0]
      : nextStriker;
    const eventNonStriker = inningsCompleted
      ? getBattingOrder(nextBattingTeam)[1]
      : nextNonStriker;
    const eventBowler = inningsCompleted
      ? getBowlingOrder(nextBowlingTeam)[0]
      : nextBowler;

    const ball = await tx.ball.create({
      data: {
        matchId: match.id,
        seq: nextSeq,
        cycle: match.cycle,
        innings: match.innings,
        overNumber: position.overNumber,
        ballInOver: position.ballInOver,
        batter: input.batter,
        bowler: input.bowler,
        strikerAfter: eventStriker,
        nonStrikerAfter: eventNonStriker,
        currentBowlerAfter: eventBowler,
        runsBatter,
        runsExtras,
        totalRuns,
        extraType,
        isLegal,
        isWicket,
        wicketType,
        commentary: input.commentary ?? null,
        scoreRuns: nextScoreRuns,
        scoreWickets: nextScoreWickets,
        scoreLegalBalls: position.nextLegalBalls,
      },
    });

    await tx.inningsState.update({
      where: { id: state.id },
      data: {
        striker: nextStriker,
        nonStriker: nextNonStriker,
        currentBowler: nextBowler,
        nextBatterIndex,
        nextBowlerIndex,
        completed: inningsCompleted,
      },
    });

    if (inningsCompleted) {
      await tx.inningsState.upsert({
        where: {
          matchId_cycle_innings: {
            matchId: match.id,
            cycle: nextCycle,
            innings: nextInnings,
          },
        },
        update: {},
        create: {
          matchId: match.id,
          cycle: nextCycle,
          innings: nextInnings,
          battingTeam: nextBattingTeam,
          striker: eventStriker,
          nonStriker: eventNonStriker,
          currentBowler: eventBowler,
        },
      });
    }

    await tx.match.update({
      where: { id: match.id },
      data: {
        lastSeq: nextSeq,
        innings: nextInnings,
        cycle: nextCycle,
        status: MatchStatus.live,
      },
    });

    return {
      ball,
      scoreboard: buildScoreboardSummary(
        nextScoreRuns,
        nextScoreWickets,
        position.nextLegalBalls,
      ),
      overCompleted: position.overCompleted || inningsCompleted,
      inningsCompleted,
      matchCycleRolledOver,
    };
  });

  // Immediately fan out committed ball to all connected WebSocket clients (< 1s target).
  wsHub.broadcastBall(serializeBallEvent(result.ball));

  // Non-blocking AI commentary: generated strictly after broadcast and patched asynchronously.
  if (!result.ball.commentary) {
    void generateAndBroadcastCommentary(result.ball);
  }

  if (result.overCompleted) {
    for (const listener of overCompletedListeners) {
      try {
        await listener({
          matchId: result.ball.matchId,
          cycle: result.ball.cycle,
          innings: result.ball.innings,
          overNumber: result.ball.overNumber,
        });
      } catch (err) {
        console.error("Over-completed listener error:", err);
      }
    }
  }

  // G2: asynchronously generate 3-highlight innings summary when an innings ends.
  if (result.inningsCompleted) {
    void generateInningsSummary(
      result.ball.matchId,
      result.ball.cycle,
      result.ball.innings,
    ).catch((err) => {
      console.error("Innings summary error:", err);
    });
  }

  return result;
}
