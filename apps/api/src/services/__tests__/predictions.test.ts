import { describe, expect, it } from "vitest";
import { runsToBucket, scorePrediction } from "../predictions";

describe("predictions engine", () => {
  it("maps actual over runs to the right bucket", () => {
    expect(runsToBucket(0)).toBe("0-5");
    expect(runsToBucket(5)).toBe("0-5");
    expect(runsToBucket(6)).toBe("6-10");
    expect(runsToBucket(10)).toBe("6-10");
    expect(runsToBucket(11)).toBe("11+");
    expect(runsToBucket(24)).toBe("11+");
  });

  it("awards 10 points for exact match, 3 for adjacent, 0 for opposite", () => {
    // Exact matches
    expect(scorePrediction("0-5", 4)).toBe(10);
    expect(scorePrediction("6-10", 8)).toBe(10);
    expect(scorePrediction("11+", 16)).toBe(10);

    // Adjacent matches
    expect(scorePrediction("0-5", 6)).toBe(3);
    expect(scorePrediction("6-10", 5)).toBe(3);
    expect(scorePrediction("6-10", 11)).toBe(3);
    expect(scorePrediction("11+", 10)).toBe(3);

    // Opposite bucket matches
    expect(scorePrediction("0-5", 12)).toBe(0);
    expect(scorePrediction("11+", 3)).toBe(0);
  });
});
