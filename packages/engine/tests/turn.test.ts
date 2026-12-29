import { describe, expect, test } from "vitest";
import {
  CARD_IDS,
  createDeck,
  deal,
  startRound,
  applyTurnAction,
  advanceUnscored,
  assertTurnState,
  getLegalActions,
  getTurnView,
  matchingCards,
} from "../src/index.ts";
import type { CardId, OpeningState, TurnState } from "../src/index.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

const id = (month: number, n: number) => `hwatu-${String(month).padStart(2, "0")}-${n}`;
const A = id(1, 1);
const B = id(1, 2);
const C = id(1, 3);
const D = id(1, 4);

function fixture(table: CardId[], played: CardId, drawn: CardId): TurnState {
  const blocked = new Set([...table, played, drawn]);
  for (let seed = 0; seed < 1000; seed++) {
    const rest = createDeck(seededRandomInt(seed)).filter((c) => !blocked.has(c));
    // Fill the table without modifying the forced match pattern or creating stock matches.
    const unavailable = new Set([played.slice(0, 8), drawn.slice(0, 8)]);
    const fillers = rest.filter((c) => !unavailable.has(c.slice(0, 8))).slice(0, 8 - table.length);
    const fullTable = [...table, ...fillers];
    const pool = rest.filter((c) => !fillers.includes(c));
    const opening: OpeningState = {
      mode: "matgo",
      phase: "opening",
      revision: 0,
      dealer: "A",
      currentPlayer: "A",
      players: [
        { id: "A", hand: [played, ...pool.slice(0, 9)], captured: [] },
        { id: "B", hand: pool.slice(9, 19), captured: [] },
      ],
      table: fullTable,
      deck: [drawn, ...pool.slice(19)],
    };
    const state = startRound(opening);
    if (state.phase === "play_card") return state;
  }
  throw new Error("No fixture");
}

