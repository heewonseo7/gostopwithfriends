import { expect, test } from "vitest";
import {
  evaluateExceptions,
  startScoredRound,
  getRoundActions,
  applyRoundAction,
  assertRoundState,
  createDeck,
  deal,
  getRoundView,
  getCard,
  CARD_IDS,
} from "../src/index.ts";
import type { CompletedTurn, OpeningState } from "../src/index.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

const event = (playerId: string, ppeok = false, captured = false): CompletedTurn => ({
  playerId,
  ppeok,
  captured,
});

test("traditional counts total ppeoks even when nonconsecutive and only pays first personal turn", () => {
  const history = [
    event("A", true),
    event("B", true),
    event("C"),
    event("A", false, true),
    event("B"),
    event("C"),
    event("A", true),
    event("B"),
    event("C"),
    event("A", true),
  ];
  const result = evaluateExceptions("traditional", ["A", "B", "C"], history);
  expect(result.awards).toEqual([
    { turn: 0, reason: "first_ppeok", recipient: "A", pointsPerOpponent: 3 },
    { turn: 1, reason: "first_ppeok", recipient: "B", pointsPerOpponent: 3 },
  ]);
  expect(result.terminal).toEqual({ reason: "three_ppeok", winner: "A", pointsPerOpponent: 5 });
  expect(() =>
    evaluateExceptions("traditional", ["A", "B", "C"], [...history, event("B")]),
  ).toThrow();
});

test("HanGame pays 7, 14, 21 for initial consecutive personal ppeoks", () => {
  const history = [
    event("A", true),
    event("B", true),
    event("A", true),
    event("B", false, true),
    event("A", true),
    event("B", true),
    event("A", true),
  ];
  const result = evaluateExceptions("hangame_matgo", ["A", "B"], history);
  expect(result.awards.map((a) => [a.recipient, a.pointsPerOpponent])).toEqual([
    ["A", 7],
    ["B", 7],
    ["A", 14],
    ["A", 21],
  ]);
  expect(result.terminal).toBeNull();
});

test("heodang counts personal turns, resets on capture and cannot trigger when disabled", () => {
  const history = [
    event("A"),
    event("B", false, true),
    event("A", false, true),
    event("B", false, true),
  ];
  for (let i = 0; i < 4; i++) history.push(event("A"), event("B", false, true));
  expect(evaluateExceptions("hangame_matgo", ["A", "B"], history).terminal).toBeNull();
  history.push(event("A"));
  expect(evaluateExceptions("hangame_matgo", ["A", "B"], history).terminal).toEqual({
    reason: "heodang",
    winner: "A",
    pointsPerOpponent: 7,
  });
  expect(evaluateExceptions("none", ["A", "B"], history)).toMatchObject({
    terminal: null,
    awards: [],
  });
});

function ppeokFixture(): OpeningState {
  const a = ["hwatu-01-1", "hwatu-02-1", "hwatu-03-1"];
  const b = ["hwatu-01-2", "hwatu-02-2", "hwatu-03-2"];
  const c = ["hwatu-01-3", "hwatu-02-3", "hwatu-03-3"];
  const pool = CARD_IDS.filter((id) => getCard(id).month > 3);
  for (let seed = 0; seed < 100; seed++) {
    const rng = seededRandomInt(seed);
    const shuffled = createDeck(rng).filter((id) => pool.includes(id));
    const deck = [
      c[0]!,
      shuffled[18]!,
      shuffled[19]!,
      c[1]!,
      shuffled[20]!,
      shuffled[21]!,
      c[2]!,
      ...shuffled.slice(22),
      "hwatu-01-4",
      "hwatu-02-4",
      "hwatu-03-4",
    ];
    const opening: OpeningState = {
      mode: "gostop",
      phase: "opening",
      revision: 0,
      dealer: "A",
      currentPlayer: "A",
      players: [
        { id: "A", hand: [...a, ...shuffled.slice(0, 4)], captured: [] },
        { id: "B", hand: shuffled.slice(4, 11), captured: [] },
        { id: "C", hand: shuffled.slice(11, 18), captured: [] },
      ],
      table: b,
      deck,
    };
    // Three additional floor cards must come from the remaining ordinary pool.
    const extra = deck.splice(7, 3);
    const adjusted = { ...opening, table: [...b, ...extra] };
    if (startScoredRound(adjusted).phase === "playing") return adjusted;
  }
  throw new Error("Fixture not found");
}

