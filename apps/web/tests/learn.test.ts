import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LearnScreen } from "../features/learn/learn-screen.tsx";
import { describe, expect, it } from "vitest";
import { CARD_IDS, getCard } from "../../../packages/engine/src/cards.ts";
import {
  applyRoundAction,
  getRoundActions,
  roundScores,
  startScoredRound,
} from "../../../packages/engine/src/round.ts";
import {
  earlierPairs,
  exampleCapture,
  lessonSets,
  practicePayments,
  exampleScore,
  isLessonMatch,
  lessons,
  modes,
} from "../features/learn/lesson.ts";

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
  it("links every chapter to its rule or playable example", () => {
    const html = renderToStaticMarkup(createElement(LearnScreen));
    for (const section of ["basics", "turn", "scoring", "go-stop", "practice", "special"]) {
      expect(html).toContain('href="#' + section + '"');
      expect(html).toContain('id="' + section + '"');
    }
    expect(html).toContain("March");
    expect(html).toContain("Cherry blossoms");
    expect(html).toContain('src="/assets/characters/fawn.svg"');
    expect(html).not.toMatch(/[←→↑↓]/);
  });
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

describe("one continuous Matgo turn", () => {
  it("uses the cards from the illustrated turn and leaves only the unmatched choices", () => {
    const [hand, field, stock, other] = turnExample;
    expect(lessons[0].source).toBe(hand.id);
    expect(lessons[1].source).toBe(stock.id);
    expect(lessons[0].options.filter((id) => id !== field.id)).toEqual(lessons[1].options);
    expect(lessons[1].options).toContain(other.id);
    expect(
      lessonSets
        .flatMap((set) => set.cards)
        .filter((id) => !earlierPairs.some((earlier) => earlier === id)),
    ).toEqual([stock.id, other.id]);
  });

  it("replays the turn and both payment paths through the scored round engine", () => {
    // The first four plays set up the illustrated hand. Other field cards stay out of the way.
    const hand = ["01-1", "03-1", "03-2", "11-1"].map((n) => "hwatu-" + n);
    const rival = ["12-1", "03-3", "11-2"].map((n) => "hwatu-" + n);
    const table = ["01-3", "02-3", "03-4", "04-3", "12-3", "05-1", "06-1", "07-1"].map(
      (n) => "hwatu-" + n,
    );
    const draws = ["02-1", "10-1", "04-1", "08-2", "08-1", "09-1", "12-4"].map((n) => "hwatu-" + n);
    const used = new Set([...hand, ...rival, ...table, ...draws]);
    const rest = CARD_IDS.filter((id) => !used.has(id));
    let state = startScoredRound({
      mode: "matgo",
      phase: "opening",
      revision: 0,
      dealer: "you",
      currentPlayer: "you",
      players: [
        { id: "you", hand: [...hand, ...rest.splice(0, 6)], captured: [] },
        { id: "rival", hand: [...rival, ...rest.splice(0, 7)], captured: [] },
      ],
      table,
      deck: [...draws, ...rest],
    });
    function play(card: string) {
      state = applyRoundAction(state, state.board.currentPlayer, { type: "play_card", card });
    }
    play(hand[0]!);
    play(rival[0]!);
    play(hand[1]!);
    play(rival[1]!);
    expect(state.board.players[0]!.captured).toEqual(expect.arrayContaining([...earlierPairs]));
    expect(roundScores(state)[0]!.score.total).toBe(0);
    expect(state.board.table).toEqual(expect.arrayContaining([...lessons[0].options]));
    expect(state.board.deck[0]).toBe(lessons[1].source);
    play(lessons[0].source);
    expect([...state.board.players[0]!.captured].sort()).toEqual([...exampleCapture].sort());
    expect(roundScores(state)[0]!.score).toEqual(exampleScore);
    expect(getRoundActions(state, "you")).toEqual([{ type: "go" }, { type: "stop" }]);
    expect(applyRoundAction(state, "you", { type: "stop" }).result?.liabilities).toEqual([
      practicePayments.stop,
    ]);
    expect(practicePayments.stop.points).toBe(8);
    state = applyRoundAction(state, "you", { type: "go" });
    expect(state.board.currentPlayer).toBe("rival");
    expect(getRoundActions(state, "you")).toEqual([]);
    play(rival[2]!);
    play(hand[3]!);
    expect(applyRoundAction(state, "you", { type: "stop" }).result?.liabilities).toEqual([
      practicePayments.go,
    ]);
    expect(practicePayments.go.points).toBe(10);
  });
});
