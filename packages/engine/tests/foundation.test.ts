import { describe, expect, test } from "vitest";
import { randomInt } from "node:crypto";
import {
  CARDS,
  CARD_IDS,
  getCard,
  assertCompleteDeck,
  createDeck,
  shuffle,
  deal,
  assertOpeningState,
  inspectOpening,
  getPlayerView,
} from "../src/index.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

describe("card registry", () => {
  test("48 unique cards; four per month", () => {
    assertCompleteDeck(CARD_IDS);
    for (let month = 1; month <= 12; month++)
      expect(CARDS.filter((c) => c.month === month)).toHaveLength(4);
  });
  test("category balances", () => {
    expect(CARDS.filter((c) => c.category === "gwang")).toHaveLength(5);
    expect(CARDS.filter((c) => c.category === "yeol")).toHaveLength(9);
    expect(CARDS.filter((c) => c.category === "tti")).toHaveLength(10);
    expect(CARDS.filter((c) => c.category === "pi")).toHaveLength(24);
  });
  test("Korean order, double pi and flexible cup", () => {
    expect(getCard("hwatu-11-1").name).toContain("Paulownia");
    expect(getCard("hwatu-12-1").tags).toContain("rain");
    expect(CARDS.filter((c) => c.piValue === 2).map((c) => c.month)).toEqual([11, 12]);
    const cup = getCard("hwatu-09-1");
    expect(cup).toMatchObject({ category: "yeol", piValue: 0, alternatePiValue: 2 });
  });
  test("scoring sets have exactly their correct months", () => {
    for (const [tag, months] of [
      ["godori", [2, 4, 8]],
      ["hongdan", [1, 2, 3]],
      ["chodan", [4, 5, 7]],
      ["cheongdan", [6, 9, 10]],
    ] as const) {
      expect(CARDS.filter((c) => c.tags.includes(tag)).map((c) => c.month)).toEqual(months);
    }
    expect(() => getCard("invalid")).toThrow();
  });
});

describe("shuffling", () => {
  test("every permutation of a 3-card input has exactly one index path", () => {
    const outcomes = new Set<string>();
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 2; b++) {
        const indices = [a, b];
        outcomes.add(shuffle([1, 2, 3], () => indices.shift()!).join(""));
      }
    }
    expect(outcomes.size).toBe(6);
  });
  test("never mutates the source and handles empty and singleton arrays", () => {
    const source = Object.freeze([1, 2, 3]);
    expect(shuffle(source, () => 0)).toEqual([2, 3, 1]);
    expect(source).toEqual([1, 2, 3]);
    expect(
      shuffle([], () => {
        throw Error("not needed");
      }),
    ).toEqual([]);
    expect(
      shuffle([1], () => {
        throw Error("not needed");
      }),
    ).toEqual([1]);
  });
  test.each([-1, 3, NaN, 0.5])("rejects invalid RNG value %s", (value) => {
    expect(() => shuffle([1, 2, 3], () => value)).toThrow("invalid index");
  });
  test("seeded regression reproduction", () => {
    expect(createDeck(seededRandomInt(42))).toEqual(createDeck(seededRandomInt(42)));
    expect(createDeck(seededRandomInt(42))).not.toEqual(createDeck(seededRandomInt(43)));
  });
  test("preserves canonical deck under cryptographic randomness", () => {
    for (let i = 0; i < 100; i++) assertCompleteDeck(createDeck(randomInt));
  });
  test("reject malformed decks", () => {
    expect(() => assertCompleteDeck(CARD_IDS.slice(1))).toThrow();
    expect(() => assertCompleteDeck([...CARD_IDS.slice(1), CARD_IDS[1]!])).toThrow("Duplicate");
    expect(() => assertCompleteDeck([...CARD_IDS.slice(1), "unknown"])).toThrow("Unknown");
  });
});

