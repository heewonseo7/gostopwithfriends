import { test, expect } from "vitest";
import {
  CARD_IDS,
  MAX_DEAL_ATTEMPTS,
  createMatch,
  createDeck,
  deal,
  startScoredRound,
  applyMatchAction,
  advanceMatch,
  getMatchActions,
  getMatchView,
  matchStandings,
  getMatchWinners,
  nagariStreak,
  assertMatchState,
} from "../src/index.ts";
import type { MatchState, RandomInt } from "../src/index.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

const options = { mode: "matgo", players: ["A", "B"], roundLimit: 4, initialDealer: "A" } as const;

function completeRound(state: MatchState, rng: RandomInt): MatchState {
  for (let i = 0; i < 100 && state.phase === "playing"; i++) {
    const player = state.round.board.currentPlayer;
    const legal = getMatchActions(state, player);
    state = applyMatchAction(state, player, state.revision, legal[rng(legal.length)]!);
  }
  expect(state.phase).not.toBe("playing");
  return state;
}

function indexPath(deck: readonly string[]): number[] {
  const pool = [...CARD_IDS];
  const path: number[] = [];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = pool.indexOf(deck[i]!);
    expect(j).toBeLessThanOrEqual(i);
    path.push(j);
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return path;
}

const invalidDeck = [...CARD_IDS.slice(4, 14), ...CARD_IDS.slice(0, 4), ...CARD_IDS.slice(14)];
function rngForDecks(...decks: readonly string[][]): RandomInt {
  const path = decks.flatMap(indexPath);
  return (max) => {
    const value = path.shift();
    if (value === undefined || value >= max) throw new Error("Unexpected shuffle request");
    return value;
  };
}

function playableDeck(): string[] {
  for (let seed = 0; seed < 100; seed++) {
    const deck = createDeck(seededRandomInt(seed));
    if (startScoredRound(deal({ ...options, deck, dealer: "A" })).phase === "playing") return deck;
  }
  throw new Error("No playable fixture");
}

test("invalid opening floor quad is automatically reshuffled without settling a round", () => {
  expect(startScoredRound(deal({ ...options, dealer: "A", deck: invalidDeck })).phase).toBe(
    "redeal_required",
  );
  const state = createMatch(options, rngForDecks(invalidDeck, playableDeck()));
  expect(state.phase).toBe("playing");
  expect(state.dealAttempts).toBe(2);
  expect(state.roundNumber).toBe(1);
  expect(state.history).toEqual([]);
  expect(matchStandings(state).every((p) => p.points === 0)).toBe(true);
});

test("redeal attempts are bounded and invalid random seats are rejected", () => {
  const path = indexPath(invalidDeck);
  let calls = 0;
  expect(() => createMatch(options, () => path[calls++ % path.length]!)).toThrow(
    "Redeal attempt limit",
  );
  expect(calls).toBe(MAX_DEAL_ATTEMPTS * 47);
  expect(() => createMatch({ mode: "matgo", players: ["A", "B"] }, (max) => max)).toThrow(
    "Invalid random seat",
  );
});

test("rejects invalid match configuration", () => {
  for (const roundLimit of [0, 101, 2.5, NaN]) {
    expect(() => createMatch({ ...options, roundLimit }, seededRandomInt(0))).toThrow(
      "Invalid round limit",
    );
  }
  expect(() => createMatch({ ...options, players: ["A", "A"] }, seededRandomInt(0))).toThrow(
    "Invalid match seats",
  );
  expect(() => createMatch({ ...options, initialDealer: "C" }, seededRandomInt(0))).toThrow(
    "Invalid match seats",
  );
});

test("rejects stale, out-of-turn, and intermission moves; advancement does not reset revision", () => {
  const rng = seededRandomInt(0);
  const state = createMatch(options, rngForDecks(playableDeck()));
  const action = getMatchActions(state, "A")[0]!;
  const before = structuredClone(state);
  expect(() => applyMatchAction(state, "B", state.revision, action)).toThrow("Wrong player");
  expect(() => advanceMatch(state, state.revision, rng)).toThrow("No next round");
  const next = applyMatchAction(state, "A", state.revision, action);
  expect(state).toEqual(before);
  expect(next.revision).toBe(state.revision + 1);
  expect(() => applyMatchAction(next, "A", state.revision, action)).toThrow("Stale match revision");
  const done = completeRound(next, rng);
  expect(getMatchActions(done, "A")).toEqual([]);
  expect(() => applyMatchAction(done, "A", done.revision, action)).toThrow("Match is not playing");
  const advanced = advanceMatch(done, done.revision, rng);
  expect(advanced.round.revision).toBe(1);
  expect(advanced.revision).toBe(done.revision + 1);
  expect(advanced.roundNumber).toBe(2);
  expect(() => advanceMatch(advanced, done.revision, rng)).toThrow("Stale match revision");
});

