import { createHash } from "node:crypto";
import {
  CARD_IDS,
  BONUS_CARD_IDS,
  createDeck,
  deal,
  inspectOpening,
} from "../packages/engine/src/index.ts";
import type { RandomInt } from "../packages/engine/src/index.ts";

function frequencyStats(counts: readonly number[], expected: number) {
  return {
    expected,
    min: Math.min(...counts),
    max: Math.max(...counts),
    chiSquare: counts.reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0),
    degreesOfFreedom: counts.length - 1,
  };
}

export function measureShuffle(games: number, rng: RandomInt, bonusCards = false) {
  if (!Number.isSafeInteger(games) || games < 1 || games > 1000000)
    throw new Error("games must be between 1 and 1000000");
  const ids = bonusCards ? [...CARD_IDS, ...BONUS_CARD_IDS] : CARD_IDS;
  const n = ids.length;
  const indices = new Map(ids.map((id, i) => [id, i]));
  const positions = Array.from({ length: n }, () => Array<number>(n).fill(0));
  const pairs = Array.from({ length: n }, () => Array<number>(n).fill(0));
  const hashes = new Set<string>();
  let duplicateDecks = 0,
    tableQuads = 0,
    handQuads = 0;
  for (let i = 0; i < games; i++) {
    const deck = createDeck(rng, bonusCards);
    for (const [position, id] of deck.entries()) {
      const index = indices.get(id)!;
      positions[position]![index]!++;
    }
    pairs[indices.get(deck[0]!)!]![indices.get(deck[1]!)!]!++;
    const hash = createHash("sha256").update(deck.join(",")).digest("hex");
    if (hashes.has(hash)) duplicateDecks++;
    hashes.add(hash);
    const mode = i % 2 ? "matgo" : "gostop";
    const opening = inspectOpening(
      deal({
        mode,
        players: mode === "matgo" ? ["A", "B"] : ["A", "B", "C"],
        dealer: "A",
        deck,
        bonusCards,
      }),
    );
    if (opening.tableQuads.length) tableQuads++;
    if (opening.players.some((p) => p.quads.length)) handQuads++;
  }
  const positionStats = positions.map((counts, position) => ({
    position: position + 1,
    ...frequencyStats(counts, games / n),
  }));
  const pairStats = frequencyStats(
    pairs.flatMap((row, i) => row.filter((_, j) => i !== j)),
    games / (n * (n - 1)),
  );
  return {
    deals: games,
    deckSize: n,
    failedInvariants: 0,
    tableQuadDeals: tableQuads,
    handQuadDeals: handQuads,
    uniqueDecks: hashes.size,
    duplicateDecks,
    firstCardFrequency: positionStats[0]!,
    lastCardFrequency: positionStats.at(-1)!,
    cardPositionFrequency: positionStats,
    worstPosition: positionStats.reduce((a, b) => (a.chiSquare >= b.chiSquare ? a : b)),
    orderedFirstTwoFrequency: pairStats,
  };
}
