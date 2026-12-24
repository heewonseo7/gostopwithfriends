import { expect, test } from "vitest";
import {
  BONUS_CARD_IDS,
  CARD_IDS,
  applyTurnAction,
  assertCompleteDeck,
  assertTurnState,
  calculateScore,
  createDeck,
  deal,
  getLegalActions,
  getTurnView,
  startRound,
  advanceUnscored,
  startScoredRound,
  applyRoundAction,
  getRoundActions,
  getRoundView,
  getCard,
} from "../src/index.ts";
import type { OpeningState, TurnState } from "../src/index.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

const [double, triple] = BONUS_CARD_IDS as [string, string];
const [a, b, c, d] = CARD_IDS.slice(0, 4) as [string, string, string, string];

function opening(handBonus: boolean): OpeningState {
  for (let seed = 0; seed < 1000; seed++) {
    const pool = createDeck(seededRandomInt(seed)).filter((id) => ![a, b, c, d].includes(id));
    const table = [b, ...pool.slice(0, 7)];
    const handA = [a, ...(handBonus ? [double] : []), ...pool.slice(7, handBonus ? 15 : 16)];
    const handB = [d, ...pool.slice(handBonus ? 15 : 16, handBonus ? 24 : 25)];
    const deck = [
      ...(handBonus ? [triple, c] : [double, triple, c]),
      ...pool.slice(handBonus ? 24 : 25),
    ];
    const state: OpeningState = {
      bonusCards: true,
      mode: "matgo",
      phase: "opening",
      revision: 0,
      dealer: "A",
      currentPlayer: "A",
      players: [
        { id: "A", hand: handA, captured: [] },
        { id: "B", hand: handB, captured: [] },
      ],
      table,
      deck,
    };
    if (startRound(state).phase === "play_card") return state;
  }
  throw new Error("Fixture not found");
}

test("bonus deck is explicitly enabled and scores weighted pi", () => {
  expect(createDeck(seededRandomInt(0))).toHaveLength(48);
  const deck = createDeck(seededRandomInt(0), true);
  expect(deck).toHaveLength(50);
  expect(() => assertCompleteDeck(deck)).toThrow();
  expect(() => assertCompleteDeck(deck, true)).not.toThrow();
  expect(calculateScore([double, triple]).counts.pi).toBe(5);
});

test("initial floor bonuses go to the dealer and are replaced", () => {
  const deck = [...CARD_IDS];
  deck.splice(10, 0, double, triple);
  const state = deal({ mode: "matgo", dealer: "A", players: ["A", "B"], deck, bonusCards: true });
  expect(state.players[0]!.captured).toEqual([double, triple]);
  expect(state.table).toHaveLength(8);
  expect(state.deck).toHaveLength(20);
  expect(state.table).not.toContain(double);
  assertTurnState(startRound(state));
});

test("hand bonus claims retain the turn and hide replacement cards", () => {
  const state = startRound(opening(true));
  const first = applyTurnAction(state, "A", { type: "claim_bonus", card: double });
  expect(first.phase).toBe("play_card");
  expect(first.turn).toBe(0);
  expect(first.players[0]!.hand).toContain(triple);
  expect(first.players[0]!.captured).toEqual([double]);
  expect(getTurnView(first, "B").preplayBonuses).toEqual([double]);
  expect(JSON.stringify(getTurnView(first, "B"))).not.toContain(triple);
  const next = applyTurnAction(first, "A", { type: "claim_bonus", card: triple });
  expect(next.players[0]!.hand).toContain(c);
  expect(next.players[0]!.hand).toHaveLength(10);
  expect(next.players[0]!.captured).toEqual([double, triple]);
  expect(() => applyTurnAction(next, "A", { type: "claim_bonus", card: triple })).toThrow();
  expect(() => applyTurnAction(state, "B", { type: "claim_bonus", card: double })).toThrow();
});

test("stock bonuses attach to ppeok and go to the stack capturer", () => {
  const state = startRound(opening(false));
  const next = applyTurnAction(state, "A", { type: "play_card", card: a });
  expect(next.lastTurn?.stockBonuses).toEqual([double, triple]);
  expect(next.stacks).toContainEqual({ month: 1, owner: "A", bonusCards: [double, triple] });
  expect(next.players[0]!.captured).not.toContain(double);
  const advanced = advanceUnscored(next);
  const capture = applyTurnAction(advanced, "B", { type: "play_card", card: d });
  expect(capture.players[1]!.captured).toEqual(
    expect.arrayContaining([a, b, c, d, double, triple]),
  );
  expect(capture.stacks.some((stack) => stack.month === 1)).toBe(false);
});

test("bonus-enabled rounds conserve cards through exhaustion", () => {
  for (let seed = 0; seed < 400; seed++) {
    const rng = seededRandomInt(seed);
    const mode = seed % 2 ? "matgo" : "gostop";
    const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
    let state: TurnState = startRound(
      deal({ mode, players, dealer: "A", deck: createDeck(rng, true), bonusCards: true }),
    );
    if (state.phase !== "play_card") continue;
    for (let i = 0; i < 100 && state.phase !== "exhausted"; i++) {
      if (state.phase === "turn_complete") state = advanceUnscored(state);
      else {
        const actions = getLegalActions(state, state.currentPlayer);
        expect(actions.length).toBeGreaterThan(0);
        state = applyTurnAction(state, state.currentPlayer, actions[rng(actions.length)]!);
      }
    }
    expect(state.phase).toBe("exhausted");
    expect(state.deck).toHaveLength(0);
    expect(state.players.flatMap((p) => p.captured)).toHaveLength(50);
    assertTurnState(state);
  }
}, 15000);

test("a bonus replacement in a shaken month remains private", () => {
  const rng = seededRandomInt(3113);
  let state = startScoredRound(
    deal({
      mode: "matgo",
      players: ["A", "B"],
      dealer: "B",
      deck: createDeck(rng, true),
      bonusCards: true,
    }),
  );
  let exercised = false;
  for (let i = 0; i < 100 && state.phase !== "finished"; i++) {
    const player = state.board.currentPlayer;
    const legal = getRoundActions(state, player);
    const action = legal[rng(legal.length)]!;
    const replacement = state.board.deck[0];
    const wasShaken = state.board.abilities.find((a) => a.id === player)!.shakenMonths;
    state = applyRoundAction(state, player, action);
    if (
      action.type === "claim_bonus" &&
      replacement &&
      wasShaken.includes(getCard(replacement).month)
    ) {
      const view = getRoundView(state, player === "A" ? "B" : "A");
      expect(view.abilities.find((a) => a.id === player)!.revealed).not.toContain(replacement);
      expect(JSON.stringify(view)).not.toContain(replacement);
      exercised = true;
    }
  }
  expect(exercised).toBe(true);
});
