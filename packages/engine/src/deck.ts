import { BONUS_CARD_IDS, CARD_IDS, isCardId, isBonusCard } from "./cards.ts";
import type { CardId } from "./cards.ts";

export type RandomInt = (maxExclusive: number) => number;

export function shuffle<T>(items: readonly T[], randomInt: RandomInt): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    if (!Number.isInteger(j) || j < 0 || j > i) {
      throw new Error(`Random source returned invalid index: ${j}`);
    }
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  return shuffled;
}

export function createDeck(randomInt: RandomInt, bonusCards = false): CardId[] {
  return shuffle(bonusCards ? [...CARD_IDS, ...BONUS_CARD_IDS] : CARD_IDS, randomInt);
}

export function assertCompleteDeck(cards: readonly CardId[], bonusCards = false): void {
  if (cards.length !== CARD_IDS.length + (bonusCards ? BONUS_CARD_IDS.length : 0))
    throw new Error("Incorrect complete deck size");
  if ([...cards].some((id) => !isCardId(id) || (!bonusCards && isBonusCard(id))))
    throw new Error("Unknown card in deck");
  if (new Set(cards).size !== cards.length) throw new Error("Duplicate card in deck");
}