test("score ledger settles each round once, chooses next dealer, and preserves privacy", () => {
  const rng = seededRandomInt(42);
  let state = createMatch({ ...options, roundLimit: 10, bonusCards: true }, rng);
  while (state.phase !== "finished") {
    if (state.phase === "playing") {
      const view = getMatchView(state, "A");
      expect(view.round).not.toHaveProperty("deck");
      expect(view.round.players.every((p) => !("hand" in p))).toBe(true);
      const payload = JSON.stringify(view);
      for (const card of state.round.board.deck) expect(payload).not.toContain(card);
      state = completeRound(state, rng);
    } else {
      const done = state;
      const last = done.history.at(-1)!;
      state = advanceMatch(done, done.revision, rng);
      expect(state.round.previousDraw).toBe(last.result.reason === "nagari");
      expect(state.round.board.dealer).toBe(last.result.winners[0] ?? last.dealer);
      expect(state.history.slice(0, done.history.length)).toEqual(done.history);
    }
    assertMatchState(state);
  }
  expect(state.history).toHaveLength(10);
  for (const standing of matchStandings(state)) {
    expect(standing.points).toBe(
      state.history.reduce(
        (n, r) => n + r.result.points.find((p) => p.id === standing.id)!.delta,
        0,
      ),
    );
  }
  expect(matchStandings(state).reduce((n, p) => n + p.points, 0)).toBe(0);
  expect(getMatchWinners(state).length).toBeGreaterThan(0);
  expect(() => advanceMatch(state, state.revision, rng)).toThrow("No next round");
  expect(() =>
    assertMatchState({ ...state, history: [...state.history, state.history[0]!] }),
  ).toThrow();
});

test("seeded full matches across both modes", () => {
  for (let seed = 0; seed < 120; seed++) {
    const rng = seededRandomInt(seed);
    const mode = seed % 2 ? "matgo" : "gostop";
    const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
    let state = createMatch({ mode, players, roundLimit: 4, bonusCards: seed % 3 === 0 }, rng);
    for (let i = 0; i < 8 && state.phase !== "finished"; i++) {
      state =
        state.phase === "playing"
          ? completeRound(state, rng)
          : advanceMatch(state, state.revision, rng);
    }
    expect(state.phase).toBe("finished");
    expect(state.history).toHaveLength(4);
    expect(nagariStreak(state)).toBeGreaterThanOrEqual(0);
    assertMatchState(state);
  }
}, 30000);

function seededMatch(seed: number) {
  const rng = seededRandomInt(seed);
  const botRng = seededRandomInt((seed ^ 0x9e3779b9) >>> 0);
  let state = createMatch({ ...options, roundLimit: 3, exceptionPreset: "none" }, rng);
  const phases: MatchState[] = [];
  while (state.phase !== "finished") {
    phases.push(state);
    state =
      state.phase === "round_over"
        ? advanceMatch(state, state.revision, rng)
        : completeRound(state, botRng);
  }
  return { state, phases };
}

test("two consecutive Nagari retain the dealer and apply one double to the next winner", () => {
  const { state, phases } = seededMatch(661);
  expect(state.history.map((r) => r.result.reason)).toEqual(["nagari", "nagari", "stop"]);
  expect(state.history.map((r) => r.previousDraw)).toEqual([false, true, true]);
  expect(state.history.map((r) => r.dealer)).toEqual(["A", "A", "A"]);
  const afterSecond = phases.find((s) => s.phase === "round_over" && s.roundNumber === 2)!;
  expect(nagariStreak(afterSecond)).toBe(2);
  expect(nagariStreak(state)).toBe(0);
  expect(
    state.history[2]!.result.liabilities[0]!.multipliers.filter((m) => m.reason === "nagari"),
  ).toEqual([{ reason: "nagari", factor: 2 }]);
  expect(state.history[2]!.result.winners).toEqual(["B"]);
});

test("a tied cumulative score produces shared match winners", () => {
  const { state } = seededMatch(89);
  expect(matchStandings(state).map((p) => p.points)).toEqual([0, 0]);
  expect(getMatchWinners(state)).toEqual(["A", "B"]);
});

test("opening quad resolves and credits the round even before the first action", () => {
  for (let seed = 0; seed < 1000; seed++) {
    const deck = createDeck(seededRandomInt(seed));
    const opening = startScoredRound(deal({ ...options, dealer: "A", deck }));
    if (opening.phase !== "finished") continue;
    const state = createMatch({ ...options, roundLimit: 1 }, rngForDecks(deck));
    expect(state.phase).toBe("finished");
    expect(state.history).toHaveLength(1);
    expect(state.history[0]!.result.reason).toBe("opening_quads");
    expect(state.history[0]!.roundRevision).toBe(1);
    expect(matchStandings(state).map((s) => s.points)).toEqual(
      state.config.players.map((id) => opening.result!.points.find((p) => p.id === id)!.delta),
    );
    return;
  }
  throw new Error("No opening quad fixture");
});

test("player view is detached from internal match and round state", () => {
  const state = createMatch(options, rngForDecks(playableDeck()));
  const before = structuredClone(state);
  const view = getMatchView(state, "A");
  const declaration = view.round.scores[0]!.declaration as { goCount: number };
  declaration.goCount = 100;
  const config = view.config.players as string[];
  config[0] = "tampered";
  expect(state).toEqual(before);
});
