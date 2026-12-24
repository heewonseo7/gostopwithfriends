import { expect, test } from "vitest";
import {
  createDeck,
  startRound,
  getLegalActions,
  applyTurnAction,
  advanceUnscored,
  drawOnlyCredits,
  getTurnView,
  assertTurnState,
  calculateScore,
  settleStop,
  CARDS,
} from "../src/index.ts";
import type { CardId, OpeningState, TurnState } from "../src/index.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

const cards = ["hwatu-01-1", "hwatu-01-2", "hwatu-01-3", "hwatu-01-4"] as const;
const [a, b, c, d] = cards;
function fixture(bomb: boolean): TurnState {
  const draw = "hwatu-02-1";
  for (let seed = 0; seed < 1000; seed++) {
    const pool = createDeck(seededRandomInt(seed)).filter(
      (id) => !cards.some((c) => c === id) && id !== draw,
    );
    const table: CardId[] = bomb ? [d, ...pool.slice(0, 7)] : pool.slice(0, 8);
    const rest = pool.filter((id) => !table.includes(id));
    const opening: OpeningState = {
      mode: "matgo",
      phase: "opening",
      revision: 0,
      dealer: "A",
      currentPlayer: "A",
      players: [
        { id: "A", hand: [a, b, c, ...rest.slice(0, 7)], captured: [] },
        { id: "B", hand: bomb ? rest.slice(7, 17) : [d, ...rest.slice(7, 16)], captured: [] },
      ],
      table,
      deck: [draw, ...rest.slice(bomb ? 17 : 16)],
    };
    const state = startRound(opening);
    if (state.phase === "play_card") return state;
  }
  throw new Error("No fixture");
}
function resolvePending(state: TurnState): TurnState {
  return state.phase === "choose_match"
    ? applyTurnAction(state, state.currentPlayer, getLegalActions(state, state.currentPlayer)[0]!)
    : state;
}
function advanceOpponent(state: TurnState): TurnState {
  let next = advanceUnscored(resolvePending(state));
  next = applyTurnAction(next, next.currentPlayer, getLegalActions(next, next.currentPlayer)[0]!);
  return advanceUnscored(resolvePending(next));
}

test("shake is optional, reveals exactly the three cards and plays one", () => {
  const state = fixture(false);
  expect(getLegalActions(state, "A")).toContainEqual({ type: "shake", card: a });
  expect(getLegalActions(state, "A")).toContainEqual({ type: "play_card", card: a });
  expect(getLegalActions(state, "A")).not.toContainEqual({ type: "bomb", month: 1 });
  const next = applyTurnAction(state, "A", { type: "shake", card: a });
  expect(next.lastTurn).toMatchObject({ move: "shake", playedCards: [a], revealed: [a, b, c] });
  expect(next.abilities[0]!.shakenMonths).toEqual([1]);
  expect(next.players[0]!.hand).toHaveLength(9);
  expect(getTurnView(next, "B").abilities[0]!.revealed).toEqual([b, c]);
  expect(getTurnView(next, "B").lastTurn?.revealed).toEqual([a, b, c]);
  for (const hidden of next.players[0]!.hand.filter((id) => id !== b && id !== c))
    expect(JSON.stringify(getTurnView(next, "B"))).not.toContain(hidden);
  const later = advanceOpponent(next);
  expect(
    getLegalActions(later, "A").some(
      (action) => action.type === "shake" && [b, c].some((id) => id === action.card),
    ),
  ).toBe(false);
});

test("bomb captures all four and creates two draw-only credits", () => {
  const state = fixture(true);
  expect(getLegalActions(state, "A")).toContainEqual({ type: "bomb", month: 1 });
  expect(getLegalActions(state, "A")).not.toContainEqual({ type: "shake", card: a });
  const next = applyTurnAction(state, "A", { type: "bomb", month: 1 });
  expect(next.lastTurn?.playedCards).toEqual([a, b, c]);
  expect(next.lastTurn?.captured).toEqual(expect.arrayContaining([...cards]));
  expect(next.lastTurn?.specials).toContainEqual({ kind: "bomb", month: 1, piReward: 1 });
  expect(next.abilities[0]!.bombedMonths).toEqual([1]);
  expect(drawOnlyCredits(next.abilities[0]!)).toBe(2);
  expect(next.players[0]!.hand).toHaveLength(7);
  expect(next.deck).toHaveLength(19);
  assertTurnState(next);
});

test("draw-only credits spent on distinct later turns without changing hand size", () => {
  let state = advanceOpponent(applyTurnAction(fixture(true), "A", { type: "bomb", month: 1 }));
  const hand = [...state.players[0]!.hand];
  expect(getLegalActions(state, "A")).toContainEqual({ type: "draw_only" });
  const first = resolvePending(applyTurnAction(state, "A", { type: "draw_only" }));
  expect(first.players[0]!.hand).toEqual(hand);
  expect(first.lastTurn).toMatchObject({ move: "draw_only", played: null, playedCards: [] });
  expect(drawOnlyCredits(first.abilities[0]!)).toBe(1);
  state = advanceOpponent(first);
  const second = resolvePending(applyTurnAction(state, "A", { type: "draw_only" }));
  expect(second.players[0]!.hand).toEqual(hand);
  expect(drawOnlyCredits(second.abilities[0]!)).toBe(0);
  state = advanceOpponent(second);
  expect(getLegalActions(state, "A")).not.toContainEqual({ type: "draw_only" });
  expect(() => applyTurnAction(state, "A", { type: "draw_only" })).toThrow("Illegal");
});

test("reject illegal shake, bomb and draw-only requests", () => {
  const state = fixture(false);
  expect(() => applyTurnAction(state, "A", { type: "bomb", month: 1 })).toThrow();
  expect(() => applyTurnAction(state, "A", { type: "draw_only" })).toThrow();
  expect(() => applyTurnAction(state, "B", { type: "shake", card: a })).toThrow();
  const bomb = fixture(true);
  expect(() => applyTurnAction(bomb, "A", { type: "shake", card: a })).toThrow();
});

test("invalid credit balances detected", () => {
  const state = fixture(true);
  expect(() =>
    assertTurnState({
      ...state,
      abilities: [{ ...state.abilities[0]!, drawOnlyCount: 1 }, state.abilities[1]!],
    }),
  ).toThrow("Invalid special move history");
});

test("winner shake and bomb multipliers stack independently", () => {
  const gwang = CARDS.filter((c) => c.category === "gwang").map((c) => c.id);
  const declaration = { goCount: 0, lastGoScore: null };
  const winner = {
    id: "A",
    score: calculateScore(gwang.slice(0, 3)),
    declaration,
    shakeCount: 1,
    bombCount: 2,
  };
  const loser = {
    id: "B",
    score: calculateScore([gwang[3]!]),
    declaration,
    shakeCount: 3,
    bombCount: 1,
  };
  const result = settleStop("matgo", winner, [loser], false);
  expect(result.liabilities[0]!.multipliers).toEqual([
    { reason: "shake", factor: 2 },
    { reason: "bomb", factor: 4 },
  ]);
  expect(result.points).toEqual([
    { id: "A", delta: 24 },
    { id: "B", delta: -24 },
  ]);
});
