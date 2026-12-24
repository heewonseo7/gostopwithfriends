import { getCard, isBonusCard } from "./cards.ts";
import type { CardId } from "./cards.ts";
import { assertCompleteDeck } from "./deck.ts";
import { DEAL_RULES } from "./rules.ts";
import type { GameMode } from "./rules.ts";
import type { OpeningState, PlayerId } from "./state.ts";

export interface DealOptions {
  readonly bonusCards?: boolean;
  readonly mode: GameMode;
  readonly players: readonly PlayerId[];
  readonly dealer: PlayerId;
  readonly deck: readonly CardId[];
}

export function deal(options: DealOptions): OpeningState {
  const { mode, players, dealer, deck, bonusCards = false } = options;
  const rules = DEAL_RULES[mode];
  if (!rules) throw new Error("Unknown game mode");
  if (
    players.length !== rules.playerCount ||
    new Set(players).size !== players.length ||
    players.some((id) => !id.trim())
  ) {
    throw new Error("Invalid player seats");
  }
  const dealerIndex = players.indexOf(dealer);
  if (dealerIndex < 0) throw new Error("Dealer must occupy a seat");
  assertCompleteDeck(deck, bonusCards);

  const hands = players.map((id) => ({ id, hand: [] as CardId[], captured: [] as CardId[] }));
  const table: CardId[] = [];
  let position = 0;
  for (const packet of rules.handPackets) {
    for (let offset = 1; offset <= players.length; offset++) {
      const seat = (dealerIndex + offset) % players.length;
      hands[seat]!.hand.push(...deck.slice(position, position + packet));
      position += packet;
    }
    table.push(...deck.slice(position, position + rules.tablePacket));
    position += rules.tablePacket;
  }
  for (let i = 0; i < table.length; i++) {
    while (isBonusCard(table[i]!)) {
      hands[dealerIndex]!.captured.push(table[i]!);
      table[i] = deck[position++]!;
    }
  }
  const state: OpeningState = {
    bonusCards,
    mode,
    phase: "opening",
    revision: 0,
    dealer,
    currentPlayer: dealer,
    players: hands,
    table,
    deck: deck.slice(position),
  };
  assertOpeningState(state);
  return state;
}

export function assertOpeningState(state: OpeningState): void {
  const rules = DEAL_RULES[state.mode];
  if (!rules || state.phase !== "opening" || state.revision !== 0)
    throw new Error("Invalid opening phase");
  const playerIds = state.players.map((p) => p.id);
  if (
    playerIds.length !== rules.playerCount ||
    new Set(playerIds).size !== playerIds.length ||
    playerIds.some((id) => !id.trim())
  )
    throw new Error("Invalid player seats");
  if (!playerIds.includes(state.dealer) || state.currentPlayer !== state.dealer)
    throw new Error("Invalid opening turn");
  const handSize = rules.handPackets[0] + rules.handPackets[1];
  if (
    state.players.some(
      (p) =>
        p.hand.length !== handSize ||
        p.captured.some((id) => !state.bonusCards || p.id !== state.dealer || !isBonusCard(id)),
    )
  )
    throw new Error("Invalid opening hand");
  if (state.table.length !== rules.tablePacket * 2 || state.table.some(isBonusCard))
    throw new Error("Invalid opening table");
  assertCompleteDeck(
    [...state.deck, ...state.table, ...state.players.flatMap((p) => [...p.hand, ...p.captured])],
    state.bonusCards,
  );
}

function matchingGroups(cards: readonly CardId[], size: number): number[] {
  const counts = new Map<number, number>();
  for (const id of cards) {
    if (isBonusCard(id)) continue;
    const month = getCard(id).month;
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, count]) => count === size)
    .map(([month]) => month)
    .sort((a, b) => a - b);
}

export function inspectOpening(state: OpeningState) {
  assertOpeningState(state);
  return {
    tableQuads: matchingGroups(state.table, 4),
    tableTriples: matchingGroups(state.table, 3),
    players: state.players.map((p) => ({
      id: p.id,
      quads: matchingGroups(p.hand, 4),
      triples: matchingGroups(p.hand, 3),
    })),
  };
}
