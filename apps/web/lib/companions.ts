import type { seatReaction } from "./table-moments.ts";

export type Expression =
  "idle" | "thinking" | "sleeping" | "happy" | "surprised" | "celebrating" | "sad";

export function seatExpression(
  reaction: ReturnType<typeof seatReaction>,
  active: boolean,
  disconnected: boolean,
  result?: "win" | "loss",
): Expression {
  if (disconnected) return "sleeping";
  if (result) return result === "win" ? "celebrating" : "sad";
  if (reaction?.kind === "loss") return reaction.ppeok ? "surprised" : "sad";
  if (reaction?.kind === "cheer") return "celebrating";
  if (reaction?.kind === "collect") return "happy";
  return active ? "thinking" : "idle";
}
