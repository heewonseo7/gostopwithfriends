import { getCard } from "./cards.ts";
import type { CardId } from "./cards.ts";
import type { CupRule } from "./rules.ts";
import { calculateScore } from "./scoring.ts";
import type { PlayerId, PlayerState } from "./state.ts";
import type { SpecialCapture } from "./turn.ts";

export interface PiTransfer {
  readonly from: PlayerId;
  readonly to: PlayerId;
  readonly cards: readonly CardId[];
  readonly units: number;
  readonly reason: SpecialCapture["kind"];
}

export function settleRewards(
  players: readonly PlayerState[],
  recipient: PlayerId,
  specials: readonly SpecialCapture[],
  cupRule: CupRule = "auto",
): { players: PlayerState[]; transfers: PiTransfer[] } {
  const updated = players.map((p) => ({ ...p, captured: [...p.captured] }));
  const receiver = updated.find((p) => p.id === recipient);
  if (!receiver) throw new Error("Unknown reward recipient");
  const transfers: PiTransfer[] = [];
  for (const special of specials) {
    if (!special.piReward) continue;
    for (const opponent of updated) {
      if (opponent.id === recipient) continue;
      const cupAs = calculateScore(opponent.captured, cupRule).cupAs;
      const available = opponent.captured
        .map((id) => ({
          id,
          value: getCard(id).piValue + (cupAs === "pi" ? getCard(id).alternatePiValue : 0),
        }))
        .filter((c) => c.value > 0);
      // Prefer exact value; otherwise use the least valuable available cards.
      const selected: CardId[] = [];
      let units = 0;
      while (units < special.piReward && available.length) {
        const remaining = special.piReward - units;
        available.sort(
          (a, b) =>
            Number(b.value === remaining) - Number(a.value === remaining) ||
            a.value - b.value ||
            a.id.localeCompare(b.id),
        );
        const card = available.shift()!;
        selected.push(card.id);
        units += card.value;
      }
      if (!selected.length) continue;
      opponent.captured = opponent.captured.filter((id) => !selected.includes(id));
      receiver.captured.push(...selected);
      transfers.push({
        from: opponent.id,
        to: recipient,
        cards: selected,
        units,
        reason: special.kind,
      });
    }
  }
  return { players: updated, transfers };
}