describe("normal turn resolution", () => {
  test("opening table quads require redeal, dealer stays unchanged", () => {
    const state = startRound(
      deal({ mode: "matgo", players: ["A", "B"], dealer: "A", deck: CARD_IDS }),
    );
    expect(["opening_quads", "redeal_required"]).toContain(state.phase);
    expect(getLegalActions(state, "A")).toEqual([]);
  });
  test("no match with either card leaves both on table", () => {
    const state = fixture([], A, id(2, 1));
    const next = applyTurnAction(state, "A", { type: "play_card", card: A });
    expect(next.phase).toBe("turn_complete");
    expect(next.table).toEqual(expect.arrayContaining([A, id(2, 1)]));
    expect(next.lastTurn?.captured).toEqual([]);
    expect(state.players[0]!.hand).toContain(A);
  });
  test("single match capture and turn advancement", () => {
    const state = fixture([B], A, id(2, 1));
    const next = applyTurnAction(state, "A", { type: "play_card", card: A });
    expect(next.lastTurn?.captured).toEqual([A, B]);
    expect(next.table).not.toContain(B);
    const advanced = advanceUnscored(next);
    expect(advanced.currentPlayer).toBe("B");
    expect(advanced.turn).toBe(1);
  });
  test("hand choice required for two possible matches", () => {
    const state = fixture([B, C], A, id(2, 1));
    expect(
      getLegalActions(state, "A").filter((a) => a.type === "play_card" && a.card === A),
    ).toEqual([
      { type: "play_card", card: A, target: B },
      { type: "play_card", card: A, target: C },
    ]);
    expect(() => applyTurnAction(state, "A", { type: "play_card", card: A })).toThrow("Illegal");
    const next = applyTurnAction(state, "A", { type: "play_card", card: A, target: C });
    expect(next.lastTurn?.captured).toEqual([A, C]);
    expect(next.table).toContain(B);
  });
  test("stock choice pauses until correct match", () => {
    const x = id(2, 1),
      y = id(2, 2),
      z = id(2, 3);
    const state = fixture([B, y, z], A, x);
    const pending = applyTurnAction(state, "A", { type: "play_card", card: A });
    expect(pending.phase).toBe("choose_match");
    expect(pending.pending).toEqual({ card: x, options: [y, z] });
    expect(() => applyTurnAction(pending, "B", { type: "choose_match", target: y })).toThrow(
      "Illegal",
    );
    expect(() => applyTurnAction(pending, "A", { type: "choose_match", target: B })).toThrow(
      "Illegal",
    );
    const next = applyTurnAction(pending, "A", { type: "choose_match", target: z });
    expect(next.lastTurn?.captured).toEqual([A, B, x, z]);
    expect(next.phase).toBe("turn_complete");
  });
  test("opening triple captured as full stack", () => {
    const state = fixture([B, C, D], A, id(2, 1));
    expect(state.stacks).toContainEqual({ month: 1, owner: null });
    const next = applyTurnAction(state, "A", { type: "play_card", card: A });
    expect(next.lastTurn?.captured).toEqual([A, B, C, D]);
    expect(next.lastTurn?.specials).toContainEqual({
      kind: "stack_capture",
      month: 1,
      piReward: 1,
    });
    expect(next.stacks.some((s) => s.month === 1)).toBe(false);
  });
  test("jjok captures played and drawn card", () => {
    const next = applyTurnAction(fixture([], A, B), "A", { type: "play_card", card: A });
    expect(next.lastTurn?.captured).toEqual([A, B]);
    expect(next.lastTurn?.specials).toContainEqual({ kind: "jjok", month: 1, piReward: 1 });
  });
  test("ppeok leaves three cards and records creator", () => {
    const next = applyTurnAction(fixture([B], A, C), "A", { type: "play_card", card: A });
    expect(next.lastTurn?.captured).toEqual([]);
    expect(matchingCards(next.table, D)).toHaveLength(3);
    expect(next.stacks).toContainEqual({ month: 1, owner: "A" });
    expect(next.lastTurn?.specials).toContainEqual({ kind: "ppeok", month: 1, piReward: 0 });
  });
  test("ttadak captures four regardless of chosen pair", () => {
    const next = applyTurnAction(fixture([B, C], A, D), "A", {
      type: "play_card",
      card: A,
      target: B,
    });
    expect(next.lastTurn?.captured).toHaveLength(4);
    expect(next.lastTurn?.specials).toContainEqual({ kind: "ttadak", month: 1, piReward: 1 });
  });
  test("wrong actor, wrong card, extra target and repeat all rejected", () => {
    const state = fixture([B], A, id(2, 1));
    expect(() => applyTurnAction(state, "B", { type: "play_card", card: A })).toThrow();
    expect(() => applyTurnAction(state, "A", { type: "play_card", card: B })).toThrow();
    expect(() => applyTurnAction(state, "A", { type: "play_card", card: A, target: B })).toThrow();
    const next = applyTurnAction(state, "A", { type: "play_card", card: A });
    expect(() => applyTurnAction(next, "A", { type: "play_card", card: A })).toThrow();
  });
  test("view exposes choice and public cards, but no opponent hands or stock", () => {
    const state = fixture([B], A, id(2, 1));
    const view = getTurnView(state, "A");
    expect(view).not.toHaveProperty("deck");
    expect(view.players.every((p) => !("hand" in p))).toBe(true);
    const payload = JSON.stringify(view);
    for (const card of [...state.deck, ...state.players[1]!.hand])
      expect(payload).not.toContain(card);
    expect(getTurnView(state, "B").legalActions).toEqual([]);
  });
  test("seeded complete unscored capture passes across both modes", () => {
    const seen = new Set<string>();
    let completed = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const mode = seed % 2 === 0 ? "matgo" : "gostop";
      const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
      const rng = seededRandomInt(seed);
      let state = startRound(deal({ mode, players, dealer: "A", deck: createDeck(rng) }));
      if (state.phase !== "play_card") continue;
      for (let step = 0; step < 100 && state.phase !== "exhausted"; step++) {
        if (state.phase === "turn_complete") {
          for (const event of state.lastTurn!.specials) seen.add(event.kind);
          if (state.deck.length === 0)
            for (const e of state.lastTurn!.specials) {
              if (["jjok", "ttadak", "sweep"].includes(e.kind)) expect(e.piReward).toBe(0);
            }
          state = advanceUnscored(state);
        } else {
          const actions = getLegalActions(state, state.currentPlayer);
          expect(actions.length).toBeGreaterThan(0);
          state = applyTurnAction(state, state.currentPlayer, actions[rng(actions.length)]!);
        }
        assertTurnState(state);
      }
      expect(state.phase).toBe("exhausted");
      expect(state.players.flatMap((p) => p.captured)).toHaveLength(48);
      completed++;
    }
    expect(completed).toBeGreaterThan(900);
    expect([...seen].sort()).toEqual([
      "bomb",
      "ja_ppeok",
      "jjok",
      "ppeok",
      "shake",
      "stack_capture",
      "sweep",
      "ttadak",
    ]);
  }, 15000);
});

describe("Pagat last-turn rewards", () => {
  function last(table: CardId[], drawn: CardId, owner?: string) {
    const left = new Set([...table, drawn, A]);
    const state: TurnState = {
      ...fixture([], A, id(2, 1)),
      currentPlayer: "B",
      turn: 19,
      revision: 39,
      table,
      deck: [drawn],
      stacks: owner ? [{ month: 1, owner }] : [],
      players: [
        { id: "A", hand: [], captured: CARD_IDS.filter((card) => !left.has(card)) },
        { id: "B", hand: [A], captured: [] },
      ],
    };
    const action = getLegalActions(state, "B").find((a) => a.type === "play_card")!;
    const next = applyTurnAction(state, "B", action);
    expect(next.table).toEqual([]);
    expect(next.deck).toEqual([]);
    return next.lastTurn!.specials;
  }
  test("automatic pairs do not steal pi on the final draw", () => {
    expect(last([], B)).toEqual([{ kind: "jjok", month: 1, piReward: 0 }]);
    expect(last([B, C], D)).toEqual([{ kind: "ttadak", month: 1, piReward: 0 }]);
    expect(last([B, id(2, 1)], id(2, 2))).toEqual([{ kind: "sweep", month: null, piReward: 0 }]);
  });
  test("a last-turn stack still pays, twice for the creator", () => {
    const table = [B, C, D, id(2, 1)];
    expect(last(table, id(2, 2), "A")).toEqual([{ kind: "stack_capture", month: 1, piReward: 1 }]);
    expect(last(table, id(2, 2), "B")).toEqual([{ kind: "ja_ppeok", month: 1, piReward: 2 }]);
  });
});
