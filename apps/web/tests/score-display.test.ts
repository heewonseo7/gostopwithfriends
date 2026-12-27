import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CARDS, BONUS_CARDS } from "../../../packages/engine/src/cards.ts";
import { calculateScore, settleStop } from "../../../packages/engine/src/scoring.ts";
import type { RoundResult, ScoredPlayer } from "../../../packages/engine/src/scoring.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import { captureDisplay, playerName, signedPoints } from "../lib/score-display.ts";
import { CaptureScores } from "../components/capture-scores.tsx";
import { RoundSettlement } from "../components/round-settlement.tsx";

const by = (category: string) => CARDS.filter((c) => c.category === category).map((c) => c.id);
const cup = CARDS.find((c) => c.tags.includes("cup"))!.id;
const pi = CARDS.filter((c) => c.piValue === 1).map((c) => c.id);
const tagged = (tag: string) => CARDS.filter((c) => c.tags.some((t) => t === tag)).map((c) => c.id);
const tags = ["godori", "hongdan", "chodan", "cheongdan"];
const group = (cards: string[]) => captureDisplay(cards, calculateScore(cards));
const scored = (id: string, ids: string[], goCount = 0): ScoredPlayer => ({
  id,
  score: calculateScore(ids),
  declaration: { goCount, lastGoScore: goCount ? 7 : null },
});
const zeroResult: RoundResult = {
  reason: "nagari",
  winners: [],
  liabilities: [],
  points: [
    { id: "a", delta: 0 },
    { id: "b", delta: 0 },
    { id: "c", delta: 0 },
  ],
};

function room(
  result: RoundResult | null = null,
  earlier: RoundResult[] = [],
  phase: RoomSnapshot["phase"] = result ? "round_over" : "playing",
) {
  const captured = [
    ...pi.slice(0, 9),
    cup,
    ...BONUS_CARDS.map((card) => card.id),
    ...tagged("godori"),
  ];
  return {
    self: "a",
    players: ["b", "a"],
    phase,
    view: {
      config: { players: ["a", "b", "c"] },
      roundNumber: earlier.length + 1,
      round: {
        previousDraw: true,
        players: [
          { id: "a", handCount: 2, captured },
          { id: "b", handCount: 3, captured: [] },
          { id: "c", handCount: 3, captured: [] },
        ],
        scores: [
          { ...scored("a", captured, 2), shakeCount: 1, bombCount: 0 },
          { ...scored("b", []), shakeCount: 0, bombCount: 0 },
          { ...scored("c", []), shakeCount: 0, bombCount: 0 },
        ],
        result,
      },
      history: [
        ...earlier.map((result, i) => ({ number: i + 1, result })),
        ...(result ? [{ number: earlier.length + 1, result }] : []),
      ],
    },
  } as unknown as RoomSnapshot;
}

describe("capture presentation", () => {
  it("partitions all captured cards into four categories without duplication", () => {
    const ids = [...CARDS, ...BONUS_CARDS].map((c) => c.id);
    const display = group(ids);
    expect(display.categories.map((c) => c.key)).toEqual(["gwang", "yeol", "tti", "pi"]);
    expect(display.categories.flatMap((c) => c.cards).sort()).toEqual([...ids].sort());
    expect(
      display.categories.reduce((n, c) => n + c.points, 0) +
        display.combinations.reduce((n, c) => n + c.points, 0),
    ).toBe(calculateScore(ids).total);
  });

  it("moves the cup to pi only when the server allocated it there", () => {
    const ids = [...pi.slice(0, 9), cup];
    const display = group(ids);
    expect(display.categories[3]).toMatchObject({ key: "pi", cards: ids, count: 11, points: 2 });
    expect(display.categories[1]!.cards).not.toContain(cup);
    const animal = group([
      ...by("yeol")
        .filter((id) => id !== cup)
        .slice(0, 4),
      cup,
    ]);
    expect(animal.categories[1]).toMatchObject({ key: "yeol", count: 5, points: 1 });
    expect(animal.categories[1]!.cards).toContain(cup);
    expect(animal.categories[3]!.cards).not.toContain(cup);
  });

  it("distinguishes ordinary, double and triple pi units from physical cards", () => {
    const double = CARDS.find((card) => card.piValue === 2)!;
    const display = group([pi[0]!, double.id, ...BONUS_CARDS.map((c) => c.id)]);
    expect(display.categories[3]).toMatchObject({ count: 8, points: 0 });
    expect(display.categories[3]!.cards).toHaveLength(4);
  });

  it("uses authoritative scores and cup assignment without recalculation", () => {
    const authoritative = {
      ...calculateScore([cup]),
      cupAs: "pi" as const,
      pi: 4,
      counts: { gwang: 0, yeol: 0, tti: 0, pi: 13 },
    };
    expect(captureDisplay([cup], authoritative).categories[3]).toMatchObject({
      cards: [cup],
      points: 4,
      count: 13,
    });
  });

  it("shows all completed combinations separately from category point totals", () => {
    const display = group(tags.flatMap(tagged));
    expect(display.combinations.map((c) => [c.key, c.points])).toEqual([
      ["godori", 5],
      ["hongdan", 3],
      ["chodan", 3],
      ["cheongdan", 3],
    ]);
    expect(group([]).combinations).toEqual([]);
  });

  it("renders visible capture scores, units, Go declarations and carryover", () => {
    const snapshot = room();
    const html = renderToStaticMarkup(createElement(CaptureScores, { room: snapshot }));
    expect(html.match(/data-testid="capture-player"/g)).toHaveLength(3);
    expect(html.match(/data-testid="round-score"/g)).toHaveLength(3);
    expect(html).toContain("16 units");
    expect(html).toContain("2 pi units");
    expect(html).toContain("Godori");
    expect(html).toContain("Last Go score");
    expect(html).toContain("Previous round drawn");
    expect(html).toContain("pi · 3");
  });
});

