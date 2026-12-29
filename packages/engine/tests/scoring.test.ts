import { describe, expect, test } from "vitest";
import {
  CARDS,
  calculateScore,
  settleStop,
  canDeclare,
  settleRewards,
  createDeck,
  deal,
  startScoredRound,
  getRoundActions,
  applyRoundAction,
  assertRoundState,
  getRoundView,
} from "../src/index.ts";
import type { CardId, ScoredPlayer } from "../src/index.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

const by = (category: string) => CARDS.filter((c) => c.category === category).map((c) => c.id);
const tagged = (tag: string) => CARDS.filter((c) => c.tags.some((t) => t === tag)).map((c) => c.id);
const gwang = by("gwang");
const yeol = by("yeol");
const pi = CARDS.filter((c) => c.piValue === 1).map((c) => c.id);
const double = CARDS.filter((c) => c.piValue === 2).map((c) => c.id);
const cup = tagged("cup")[0]!;
const player = (id: string, cards: CardId[], goCount = 0): ScoredPlayer => ({
  id,
  score: calculateScore(cards),
  declaration: { goCount, lastGoScore: goCount ? 7 : null },
});

describe("base scoring", () => {
  test("bright scores including rain", () => {
    expect(calculateScore(gwang.slice(0, 2)).gwang).toBe(0);
    expect(calculateScore(gwang.slice(0, 3)).gwang).toBe(3);
    expect(calculateScore([gwang[0]!, gwang[1]!, gwang[4]!]).gwang).toBe(2);
    expect(calculateScore(gwang.slice(1)).gwang).toBe(4);
    expect(calculateScore(gwang).gwang).toBe(15);
  });
  test("animal count and Godori are additive", () => {
    const animals = yeol.filter((id) => id !== cup);
    expect(calculateScore(animals.slice(0, 4)).yeol).toBe(0);
    expect(calculateScore(animals.slice(0, 5)).yeol).toBe(1);
    expect(calculateScore(tagged("godori")).godori).toBe(5);
    expect(calculateScore(animals).total).toBe(9);
  });
  test("ribbon sets and count bonuses combine", () => {
    for (const tag of ["hongdan", "chodan", "cheongdan"])
      expect(calculateScore(tagged(tag)).total).toBe(3);
    const score = calculateScore(by("tti"));
    expect(score).toMatchObject({ tti: 6, hongdan: 3, chodan: 3, cheongdan: 3, total: 15 });
  });
  test("plain threshold counts double cards", () => {
    expect(calculateScore(pi.slice(0, 9)).pi).toBe(0);
    expect(calculateScore(pi.slice(0, 10)).pi).toBe(1);
    expect(calculateScore([...pi.slice(0, 8), double[0]!]).pi).toBe(1);
  });
  test("cup optimizes base score without double counting", () => {
    const plain = calculateScore([...pi.slice(0, 9), cup]);
    expect(plain).toMatchObject({ pi: 2, cupAs: "pi", counts: { pi: 11, yeol: 0 } });
    const animal = calculateScore([...yeol.filter((c) => c !== cup).slice(0, 4), cup]);
    expect(animal).toMatchObject({ yeol: 1, cupAs: "yeol", counts: { yeol: 5, pi: 0 } });
    expect(calculateScore([cup]).cupAs).toBe("yeol");
  });
  test("the host can fix the cup even when the alternative scores more", () => {
    expect(calculateScore([...pi.slice(0, 9), cup], "animal")).toMatchObject({
      pi: 0,
      cupAs: "yeol",
      counts: { pi: 9, yeol: 1 },
    });
    const animals = yeol.filter((id) => id !== cup).slice(0, 4);
    expect(calculateScore([...animals, cup], "double_pi")).toMatchObject({
      yeol: 0,
      cupAs: "pi",
      counts: { pi: 2, yeol: 4 },
    });
    expect(calculateScore(animals, "double_pi").cupAs).toBeNull();
  });
  test("duplicate cards rejected", () => expect(() => calculateScore([cup, cup])).toThrow());
});

