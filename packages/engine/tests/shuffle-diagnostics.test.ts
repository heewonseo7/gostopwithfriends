import { expect, test } from "vitest";
import { measureShuffle } from "../../../scripts/shuffle-diagnostics.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

test("all positions and ordered pairs are counted for both deck sizes", () => {
  for (const bonuses of [false, true]) {
    const result = measureShuffle(2000, seededRandomInt(123), bonuses);
    const n = bonuses ? 50 : 48;
    expect(result.deckSize).toBe(n);
    expect(result.uniqueDecks).toBe(2000);
    expect(result.duplicateDecks).toBe(0);
    expect(result.cardPositionFrequency).toHaveLength(n);
    expect(
      result.cardPositionFrequency.every(
        (p) => p.expected === 2000 / n && p.degreesOfFreedom === n - 1,
      ),
    ).toBe(true);
    expect(result.orderedFirstTwoFrequency.expected).toBe(2000 / (n * (n - 1)));
    expect(result.orderedFirstTwoFrequency.degreesOfFreedom).toBe(n * (n - 1) - 1);
  }
});

test("diagnostics identify a deliberately broken random source", () => {
  const result = measureShuffle(100, () => 0);
  expect(result.duplicateDecks).toBe(99);
  expect(result.uniqueDecks).toBe(1);
  expect(result.firstCardFrequency.min).toBe(0);
  expect(result.firstCardFrequency.max).toBe(100);
  expect(result.orderedFirstTwoFrequency.max).toBe(100);
});
