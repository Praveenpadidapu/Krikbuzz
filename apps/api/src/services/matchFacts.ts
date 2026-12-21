import { Ball, ExtraType } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { calculateRunRate, formatOvers } from "./scoreboard";

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
}

export interface BowlerStat {
  name: string;
  wickets: number;
  runsConceded: number;
  legalBalls: number;
  overs: string;
  economy: number;
}

export interface OverSummary {
  innings: number;
  overNumber: number;
  runs: number;
  wickets: number;
}

export interface MatchFactSheet {
  matchId: string;
  title: string;
  currentInnings: number;
  totalBallsRecorded: number;
  score: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  topBatters: BatterStat[];
  topBowlers: BowlerStat[];
  overSummaries: OverSummary[];
  fallOfWickets: Array<{
    seq: number;
    innings: number;
    over: string;
    batter: string;
    bowler: string;
    wicketType: string | null;
    score: string;
  }>;
  recentBalls: Array<{
    seq: number;
    over: string;
    batter: string;
    bowler: string;
    totalRuns: number;
    extraType: ExtraType;
    isWicket: boolean;
  }>;
}

/**
 * Computes exact, deterministic match statistics directly from stored balls.
 * Never estimates or extrapolates.
 */
export function buildMatchFactSheetFromBalls(
  match: { id: string; title: string; innings: number },
  balls: Ball[],
): MatchFactSheet {
  const inningsBalls = balls.filter((b) => b.innings === match.innings);
  const activeBalls = inningsBalls.length > 0 ? inningsBalls : balls;
  const latest = activeBalls[activeBalls.length - 1];

  const runs = latest?.scoreRuns ?? 0;
  const wickets = latest?.scoreWickets ?? 0;
  const legalBalls = latest?.scoreLegalBalls ?? 0;

  const battersMap = new Map<
    string,
    { runs: number; balls: number; fours: number; sixes: number }
  >();
  const bowlersMap = new Map<
    string,
    { wickets: number; runsConceded: number; legalBalls: number }
  >();
  const oversMap = new Map<string, OverSummary>();
  const fallOfWickets: MatchFactSheet["fallOfWickets"] = [];

  for (const ball of activeBalls) {
    // Batter stats (wides don't count as balls faced).
    const batter = battersMap.get(ball.batter) ?? {
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
    };
    batter.runs += ball.runsBatter;
    if (ball.extraType !== ExtraType.wide) {
      batter.balls += 1;
    }
    if (ball.runsBatter === 4) batter.fours += 1;
    if (ball.runsBatter === 6) batter.sixes += 1;
    battersMap.set(ball.batter, batter);

    // Bowler stats.
    const bowler = bowlersMap.get(ball.bowler) ?? {
      wickets: 0,
      runsConceded: 0,
      legalBalls: 0,
    };
    bowler.runsConceded += ball.totalRuns;
    if (ball.isLegal) bowler.legalBalls += 1;
    if (ball.isWicket) bowler.wickets += 1;
    bowlersMap.set(ball.bowler, bowler);

    // Over summary.
    const overKey = `${ball.innings}-${ball.overNumber}`;
    const overEntry = oversMap.get(overKey) ?? {
      innings: ball.innings,
      overNumber: ball.overNumber,
      runs: 0,
      wickets: 0,
    };
    overEntry.runs += ball.totalRuns;
    if (ball.isWicket) overEntry.wickets += 1;
    oversMap.set(overKey, overEntry);

    if (ball.isWicket) {
      fallOfWickets.push({
        seq: ball.seq,
        innings: ball.innings,
        over: formatOvers(ball.scoreLegalBalls),
        batter: ball.batter,
        bowler: ball.bowler,
        wicketType: ball.wicketType,
        score: `${ball.scoreRuns}/${ball.scoreWickets}`,
      });
    }
  }

  const topBatters: BatterStat[] = [...battersMap.entries()]
    .map(([name, s]) => ({
      name,
      runs: s.runs,
      balls: s.balls,
      fours: s.fours,
      sixes: s.sixes,
      strikeRate: s.balls > 0 ? Number(((s.runs / s.balls) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls);

  const topBowlers: BowlerStat[] = [...bowlersMap.entries()]
    .map(([name, s]) => ({
      name,
      wickets: s.wickets,
      runsConceded: s.runsConceded,
      legalBalls: s.legalBalls,
      overs: formatOvers(s.legalBalls),
      economy: calculateRunRate(s.runsConceded, s.legalBalls),
    }))
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);

  const recentBalls = activeBalls.slice(-6).map((b) => ({
    seq: b.seq,
    over: `${b.overNumber - 1}.${b.ballInOver}`,
    batter: b.batter,
    bowler: b.bowler,
    totalRuns: b.totalRuns,
    extraType: b.extraType,
    isWicket: b.isWicket,
  }));

  return {
    matchId: match.id,
    title: match.title,
    currentInnings: latest?.innings ?? match.innings,
    totalBallsRecorded: activeBalls.length,
    score: `${runs}/${wickets}`,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    topBatters,
    topBowlers,
    overSummaries: [...oversMap.values()],
    fallOfWickets,
    recentBalls,
  };
}

export async function getMatchFactSheet(matchId: string): Promise<MatchFactSheet | null> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true, title: true, innings: true },
  });
  if (!match) return null;

  const balls = await prisma.ball.findMany({
    where: { matchId },
    orderBy: { seq: "asc" },
  });

  return buildMatchFactSheetFromBalls(match, balls);
}

