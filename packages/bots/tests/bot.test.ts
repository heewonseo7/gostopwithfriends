import { expect, test } from "vitest";
import { chooseBotAction } from "../src/index.ts";
import type { BotView } from "../src/index.ts";
import {
  createMatch,
  applyMatchAction,
  advanceMatch,
  getMatchView,
  getMatchActions,
  matchStandings,
} from "@gostop/engine";
import type { RoundAction } from "@gostop/engine";
import { seededRandomInt } from "../../../scripts/random.ts";

const choose = (view: BotView) => chooseBotAction(view, () => 0, "greedy");
const base: BotView = {
  currentPlayer: "A",
  hand: ["hwatu-01-1", "hwatu-02-1"],
  table: ["hwatu-01-2"],
  players: [
    { id: "A", handCount: 2, captured: [] },
    { id: "B", handCount: 2, captured: [] },
  ],
  legalActions: [
    { type: "play_card", card: "hwatu-01-1" },
    { type: "play_card", card: "hwatu-02-1" },
  ],
  pending: null,
};

test("greedy chooses visible capture over unmatched card", () => {
  expect(choose(base)).toEqual({ type: "play_card", card: "hwatu-01-1" });
});

test("greedy prefers an immediate bonus claim and chooses Stop when offered", () => {
  const bonus: RoundAction = { type: "claim_bonus", card: "bonus-pi-2" };
  expect(
    choose({
      ...base,
      hand: [...base.hand, bonus.card],
      legalActions: [...base.legalActions, bonus],
    }),
  ).toEqual(bonus);
  expect(choose({ ...base, legalActions: [{ type: "go" }, { type: "stop" }] })).toEqual({
    type: "stop",
  });
});

test("pending capture choice prefers a more valuable visible card", () => {
  const view: BotView = {
    ...base,
    table: ["hwatu-01-1", "hwatu-01-3"],
    pending: { card: "hwatu-01-2", options: ["hwatu-01-1", "hwatu-01-3"] },
    legalActions: [
      { type: "choose_match", target: "hwatu-01-3" },
      { type: "choose_match", target: "hwatu-01-1" },
    ],
  };
  expect(choose(view)).toEqual({ type: "choose_match", target: "hwatu-01-1" });
});

test("random bot picks only from the legal list; invalid random source fails closed", () => {
  expect(chooseBotAction(base, () => 1, "random")).toEqual(base.legalActions[1]);
  expect(() => chooseBotAction(base, (max) => max, "random")).toThrow("Invalid bot random");
  expect(() => chooseBotAction({ ...base, legalActions: [] }, () => 0)).toThrow(
    "No legal actions".toLowerCase(),
  );
});

test("both bot policies complete matches using only their own player-safe views", () => {
  for (let seed = 0; seed < 80; seed++) {
    const dealRng = seededRandomInt(seed);
    const actionRng = seededRandomInt((seed ^ 0x9e3779b9) >>> 0);
    const mode = seed % 2 ? "matgo" : "gostop";
    const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
    let state = createMatch({ mode, players, roundLimit: 3, bonusCards: true }, dealRng);
    for (let i = 0; i < 300 && state.phase !== "finished"; i++) {
      if (state.phase === "round_over") {
        state = advanceMatch(state, state.revision, dealRng);
        continue;
      }
      const player = state.round.board.currentPlayer;
      const view = getMatchView(state, player);
      expect(view.round).not.toHaveProperty("deck");
      const action = chooseBotAction(view.round, actionRng, seed % 3 ? "greedy" : "random");
      expect(getMatchActions(state, player)).toContainEqual(action);
      state = applyMatchAction(state, player, state.revision, action);
    }
    expect(state.phase).toBe("finished");
    expect(state.history).toHaveLength(3);
    expect(matchStandings(state).reduce((n, p) => n + p.points, 0)).toBe(0);
  }
}, 30000);

test("blocks a visible Godori threat without pooling two opponents' captures", () => {
  const pick = (b: string[], c: string[]) =>
    choose({
      ...base,
      hand: ["hwatu-08-3"],
      table: ["hwatu-08-1", "hwatu-08-2"],
      pending: null,
      players: [
        base.players[0]!,
        { id: "B", handCount: 1, captured: b },
        { id: "C", handCount: 1, captured: c },
      ],
      legalActions: ["hwatu-08-1", "hwatu-08-2"].map((target) => ({
        type: "play_card",
        card: "hwatu-08-3",
        target,
      })),
    });
  expect(pick(["hwatu-02-1", "hwatu-04-1"], [])).toMatchObject({ target: "hwatu-08-2" });
  expect(pick(["hwatu-02-1"], ["hwatu-04-1"])).toMatchObject({ target: "hwatu-08-1" });
});

test("avoids discarding the last blue ribbon to a rival with two", () => {
  const hand = ["hwatu-10-2", "hwatu-01-1"];
  expect(
    choose({
      ...base,
      hand,
      table: [],
      players: [base.players[0]!, { ...base.players[1]!, captured: ["hwatu-06-2", "hwatu-09-2"] }],
      legalActions: hand.map((card) => ({ type: "play_card", card })),
    }),
  ).toMatchObject({ card: "hwatu-01-1" });
});
