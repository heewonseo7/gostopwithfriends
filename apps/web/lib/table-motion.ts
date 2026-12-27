import type { TurnFeedback } from "./turn-feedback.ts";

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
      delay: index * 35,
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
      delay: 130 + index * 35,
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
        delay: 250,
      });
    }
  }
  return [...flights.values()];
}
