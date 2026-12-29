import { calculateScore, getCard, matchingCards } from "../../engine/src/index.ts";
import type { CardId, RandomInt, RoundAction, getRoundView } from "../../engine/src/index.ts";

export type BotStrategy = "random" | "greedy";
export type BotView = Pick<
  ReturnType<typeof getRoundView>,
  "currentPlayer" | "hand" | "table" | "players" | "legalActions" | "pending" | "cupRule"
>;

function randomChoice<T>(items: readonly T[], rng: RandomInt): T {
  const index = rng(items.length);
  if (!Number.isInteger(index) || index < 0 || index >= items.length)
    throw new Error("Invalid bot random index");
  return items[index]!;
}

// A rival with two cards in a set makes the third an urgent capture and a
// dangerous discard. Count each rival separately in three-player games.
function evaluateCards(view: BotView, captured: readonly CardId[]) {
  const base = calculateScore(captured, view.cupRule).total;
  const sets = ["godori", "hongdan", "chodan", "cheongdan"] as const;
  const opponents = view.players.filter((p) => p.id !== view.currentPlayer);
  const setValues = new Map(
    sets.map((tag) => {
      const count = (ids: readonly CardId[]) =>
        ids.filter((id) => getCard(id).tags.includes(tag)).length;
      const held = count(captured);
      const threat = Math.max(0, ...opponents.map((player) => count(player.captured)));
      const value = threat === 2 ? (tag === "godori" ? 6 : 4) : threat === 0 ? 1 + held : 0;
      return [tag, value] as const;
    }),
  );
  return (cards: readonly CardId[]) => {
    const projected = calculateScore([...captured, ...cards], view.cupRule).total;
    return (
      (projected - base) * 8 +
      cards.reduce((sum, id) => {
        const card = getCard(id);
        const set = sets.find((tag) => card.tags.includes(tag));
        const material = card.category === "gwang" ? 3 : card.category === "pi" ? card.piValue : 2;
        return sum + material + (set ? setValues.get(set)! : 0);
      }, 0)
    );
  };
}

function rank(
  action: RoundAction,
  view: BotView,
  captureValue: ReturnType<typeof evaluateCards>,
): number {
  switch (action.type) {
    case "claim_bonus":
      return 1000;
    case "stop":
      return 1000;
    case "go":
      return 0;
    case "choose_match":
      return captureValue([view.pending!.card, action.target]);
    case "bomb":
      return (
        3 +
        captureValue(
          [...view.hand, ...view.table].filter((id) => getCard(id).month === action.month),
        )
      );
    case "draw_only":
      return 0.5;
    case "shake":
      return 1;
    case "play_card": {
      const matches = matchingCards(view.table, action.card);
      if (!matches.length) return -captureValue([action.card]) / 10;
      const targets = action.target ? [action.target] : matches;
      return captureValue([action.card, ...targets]);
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
  if (legal.length === 1) return legal[0]!;
  const captureValue = evaluateCards(view, captured);
  const ranked = legal.map((action) => ({ action, value: rank(action, view, captureValue) }));
  const best = Math.max(...ranked.map((entry) => entry.value));
  return randomChoice(
    ranked.filter((entry) => entry.value === best).map((entry) => entry.action),
    rng,
  );
}
