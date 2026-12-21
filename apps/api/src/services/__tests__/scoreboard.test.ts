import { describe, expect, it } from "vitest";
import { ExtraType } from "@prisma/client";
import {
  buildScoreboardSummary,
  calculateRunRate,
  formatOvers,
  getNextBallPosition,
  isLegalDelivery,
} from "../scoreboard";

describe("scoreboard engine", () => {
  it("treats wides and no-balls as illegal deliveries", () => {
    expect(isLegalDelivery(ExtraType.none)).toBe(true);
    expect(isLegalDelivery(ExtraType.bye)).toBe(true);
    expect(isLegalDelivery(ExtraType.legbye)).toBe(true);
    expect(isLegalDelivery(ExtraType.wide)).toBe(false);
    expect(isLegalDelivery(ExtraType.noball)).toBe(false);
  });

  it("formats overs using legal balls only", () => {
    expect(formatOvers(0)).toBe("0.0");
    expect(formatOvers(1)).toBe("0.1");
    expect(formatOvers(5)).toBe("0.5");
    expect(formatOvers(6)).toBe("1.0");
    expect(formatOvers(10)).toBe("1.4");
    expect(formatOvers(120)).toBe("20.0");
  });

  it("calculates run rate safely when legalBalls is 0", () => {
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(1, 0)).toBe(0); // e.g., wide on first ball of innings
    expect(calculateRunRate(12, 6)).toBe(12);
    expect(calculateRunRate(45, 27)).toBe(10);
    expect(calculateRunRate(10, 4)).toBe(15);
    expect(calculateRunRate(23, 17)).toBe(8.12);
  });

  it("advances over position only on legal deliveries", () => {
    const ball1 = getNextBallPosition(0, true);
    expect(ball1).toEqual({
      overNumber: 1,
      ballInOver: 1,
      nextLegalBalls: 1,
      overCompleted: false,
    });

    const wide = getNextBallPosition(1, false);
    expect(wide).toEqual({
      overNumber: 1,
      ballInOver: 2,
      nextLegalBalls: 1,
      overCompleted: false,
    });

    const ball6 = getNextBallPosition(5, true);
    expect(ball6).toEqual({
      overNumber: 1,
      ballInOver: 6,
      nextLegalBalls: 6,
      overCompleted: true,
    });

    const over2Ball1 = getNextBallPosition(6, true);
    expect(over2Ball1).toEqual({
      overNumber: 2,
      ballInOver: 1,
      nextLegalBalls: 7,
      overCompleted: false,
    });
  });

  it("builds a complete scoreboard summary", () => {
    expect(buildScoreboardSummary(52, 2, 31)).toEqual({
      runs: 52,
      wickets: 2,
      legalBalls: 31,
      overs: "5.1",
      runRate: 10.06,
    });
  });
});