describe("settlement", () => {
  test("Pagat worked example retains two points on the third Go and charges 56 to the four-pi seat", () => {
    const animals = yeol.filter((id) => id !== cup && id !== "hwatu-02-1");
    const winner = player("A", [...animals, ...pi.slice(0, 11)], 3);
    expect(winner.score).toMatchObject({ yeol: 3, godori: 0, pi: 2, total: 5 });
    const result = settleStop(
      "gostop",
      winner,
      [player("B", pi.slice(11, 15)), player("C", pi.slice(15, 20))],
      false,
    );
    expect(result.liabilities.map((l) => l.points)).toEqual([56, 28]);
    expect(result.points.map((p) => p.delta)).toEqual([84, -56, -28]);
  });
  test("Go requires strictly higher score after previous Go", () => {
    expect(canDeclare(6, 7, { goCount: 0, lastGoScore: null })).toBe(false);
    expect(canDeclare(7, 7, { goCount: 0, lastGoScore: null })).toBe(true);
    expect(canDeclare(7, 7, { goCount: 1, lastGoScore: 7 })).toBe(false);
    expect(canDeclare(8, 7, { goCount: 1, lastGoScore: 7 })).toBe(true);
  });
  test("3-Go bonus retained then multiplier and stacked bak", () => {
    const winner = player("A", [...gwang.slice(0, 3), ...pi.slice(0, 13)], 3);
    const loser = player("B", pi.slice(13, 17));
    const result = settleStop("matgo", winner, [loser], true);
    expect(result.liabilities[0]).toMatchObject({ base: 7, goBonus: 2, points: 144 });
    expect(result.points).toEqual([
      { id: "A", delta: 144 },
      { id: "B", delta: -144 },
    ]);
  });
  test("Matgo pi-bak threshold differs from three-player preset", () => {
    const winner = player("A", pi.slice(0, 10));
    const loser = player("B", pi.slice(10, 17));
    expect(settleStop("matgo", winner, [loser], false).liabilities[0]!.multipliers).toContainEqual({
      reason: "pi_bak",
      factor: 2,
    });
    expect(
      settleStop("gostop", winner, [loser, player("C", pi.slice(17, 22))], false).liabilities[0]!
        .multipliers,
    ).toEqual([]);
  });
  test("sole three-player Go loser bears both liabilities", () => {
    const result = settleStop(
      "gostop",
      player("A", gwang.slice(0, 3)),
      [player("B", [gwang[3]!], 1), player("C", [gwang[4]!])],
      false,
    );
    expect(result.liabilities.map((l) => l.payer)).toEqual(["B", "B"]);
    expect(result.points).toEqual([
      { id: "A", delta: 6 },
      { id: "B", delta: -6 },
      { id: "C", delta: 0 },
    ]);
  });
  test("Matgo Go loser doubles; animal seven doubles", () => {
    const result = settleStop(
      "matgo",
      player("A", yeol.filter((id) => id !== cup).slice(0, 7)),
      [player("B", [], 1)],
      false,
    );
    expect(result.liabilities[0]!.multipliers).toEqual([
      { reason: "meong_dda", factor: 2 },
      { reason: "go_bak", factor: 2 },
    ]);
  });
});

describe("pi rewards", () => {
  test("the fixed cup rule also controls which cards can pay a Pi reward", () => {
    const players = [
      { id: "A", hand: [], captured: [] },
      { id: "B", hand: [], captured: [cup] },
    ];
    const sweep = [{ kind: "sweep", month: null, piReward: 1 } as const];
    expect(settleRewards(players, "A", sweep, "animal").transfers).toEqual([]);
    expect(settleRewards(players, "A", sweep, "double_pi").transfers).toEqual([
      { from: "B", to: "A", cards: [cup], units: 2, reason: "sweep" },
    ]);
  });
  test("exact double preferred for own stack, single for one-unit reward", () => {
    const players = [
      { id: "A", hand: [], captured: [] },
      { id: "B", hand: [], captured: [pi[0]!, double[0]!, gwang[0]!] },
    ];
    const result = settleRewards(players, "A", [
      { kind: "ja_ppeok", month: 1, piReward: 2 },
      { kind: "jjok", month: 2, piReward: 1 },
    ]);
    expect(result.transfers.map((t) => t.cards)).toEqual([[double[0]!], [pi[0]!]]);
    expect(result.players[1]!.captured).toEqual([gwang[0]!]);
    expect(players[0]!.captured).toEqual([]);
  });
  test("one unit may use a double if no single remains, no reward if no pi", () => {
    const result = settleRewards(
      [
        { id: "A", hand: [], captured: [] },
        { id: "B", hand: [], captured: [double[0]!] },
        { id: "C", hand: [], captured: [gwang[0]!] },
      ],
      "A",
      [{ kind: "sweep", month: null, piReward: 1 }],
    );
    expect(result.transfers).toEqual([
      { from: "B", to: "A", cards: [double[0]!], units: 2, reason: "sweep" },
    ]);
  });
  test("final-turn zero reward does nothing", () => {
    expect(
      settleRewards(
        [
          { id: "A", hand: [], captured: [] },
          { id: "B", hand: [], captured: [pi[0]!] },
        ],
        "A",
        [{ kind: "ttadak", month: 1, piReward: 0 }],
      ).transfers,
    ).toEqual([]);
  });
});

describe("scored round", () => {
  test("seeded scored rounds end with zero-sum results and no illegal phase", () => {
    const reasons = new Set<string>();
    let goes = 0,
      transfers = 0;
    for (let seed = 0; seed < 500; seed++) {
      const rng = seededRandomInt(seed);
      const mode = seed % 2 ? "matgo" : "gostop";
      const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
      let state = startScoredRound(deal({ mode, players, dealer: "A", deck: createDeck(rng) }));
      if (state.phase === "redeal_required") continue;
      for (let n = 0; n < 100 && state.phase !== "finished"; n++) {
        const legal = getRoundActions(state, state.board.currentPlayer);
        expect(legal.length).toBeGreaterThan(0);
        const action = legal[rng(legal.length)]!;
        if (action.type === "go") goes++;
        if (state.phase === "go_stop")
          expect(() =>
            applyRoundAction(state, state.board.currentPlayer, { type: "play_card", card: cup }),
          ).toThrow();
        state = applyRoundAction(state, state.board.currentPlayer, action);
        assertRoundState(state);
        transfers += state.lastTransfers.length;
      }
      expect(state.phase).toBe("finished");
      reasons.add(state.result!.reason);
      expect(state.result!.points.reduce((n, p) => n + p.delta, 0)).toBe(0);
      expect(getRoundActions(state, state.board.currentPlayer)).toEqual([]);
      expect(getRoundView(state, "A")).not.toHaveProperty("deck");
    }
    expect(goes).toBeGreaterThan(0);
    expect(transfers).toBeGreaterThan(0);
    expect(reasons).toContain("stop");
    expect(reasons).toContain("nagari");
    expect(reasons).toContain("opening_quads");
  }, 15000);
});