describe("dealing", () => {
  test("Matgo packet order", () => {
    const state = deal({ mode: "matgo", players: ["A", "B"], dealer: "A", deck: CARD_IDS });
    expect(state.players[1]!.hand).toEqual([...CARD_IDS.slice(0, 5), ...CARD_IDS.slice(14, 19)]);
    expect(state.players[0]!.hand).toEqual([...CARD_IDS.slice(5, 10), ...CARD_IDS.slice(19, 24)]);
    expect(state.table).toEqual([...CARD_IDS.slice(10, 14), ...CARD_IDS.slice(24, 28)]);
    expect(state.deck).toEqual(CARD_IDS.slice(28));
    expect(state.currentPlayer).toBe("A");
  });
  test("three-player packet order rotates with dealer", () => {
    const s = deal({ mode: "gostop", players: ["A", "B", "C"], dealer: "B", deck: CARD_IDS });
    expect(s.players[2]!.hand).toEqual([...CARD_IDS.slice(0, 4), ...CARD_IDS.slice(15, 18)]);
    expect(s.players[0]!.hand).toEqual([...CARD_IDS.slice(4, 8), ...CARD_IDS.slice(18, 21)]);
    expect(s.players[1]!.hand).toEqual([...CARD_IDS.slice(8, 12), ...CARD_IDS.slice(21, 24)]);
    expect(s.table).toEqual([...CARD_IDS.slice(12, 15), ...CARD_IDS.slice(24, 27)]);
    expect(s.deck).toHaveLength(21);
    expect(s.currentPlayer).toBe("B");
  });
  test("detects raw opening quads without silently starting a round", () => {
    const s = deal({ mode: "matgo", players: ["A", "B"], dealer: "A", deck: CARD_IDS });
    expect(inspectOpening(s).players[1]!.quads).toContain(1);
    expect(s.phase).toBe("opening");
  });
  test("detects table quad and triple", () => {
    const table = [
      "hwatu-01-1",
      "hwatu-01-2",
      "hwatu-01-3",
      "hwatu-01-4",
      "hwatu-02-1",
      "hwatu-02-2",
      "hwatu-02-3",
      "hwatu-03-1",
    ];
    const other = CARD_IDS.filter((id) => !table.includes(id));
    const deck = [
      ...other.slice(0, 10),
      ...table.slice(0, 4),
      ...other.slice(10, 20),
      ...table.slice(4),
      ...other.slice(20),
    ];
    const s = deal({ mode: "matgo", players: ["A", "B"], dealer: "A", deck });
    expect(inspectOpening(s)).toMatchObject({ tableQuads: [1], tableTriples: [2] });
  });
  test("rejects invalid player count, duplicate players, unknown dealer and duplicate cards", () => {
    const base = { mode: "matgo", players: ["A", "B"], dealer: "A", deck: CARD_IDS } as const;
    expect(() => deal({ ...base, players: ["A"] })).toThrow();
    expect(() => deal({ ...base, players: ["A", "A"] })).toThrow();
    expect(() => deal({ ...base, dealer: "C" })).toThrow();
    expect(() => deal({ ...base, deck: [...CARD_IDS.slice(1), CARD_IDS[1]!] })).toThrow();
  });
  test("detects state corruption", () => {
    const s = deal({ mode: "matgo", players: ["A", "B"], dealer: "A", deck: CARD_IDS });
    expect(() => assertOpeningState({ ...s, currentPlayer: "B" })).toThrow("turn");
    expect(() => assertOpeningState({ ...s, deck: [...s.deck.slice(1), s.table[0]!] })).toThrow(
      "Duplicate",
    );
  });
  test("views do not expose stock or opponents' hidden cards; unknown seat rejected", () => {
    const s = deal({ mode: "gostop", players: ["A", "B", "C"], dealer: "A", deck: CARD_IDS });
    const view = getPlayerView(s, "B");
    expect(view.hand).toEqual(s.players[1]!.hand);
    expect(view).not.toHaveProperty("deck");
    expect(view.deckCount).toBe(21);
    expect(view.players.every((p) => !("hand" in p))).toBe(true);
    const serialized = JSON.stringify(view);
    for (const id of [...s.deck, ...s.players[0]!.hand, ...s.players[2]!.hand])
      expect(serialized).not.toContain(id);
    expect(() => getPlayerView(s, "D")).toThrow();
  });
  test("1000 seeded deals preserve all cards across both modes", () => {
    for (let seed = 0; seed < 1000; seed++) {
      const mode = seed % 2 === 0 ? "matgo" : "gostop";
      const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
      assertOpeningState(
        deal({
          mode,
          players,
          dealer: players[seed % players.length]!,
          deck: createDeck(seededRandomInt(seed)),
        }),
      );
    }
  });
});
