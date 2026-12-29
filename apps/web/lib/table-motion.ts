import { getCard } from "../../../packages/engine/src/cards.ts";
import type { TurnFeedback } from "./turn-feedback.ts";

// Shared timing in milliseconds for the card motion and its matching sounds.
export const tableTiming = {
  deal: 295,
  dealStep: 12,
  move: 300,
  capture: 525,
  stagger: 42,
  drawAt: 165,
  collectAt: 305,
  landing: 210,
} as const;

export type CardFlight = {
  card: string;
  actor: string;
  origin: "hand" | "stock" | "previous";
  kind: "play" | "draw" | "capture" | "transfer";
  viaField: boolean;
  delay: number;
};

// Only public IDs from a confirmed server event are eligible. A capture can be a
// played card, drawn card, previously visible field card or transferred card.
export function planCardFlights(feedback: TurnFeedback): CardFlight[] {
  const captured = new Set(feedback.captures.flatMap((entry) => entry.cards));
  const flights = new Map<string, CardFlight>();
  for (const [index, card] of [...feedback.played, ...feedback.claimed].entries()) {
    flights.set(card, {
      card,
      actor: feedback.actor,
      origin: "hand",
      kind: "play",
      viaField: captured.has(card) && !feedback.claimed.includes(card),
      delay: index * tableTiming.stagger,
    });
  }
  for (const [index, card] of [
    ...feedback.stockBonuses,
    ...(feedback.drawn ? [feedback.drawn] : []),
  ].entries()) {
    flights.set(card, {
      card,
      actor: feedback.actor,
      origin: "stock",
      kind: "draw",
      viaField: captured.has(card) && card === feedback.drawn,
      delay: tableTiming.drawAt + index * tableTiming.stagger,
    });
  }
  const transferCards = new Set(feedback.transfers.flatMap((transfer) => transfer.cards));
  for (const capture of feedback.captures) {
    for (const card of capture.cards) {
      if (flights.has(card)) continue;
      flights.set(card, {
        card,
        actor: capture.player,
        origin: "previous",
        kind: transferCards.has(card) ? "transfer" : "capture",
        viaField: false,
        delay: tableTiming.collectAt,
      });
    }
  }
  return [...flights.values()];
}

// Only land on a face that was on the felt and is part of this capture.
// Two cards in the same month may be visible, but only one was chosen.
export function capturedMatch(
  card: string,
  priorField: ReadonlySet<string>,
  feedback: TurnFeedback,
) {
  const capture = feedback.captures.find(({ cards }) => cards.includes(card));
  return capture?.cards.find(
    (id) => priorField.has(id) && getCard(id).month === getCard(card).month,
  );
}
