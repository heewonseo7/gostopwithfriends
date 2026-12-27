import { describe, expect, it } from "vitest";
import { getCard } from "../../../packages/engine/src/cards.ts";
import { exampleScore, isLessonMatch, lessons, modes } from "../features/learn/lesson.ts";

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