const OUT_OF_SCOPE_PATTERNS: RegExp[] = [
  /\b(weather|rain|temperature|forecast|humidity)\b/i,
  /\b(who will win|predict the winner|future|next match|odds|betting)\b/i,
  /\b(stadium capacity|pitch report|umpire|referee|ticket|tv channel|stream)\b/i,
  /\b(biography|age|wife|salary|net worth|birthday|career average|world cup history)\b/i,
  /\b(president|prime minister|capital of|recipe|code|stock price)\b/i,
];

export function isOutOfScopeQuestion(question: string): boolean {
  return OUT_OF_SCOPE_PATTERNS.some((pattern) => pattern.test(question));
}

export function answerQuestionDeterministically(
  question: string,
  facts: MatchFactSheet,
): string {
  const q = question.toLowerCase();

  if (isOutOfScopeQuestion(question)) {
    return "I can only answer questions using this match's recorded ball-by-ball data (scores, overs, run rate, batters, bowlers, and wickets). I don't have data to answer that question.";
  }

  if (facts.totalBallsRecorded === 0) {
    return "No deliveries have been recorded yet for this match, so there are no stats to report yet.";
  }

  if (/\b(top scorer|highest scorer|most runs|leading scorer|best batter|best batsman)\b/.test(q)) {
    const top = facts.topBatters[0];
    if (!top) return "No batting data is recorded yet.";
    return `The top scorer is ${top.name} with ${top.runs} runs off ${top.balls} ball(s) (${top.fours} fours, ${top.sixes} sixes, SR ${top.strikeRate}).`;
  }

  if (/\b(top bowler|most wickets|leading wicket|best bowler|wicket taker)\b/.test(q)) {
    const top = facts.topBowlers[0];
    if (!top) return "No bowling data is recorded yet.";
    return `The leading bowler is ${top.name} with ${top.wickets} wicket(s) for ${top.runsConceded} run(s) in ${top.overs} overs (economy ${top.economy}).`;
  }

  if (/\b(run rate|crr|scoring rate)\b/.test(q)) {
    return `The current run rate is ${facts.runRate} (${facts.score} in ${facts.overs} overs).`;
  }

  if (/\b(score|overs|how many runs)\b/.test(q)) {
    return `${facts.title}: ${facts.score} after ${facts.overs} overs (run rate ${facts.runRate}).`;
  }

  if (/\b(wicket|wickets|out|fall of wicket)\b/.test(q)) {
    if (facts.fallOfWickets.length === 0) {
      return `No wickets have fallen yet. Current score is ${facts.score} in ${facts.overs} overs.`;
    }
    const list = facts.fallOfWickets
      .map((w) => `${w.batter} b ${w.bowler} (${w.score} at ${w.over})`)
      .join("; ");
    return `${facts.wickets} wicket(s) have fallen: ${list}.`;
  }

  // Fallback: check if a specific player's name is mentioned.
  const matchedBatter = facts.topBatters.find((b) =>
    q.includes(b.name.toLowerCase()),
  );
  if (matchedBatter) {
    return `${matchedBatter.name} has scored ${matchedBatter.runs} runs off ${matchedBatter.balls} ball(s) (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes, SR ${matchedBatter.strikeRate}).`;
  }

  const matchedBowler = facts.topBowlers.find((b) =>
    q.includes(b.name.toLowerCase()),
  );
  if (matchedBowler) {
    return `${matchedBowler.name} has taken ${matchedBowler.wickets} wicket(s) for ${matchedBowler.runsConceded} run(s) in ${matchedBowler.overs} overs (economy ${matchedBowler.economy}).`;
  }

  return "I can't answer that specifically from the recorded match data. Try asking about the current score, run rate, top scorer, top bowler, or fall of wickets.";
}
