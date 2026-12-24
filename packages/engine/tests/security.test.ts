import { expect, test } from "vitest";
import {
  applyMatchAction,
  assertMatchState,
  createMatch,
  getMatchActions,
  getMatchView,
  parseRoundAction,
  parseTurnAction,
  assertRoundState,
  startScoredRound,
  deal,
  createDeck,
} from "../src/index.ts";
import type { RoundAction, MatchState } from "../src/index.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

const card = "hwatu-01-1";

function activeMatch(seed = 0, mode: "matgo" | "gostop" = "matgo"): MatchState {
  for (let n = seed; n < seed + 100; n++) {
    const state = createMatch(
      {
        mode,
        players: mode === "matgo" ? ["A", "B"] : ["A", "B", "C"],
        initialDealer: "A",
        roundLimit: 1,
        bonusCards: true,
      },
      seededRandomInt(n),
    );
    if (state.phase === "playing") return state;
  }
  throw new Error("No playable match");
}

test("strict runtime parser accepts canonical JSON action shapes and detaches caller objects", () => {
  const valid: RoundAction[] = [
    { type: "play_card", card },
    { type: "play_card", card, target: "hwatu-01-2" },
    { type: "claim_bonus", card: "bonus-pi-2" },
    { type: "shake", card },
    { type: "bomb", month: 12 },
    { type: "choose_match", target: card },
    { type: "draw_only" },
    { type: "go" },
    { type: "stop" },
  ];
  for (const action of valid) {
    const json = JSON.parse(JSON.stringify(action));
    const parsed = parseRoundAction(json);
    expect(parsed).toEqual(action);
    expect(parsed).not.toBe(json);
  }
  expect(() => parseTurnAction({ type: "go" })).toThrow("Malformed action");
});

test("invalid and malicious JSON shapes fail closed", () => {
  const invalid: unknown[] = [
    null,
    undefined,
    [],
    [{}],
    42,
    true,
    "go",
    {},
    () => {},
    new Date(),
    { type: "play_card" },
    { type: "play_card", card: null },
    { type: "play_card", card: ["hwatu-01-1"] },
    { type: "play_card", card: "no-such-card" },
    { type: "play_card", card, target: undefined },
    { type: "play_card", card, target: 42 },
    { type: "go", score: 100 },
    { type: "stop", playerId: "B" },
    { type: "bomb", month: "1" },
    { type: "bomb", month: 0 },
    { type: "bomb", month: 13 },
    { type: "bomb", month: 1.5 },
    { type: "bomb", month: NaN },
    { type: "bomb", month: Infinity },
    { type: "choose_match", target: card, drawn: card },
    { type: "unknown" },
    { type: "draw_only", deck: [] },
    JSON.parse('{"type":"go","__proto__":{"score":100}}'),
    Object.create({ type: "go" }),
    { type: "go", [Symbol("secret")]: 1 },
  ];
  let called = false;
  invalid.push(
    Object.defineProperty({}, "type", {
      enumerable: true,
      get() {
        called = true;
        return "go";
      },
    }),
  );
  for (const value of invalid) expect(() => parseRoundAction(value)).toThrow("Malformed action");
  expect(called).toBe(false);
});

test("fuzzes 2,000 malformed payloads against authoritative match actions without mutating state", () => {
  const rng = seededRandomInt(42);
  const state = activeMatch();
  const actor = state.round.board.currentPlayer;
  const legal = getMatchActions(state, actor);
  const before = structuredClone(state);
  const invalidPrimitive = [null, undefined, false, 0, [], {}, ""];
  const unknownKeys = [
    "score",
    "playerId",
    "stock",
    "deck",
    "captured",
    "revision",
    "bonusCards",
    "winner",
    "__proto__",
  ];
  for (let i = 0; i < 2000; i++) {
    const legalAction = legal[rng(legal.length)]!;
    const invalid = invalidPrimitive[rng(invalidPrimitive.length)];
    const key = unknownKeys[rng(unknownKeys.length)]!;
    const payloads: unknown[] = [
      invalid,
      { ...legalAction, [key]: rng(1000) },
      {
        type: ["play_card", "claim_bonus", "shake", "choose_match", "bomb"][rng(5)]!,
        card: { id: card },
        month: "2",
        target: invalid,
      },
      { type: `unknown-${rng(0xffffffff)}` },
      { type: "play_card", card: `invalid-${rng(1000000)}` },
      { type: "bomb", month: 13 + rng(1000) },
    ];
    expect(() =>
      applyMatchAction(state, actor, state.revision, payloads[rng(payloads.length)]),
    ).toThrow("Malformed action");
  }
  expect(state).toEqual(before);
  assertMatchState(state);
});

