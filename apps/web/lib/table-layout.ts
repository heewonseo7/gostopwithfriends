import { getCard } from "../../../packages/engine/src/cards.ts";
import type { CardId } from "../../../packages/engine/src/cards.ts";

export type MonthPile = { month: number; cards: CardId[]; slot: number };

// Fill the four inner spaces first, then expand in diagonal pairs. A month
// already on the felt keeps its place, even if either neighbor is picked up.
export function layOutField(
  cards: readonly CardId[],
  previous: readonly MonthPile[] = [],
): MonthPile[] {
  const groups = new Map<number, CardId[]>();
  for (const card of cards) {
    const month = getCard(card).month;
    const pile = groups.get(month) ?? [];
    pile.push(card);
    groups.set(month, pile);
  }
  const occupied = new Map(
    previous.filter(({ month }) => groups.has(month)).map(({ month, slot }) => [month, slot]),
  );
  const taken = new Set(occupied.values());
  let next = 0;
  return [...groups]
    .map(([month, cards]) => {
      while (taken.has(next)) next++;
      return { month, cards, slot: occupied.get(month) ?? next++ };
    })
    .sort((a, b) => a.slot - b.slot);
}

// Only the relative distances are shared. The hands have different sizes.
export function fanPosition(index: number, count: number) {
  const step = index - (count - 1) / 2;
  return { "--spread": step, "--drop": step * step };
}
