import type { TurnFeedback } from "./turn-feedback.ts";
import { specialLabels } from "./turn-feedback.ts";

export function tableMoment(event: TurnFeedback | null) {
  if (!event) return null;
  if (event.action === "go" || event.action === "stop")
    return {
      kind: event.action,
      name: event.action === "go" ? "Go" : "Stop",
      korean: event.action === "go" ? "고" : "스톱",
    };
  // Emphasize one move in the center. Last play lists all simultaneous events.
  const special = event.specials.find((move) => move.kind !== "shake") ?? event.specials[0];
  if (!special) return null;
  const [name, korean] = specialLabels[special.kind].split(" · ");
  return { kind: special.kind, name, korean };
}

export function seatReaction(event: TurnFeedback | null, id: string, bot: boolean) {
  if (!event) return null;
  const lost = event.transfers.reduce((sum, t) => sum + (t.from === id ? t.units : 0), 0);
  if (lost) return { kind: "loss", label: "−" + lost + " Pi" };
  if (event.actor !== id) return null;
  const count = event.captures.find((entry) => entry.player === id)?.cards.length ?? 0;
  // Only bots get expressive dialogue. A human seat reports the observed play.
  if (event.specials.some((move) => move.kind === "ppeok"))
    return { kind: "loss", ppeok: true, label: bot ? "앗!" : "Ppeok" };
  if (event.action === "go") return { kind: "cheer", label: "Go ×" + (event.goCount ?? 1) };
  if (event.specials.length || count >= 4)
    return {
      kind: "cheer",
      label: bot ? (count >= 4 ? "Nice!" : "Aha!") : count ? count + " cards" : "!",
    };
  if (count) return { kind: "collect", label: "" };
  return null;
}