test("third ppeok immediately terminates a real round and settles previous side awards once", () => {
  let state = startScoredRound(ppeokFixture(), true);
  for (let i = 0; i < 50 && state.phase !== "finished"; i++) {
    const player = state.board.currentPlayer;
    const legal = getRoundActions(state, player);
    const action =
      state.phase === "go_stop"
        ? legal.find((a) => a.type === "go")!
        : player === "A" && state.board.phase === "play_card"
          ? legal.find(
              (a) =>
                a.type === "play_card" &&
                getCard(a.card).month === Math.floor(state.board.turn / 3) + 1,
            )!
          : legal[0]!;
    state = applyRoundAction(state, player, action);
  }
  expect(state.phase).toBe("finished");
  expect(state.result?.reason).toBe("three_ppeok");
  expect(state.result?.winners).toEqual(["A"]);
  expect(state.result?.liabilities.map((l) => l.points)).toEqual([10, 10]);
  expect(state.result?.sideAwards).toContainEqual({
    turn: 0,
    reason: "first_ppeok",
    recipient: "A",
    pointsPerOpponent: 3,
  });
  expect(state.result!.points.reduce((sum, p) => sum + p.delta, 0)).toBe(0);
  expect(getRoundActions(state, "A")).toEqual([]);
  expect(() => applyRoundAction(state, "A", { type: "stop" })).toThrow();
  expect(() =>
    assertRoundState({
      ...state,
      result: { ...state.result!, points: state.result!.points.map((p) => ({ ...p, delta: 0 })) },
    }),
  ).toThrow();
});

test("bonus claims do not increase completed-turn count or reveal replacement cards", () => {
  for (let seed = 0; seed < 100; seed++) {
    const rng = seededRandomInt(seed);
    const state = startScoredRound(
      deal({
        mode: "matgo",
        players: ["A", "B"],
        dealer: "A",
        deck: createDeck(rng, true),
        bonusCards: true,
      }),
    );
    const action = getRoundActions(state, "A").find((a) => a.type === "claim_bonus");
    if (!action) continue;
    const next = applyRoundAction(state, "A", action);
    expect(next.completedTurns).toEqual([]);
    expect(getRoundView(next, "B").exceptions.counters.every((c) => c.turns === 0)).toBe(true);
    expect(JSON.stringify(getRoundView(next, "B"))).not.toContain(state.board.deck[0]);
    return;
  }
  throw new Error("Fixture not found");
});

function seededRound(seed: number, previousDraw = false, disabled = false) {
  const rng = seededRandomInt(seed);
  const mode = seed % 2 ? "matgo" : "gostop";
  const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
  let state = startScoredRound(
    deal({
      mode,
      players,
      dealer: players[seed % players.length]!,
      deck: createDeck(rng, true),
      bonusCards: true,
    }),
    previousDraw,
    disabled ? "none" : undefined,
  );
  for (let i = 0; i < 100 && state.phase !== "finished"; i++) {
    const actions = getRoundActions(state, state.board.currentPlayer);
    state = applyRoundAction(state, state.board.currentPlayer, actions[rng(actions.length)]!);
  }
  expect(state.phase).toBe("finished");
  return state;
}

test("heodang terminates a real bonus-enabled Matgo round before Go/Stop", () => {
  const state = seededRound(333, true);
  expect(state.result?.reason).toBe("heodang");
  expect(state.result?.liabilities[0]?.points).toBe(14);
  const winner = state.result!.winners[0]!;
  const counter = getRoundView(state, winner).exceptions.counters.find(
    (c) => c.playerId === winner,
  )!;
  expect(counter.capturelessStreak).toBe(5);
  expect(state.board.phase).toBe("turn_complete");
  expect(getRoundActions(state, winner)).toEqual([]);
  expect(state.result!.points.reduce((s, p) => s + p.delta, 0)).toBe(0);
  expect(seededRound(333, false, true).result?.reason).not.toBe("heodang");
});

test("stock exhaustion still settles earned side awards on Nagari", () => {
  const result = seededRound(179).result!;
  expect(result.reason).toBe("nagari");
  expect(result.winners).toEqual([]);
  expect(result.liabilities).toEqual([]);
  expect(result.sideAwards?.length).toBeGreaterThan(0);
  for (const player of result.points) {
    expect(player.delta).toBe(
      result.sideAwards!.reduce(
        (sum, a) =>
          sum +
          (a.recipient === player.id
            ? a.pointsPerOpponent * (result.points.length - 1)
            : -a.pointsPerOpponent),
        0,
      ),
    );
  }
  expect(result.points.reduce((s, p) => s + p.delta, 0)).toBe(0);
});
