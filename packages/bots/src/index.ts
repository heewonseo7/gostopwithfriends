import { calculateScore, getCard, matchingCards } from "@gostop/engine";
import type { CardId, RandomInt, RoundAction, getRoundView } from "@gostop/engine";

export type BotStrategy = "random" | "greedy";
export type BotView = Pick<
  ReturnType<typeof getRoundView>,
  "currentPlayer" | "hand" | "table" | "players" | "legalActions" | "pending"
>;

function randomChoice<T>(items: readonly T[], rng: RandomInt): T {
  const index = rng(items.length);
  if (!Number.isInteger(index) || index < 0 || index >= items.length)
    throw new Error("Invalid bot random index");
  return items[index]!;
}

function captureValue(cards: readonly CardId[], captured: readonly CardId[]): number {
  const base = calculateScore(captured).total;
  const projected = calculateScore([...captured, ...cards]).total;
  return (
    (projected - base) * 8 +
    cards.reduce((sum, id) => {
      const card = getCard(id);
      return (
        sum +
        (card.category === "gwang" ? 3 : card.category === "pi" ? card.piValue : 2) +
        Number(card.tags.some((t) => ["godori", "hongdan", "chodan", "cheongdan"].includes(t)))
      );
    }, 0)
  );
}

function rank(action: RoundAction, view: BotView, captured: readonly CardId[]): number {
  switch (action.type) {
    case "claim_bonus":
      return 1000;
    case "stop":
      return 1000;
    case "go":
      return 0;
    case "choose_match":
      return captureValue([view.pending!.card, action.target], captured);
    case "bomb":
      return (
        3 +
        captureValue(
          [...view.hand, ...view.table].filter((id) => getCard(id).month === action.month),
          captured,
        )
      );
    case "draw_only":
      return 0.5;
    case "shake":
      return 1;
    case "play_card": {
      const matches = matchingCards(view.table, action.card);
      if (!matches.length) return -captureValue([action.card], captured) / 10;
      const targets = action.target ? [action.target] : matches;
      return captureValue([action.card, ...targets], captured);
    }
  }
}

export function chooseBotAction(
  view: BotView,
  rng: RandomInt,
  strategy: BotStrategy = "greedy",
): RoundAction {
  const legal = view.legalActions;
  if (!legal.length) throw new Error("Bot has no legal actions");
  if (strategy === "random") return randomChoice(legal, rng);
  if (strategy !== "greedy") throw new Error("Unknown bot strategy");
  const captured = view.players.find((p) => p.id === view.currentPlayer)?.captured;
  if (!captured) throw new Error("Unknown bot seat");
  const ranked = legal.map((action) => ({ action, value: rank(action, view, captured) }));
  const best = Math.max(...ranked.map((entry) => entry.value));
  return randomChoice(
    ranked.filter((entry) => entry.value === best).map((entry) => entry.action),
    rng,
  );
}
