import { describe, expect, it } from "vitest";
import { Ball, ExtraType } from "@prisma/client";
import { buildFallbackCommentary } from "../aiCommentary";
import {
  answerQuestionDeterministically,
  buildMatchFactSheetFromBalls,
  isOutOfScopeQuestion,
} from "../matchFacts";
import { responseNumbersGrounded } from "../askMatch";

function makeBall(overrides: Partial<Ball>): Ball {
  return {
    id: `b-${overrides.seq ?? 1}`,
    matchId: "demo",
    seq: 1,
    cycle: 1,
    innings: 1,
    overNumber: 1,
    ballInOver: 1,
    batter: "V. Kohli",
    bowler: "P. Cummins",
    runsBatter: 0,
    runsExtras: 0,
    totalRuns: 0,
    extraType: ExtraType.none,
    isLegal: true,
    isWicket: false,
    wicketType: null,
    commentary: null,
    scoreRuns: 0,
    scoreWickets: 0,
    scoreLegalBalls: 1,
    createdAt: new Date("2026-12-21T12:00:00Z"),
    ...overrides,
  };
}

describe("AI commentary & grounded Ask the Match", () => {
  const sampleBalls: Ball[] = [
    makeBall({ seq: 1, batter: "V. Kohli", runsBatter: 4, totalRuns: 4, scoreRuns: 4, scoreLegalBalls: 1 }),
    makeBall({ seq: 2, batter: "V. Kohli", runsBatter: 6, totalRuns: 6, scoreRuns: 10, scoreLegalBalls: 2 }),
    makeBall({ seq: 3, batter: "R. Sharma", runsBatter: 1, totalRuns: 1, scoreRuns: 11, scoreLegalBalls: 3 }),
    makeBall({
      seq: 4,
      batter: "R. Sharma",
      bowler: "M. Starc",
      isWicket: true,
      wicketType: "bowled",
      scoreRuns: 11,
      scoreWickets: 1,
      scoreLegalBalls: 4,
    }),
  ];

  it("builds factual fallback commentary from ball data only", () => {
    const fourText = buildFallbackCommentary(sampleBalls[0]);
    expect(fourText).toContain("FOUR");
    expect(fourText).toContain("V. Kohli");
    expect(fourText).toContain("4/0");

    const wicketText = buildFallbackCommentary(sampleBalls[3]);
    expect(wicketText).toContain("WICKET");
    expect(wicketText).toContain("M. Starc");
    expect(wicketText).toContain("11/1");
  });

  it("computes exact top scorer and bowler facts", () => {
    const facts = buildMatchFactSheetFromBalls(
      { id: "demo", title: "India vs Australia", innings: 1 },
      sampleBalls,
    );

    expect(facts.score).toBe("11/1");
    expect(facts.overs).toBe("0.4");
    expect(facts.topBatters[0].name).toBe("V. Kohli");
    expect(facts.topBatters[0].runs).toBe(10);
    expect(facts.topBowlers[0].name).toBe("M. Starc");
    expect(facts.topBowlers[0].wickets).toBe(1);

    const topScorerAnswer = answerQuestionDeterministically("Who is the top scorer?", facts);
    expect(topScorerAnswer).toContain("V. Kohli");
    expect(topScorerAnswer).toContain("10 runs");
  });

  it("uses only the requested innings and calculates batting and bowling extras correctly", () => {
    const firstInnings = makeBall({
      seq: 1,
      innings: 1,
      runsBatter: 4,
      totalRuns: 4,
      scoreRuns: 4,
      scoreLegalBalls: 1,
    });
    const wide = makeBall({
      seq: 2,
      innings: 2,
      overNumber: 1,
      ballInOver: 1,
      extraType: ExtraType.wide,
      isLegal: false,
      runsExtras: 2,
      totalRuns: 2,
      scoreRuns: 2,
      scoreLegalBalls: 0,
    });
    const bye = makeBall({
      seq: 3,
      innings: 2,
      overNumber: 1,
      ballInOver: 1,
      extraType: ExtraType.bye,
      runsExtras: 3,
      totalRuns: 3,
      scoreRuns: 5,
      scoreLegalBalls: 1,
    });
    const noBall = makeBall({
      seq: 4,
      innings: 2,
      overNumber: 1,
      ballInOver: 2,
      extraType: ExtraType.noball,
      isLegal: false,
      runsExtras: 1,
      totalRuns: 1,
      scoreRuns: 6,
      scoreLegalBalls: 1,
    });
    const facts = buildMatchFactSheetFromBalls(
      { id: "demo", title: "India vs Australia", innings: 2 },
      [firstInnings, wide, bye, noBall],
    );

    expect(facts.score).toBe("6/0");
    expect(facts.totalBallsRecorded).toBe(3);
    expect(facts.topBatters[0].balls).toBe(2);
    expect(facts.topBowlers[0].runsConceded).toBe(3);
    expect(facts.extras).toEqual({
      wides: 2,
      noBalls: 1,
      byes: 3,
      legByes: 0,
      total: 6,
    });

    const emptyInnings = buildMatchFactSheetFromBalls(
      { id: "demo", title: "India vs Australia", innings: 2 },
      [firstInnings],
    );
    expect(emptyInnings.score).toBe("0/0");
    expect(emptyInnings.totalBallsRecorded).toBe(0);
  });

  it("keeps dismissal and not-out status consistent with the innings total", () => {
    const balls = [
      makeBall({ seq: 1, batter: "A. Batter", runsBatter: 4, totalRuns: 4, scoreRuns: 4, scoreLegalBalls: 1 }),
      makeBall({ seq: 2, batter: "A. Batter", runsBatter: 1, totalRuns: 1, scoreRuns: 5, scoreLegalBalls: 2 }),
      makeBall({
        seq: 3,
        batter: "B. Batter",
        isWicket: true,
        wicketType: "caught",
        scoreRuns: 5,
        scoreWickets: 1,
        scoreLegalBalls: 3,
      }),
      makeBall({
        seq: 4,
        batter: "C. Batter",
        extraType: ExtraType.bye,
        runsExtras: 1,
        totalRuns: 1,
        scoreRuns: 6,
        scoreWickets: 1,
        scoreLegalBalls: 4,
      }),
    ];
    const facts = buildMatchFactSheetFromBalls(
      { id: "demo", title: "India vs Australia", innings: 1 },
      balls,
    );
    const batterA = facts.topBatters.find(({ name }) => name === "A. Batter");
    const batterB = facts.topBatters.find(({ name }) => name === "B. Batter");

    expect(batterA).toMatchObject({ runs: 5, notOut: true, dismissal: null });
    expect(batterB?.dismissal).toContain("caught b");
    expect(facts.topBatters.reduce((total, batter) => total + batter.runs, 0) + facts.extras.total)
      .toBe(facts.runs);
    expect(facts.runs).toBe(6);
  });

  it("refuses out-of-scope questions and catches ungrounded numbers", () => {
    const facts = buildMatchFactSheetFromBalls(
      { id: "demo", title: "India vs Australia", innings: 1 },
      sampleBalls,
    );

    expect(isOutOfScopeQuestion("What is the weather in Mumbai?")).toBe(true);
    const refused = answerQuestionDeterministically("What is the weather in Mumbai?", facts);
    expect(refused.toLowerCase()).toContain("don't have data");

    // 10 is in facts, 999 is hallucinated!
    expect(responseNumbersGrounded("V. Kohli scored 10 runs.", facts)).toBe(true);
    expect(responseNumbersGrounded("V. Kohli scored 999 runs.", facts)).toBe(false);
  });
});
