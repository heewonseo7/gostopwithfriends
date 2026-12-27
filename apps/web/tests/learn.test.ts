import { describe, expect, it } from "vitest";
import { getCard } from "../../../packages/engine/src/cards.ts";
import { exampleScore, isLessonMatch, lessons, modes } from "../features/learn/lesson.ts";

import {
  illustratedScores,
  monthFamilies,
  turnExample,
  turnStages,
} from "../features/learn/rulebook-data.ts";

describe("practice lesson", () => {
  it("offers exactly one same-month match per exercise", () => {
    lessons.forEach((lesson, index) => {
      const correct = lesson.options.filter((id) => isLessonMatch(index, id));
      expect(correct).toHaveLength(1);
      expect(getCard(correct[0]!).month).toBe(getCard(lesson.source).month);
      expect(isLessonMatch(index, "invalid")).toBe(false);
    });
    expect(isLessonMatch(100, "hwatu-01-1")).toBe(false);
  });

  it("uses real engine scoring and qualifies for both modes", () => {
    expect(exampleScore.gwang).toBe(3);
    expect(exampleScore.godori).toBe(5);
    expect(exampleScore.total).toBe(8);
    expect(exampleScore.total).toBeGreaterThanOrEqual(modes.matgo.stopThreshold);
    expect(exampleScore.total).toBeGreaterThanOrEqual(modes.gostop.stopThreshold);
  });
});

describe("illustrated guide", () => {
  it("covers every standard card exactly once by month", () => {
    expect(monthFamilies).toHaveLength(12);
    expect(monthFamilies.every((month) => month.cards.length === 4)).toBe(true);
    expect(new Set(monthFamilies.flatMap((month) => month.cards)).size).toBe(48);
  });

  it("derives its scoring labels from the engine", () => {
    expect(illustratedScores).toEqual({
      brights: 3,
      godori: 5,
      hongdan: 3,
      chodan: 3,
      cheongdan: 3,
      plainUnits: 3,
    });
  });
});

describe("animated turn example", () => {
  it("shows two distinct same-month pairs and keeps the stock concealed until the draw", () => {
    const [hand, field, stock, secondField] = turnExample;
    expect(getCard(hand.id).month).toBe(getCard(field.id).month);
    expect(getCard(stock.id).month).toBe(getCard(secondField.id).month);
    expect(getCard(hand.id).month).not.toBe(getCard(stock.id).month);
    expect(stock.positions.slice(0, 2)).toEqual(["stock", "stock"]);
    expect(new Set(turnExample.map((card) => card.id)).size).toBe(4);
    for (let i = 0; i < turnStages.length; i++) {
      expect(new Set(turnExample.map((card) => card.positions[i])).size).toBe(4);
    }
    expect(turnExample.every((card) => card.positions[3].startsWith("capture"))).toBe(true);
  });
});