describe("settlement presentation", () => {
  it("renders net deltas, base, Go and stacked multipliers from a real engine result", () => {
    const winner = scored("a", [...by("gwang").slice(0, 3), ...pi.slice(0, 13)], 3);
    const result = settleStop("matgo", winner, [scored("b", pi.slice(13, 17))], true);
    const html = renderToStaticMarkup(createElement(RoundSettlement, { room: room(result) }));
    expect(html).toContain("+144 pts");
    expect(html).toContain("-144 pts");
    expect(html).toContain("Base 7");
    expect(html).toContain("Go bonus 2");
    expect(html).toContain("Pi-bak");
    expect(html).toContain("Gwang-bak");
    expect(html).toContain("Nagari carryover");
    expect(html).toContain("Go ×2");
  });

  it("renders payer redirection without changing the seat names or settlement values", () => {
    const gwang = by("gwang");
    const result = settleStop(
      "gostop",
      scored("a", gwang.slice(0, 3)),
      [scored("b", [gwang[3]!], 1), scored("c", [gwang[4]!])],
      false,
    );
    const html = renderToStaticMarkup(createElement(RoundSettlement, { room: room(result) }));
    expect(html).toContain("Player 3");
    expect(html).toContain("Paid by Player 2 (Go-bak liability)");
    expect(html).toContain("-6 pts");
    expect(html).toContain("0 pts");
    expect(playerName(room(result), "a")).toBe("Player 1 (you)");
  });

  it("renders a draw with side awards and no fabricated liability", () => {
    const result: RoundResult = {
      ...zeroResult,
      points: [
        { id: "a", delta: 6 },
        { id: "b", delta: -3 },
        { id: "c", delta: -3 },
      ],
      sideAwards: [{ turn: 0, reason: "first_ppeok", recipient: "a", pointsPerOpponent: 3 }],
    };
    const html = renderToStaticMarkup(createElement(RoundSettlement, { room: room(result) }));
    expect(html).toContain("Nagari · Draw");
    expect(html).toContain("Side awards (included in net points)");
    expect(html).toContain("+3 per opponent");
    expect(html).toContain("+6 pts");
    expect(html).not.toContain("Settlement by opponent");
  });

  it("renders multiple opening winners and exceptional outcomes", () => {
    const result: RoundResult = {
      ...zeroResult,
      reason: "opening_quads",
      winners: ["a", "b"],
      points: [
        { id: "a", delta: 5 },
        { id: "b", delta: 5 },
        { id: "c", delta: -10 },
      ],
    };
    const html = renderToStaticMarkup(
      createElement(RoundSettlement, {
        room: room(result, [{ ...zeroResult, reason: "heodang" }], "finished"),
      }),
    );
    expect(html).toContain("Opening four of a month");
    expect(html).toContain("Player 1 (you), Player 2");
    expect(html).toContain("-10 pts");
    expect(html).toContain("Heodang");
    expect(html.match(/data-testid="round-delta"/g)).toHaveLength(6);
  });

  it("shows previous rounds without repeating a current settlement or inventing one mid-round", () => {
    const previous = renderToStaticMarkup(
      createElement(RoundSettlement, { room: room(null, [zeroResult]) }),
    );
    expect(previous).toContain("Previous rounds (1)");
    expect(previous).not.toContain("Round 2 settlement");
    const current = renderToStaticMarkup(
      createElement(RoundSettlement, { room: room(zeroResult, [zeroResult]) }),
    );
    expect(current).toContain("Round 2 settlement");
    expect(current).toContain("Previous rounds (1)");
    expect(renderToStaticMarkup(createElement(RoundSettlement, { room: room() }))).toBe("");
    expect([signedPoints(3), signedPoints(0), signedPoints(-3)]).toEqual(["+3", "0", "-3"]);
  });
});