test("rejects guessed stock cards, opponent cards, stale revisions and unauthorized valid shapes during play", () => {
  let attempts = 0;
  for (let seed = 0; seed < 40; seed++) {
    const rng = seededRandomInt(seed);
    let state = activeMatch(seed, seed % 2 ? "matgo" : "gostop");
    for (let step = 0; step < 100 && state.phase === "playing"; step++) {
      const player = state.round.board.currentPlayer;
      const opponent = state.config.players.find((p) => p !== player)!;
      const legal = getMatchActions(state, player);
      const legalAction = legal[rng(legal.length)]!;
      const before = JSON.stringify(state);
      expect(() => applyMatchAction(state, opponent, state.revision, legalAction)).toThrow();
      expect(() => applyMatchAction(state, player, state.revision - 1, legalAction)).toThrow(
        "Stale match revision",
      );
      if (state.round.board.phase === "play_card") {
        for (const hidden of [
          state.round.board.deck[0],
          state.round.board.players.find((p) => p.id === opponent)!.hand[0],
        ]) {
          if (hidden)
            expect(() =>
              applyMatchAction(state, player, state.revision, { type: "play_card", card: hidden }),
            ).toThrow();
        }
      }
      expect(JSON.stringify(state)).toBe(before);
      const view = getMatchView(state, opponent);
      expect(view.legalActions).toEqual([]);
      expect(view.round).not.toHaveProperty("deck");
      for (const hidden of state.round.board.deck)
        expect(JSON.stringify(view)).not.toContain(hidden);
      state = applyMatchAction(state, player, state.revision, legalAction);
      attempts++;
    }
    expect(state.phase).toBe("finished");
  }
  expect(attempts).toBeGreaterThan(500);
}, 30000);

test("corrupt current board, invalid counts and impossible declarations fail validation", () => {
  const state = activeMatch();
  const mutated = structuredClone(state) as unknown as {
    round: {
      board: { deck: string[] };
      declarations: { goCount: number; lastGoScore: number | null }[];
    };
    revision: number;
  };
  mutated.round.board.deck[0] = mutated.round.board.deck[1]!;
  expect(() => assertMatchState(mutated as unknown as MatchState)).toThrow();
  const declaration = structuredClone(state) as unknown as typeof mutated;
  declaration.round.declarations[0]!.goCount = 99;
  declaration.round.declarations[0]!.lastGoScore = 7;
  expect(() => assertMatchState(declaration as unknown as MatchState)).toThrow(
    "Invalid declaration",
  );
  const revision = { ...state, revision: Number.MAX_SAFE_INTEGER + 1 };
  expect(() => assertMatchState(revision)).toThrow("Invalid match revision");
});

test("opening-quad settlement cannot be forged even when forged points are zero sum", () => {
  for (let seed = 0; seed < 1000; seed++) {
    const state = startScoredRound(
      deal({
        mode: "matgo",
        players: ["A", "B"],
        dealer: "A",
        deck: createDeck(seededRandomInt(seed)),
      }),
    );
    if (state.result?.reason !== "opening_quads") continue;
    const forged = {
      ...state,
      result: {
        ...state.result,
        points: state.result.points.map((p) => ({ ...p, delta: p.delta * 100 })),
      },
    };
    expect(() => assertRoundState(forged)).toThrow("Invalid opening result");
    return;
  }
  throw new Error("No opening quad fixture");
});
