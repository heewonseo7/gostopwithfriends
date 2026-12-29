import type { seatReaction } from "./table-moments.ts";

// The first three portrait IDs are saved in existing players' browsers.
export const companions = {
  spring: "Hodu · Tiger cub",
  summer: "Bori · Tree frog",
  autumn: "Dali · Moon rabbit",
  cat: "Nabi · Calico cat",
  fox: "Gami · Snow fox",
  bear: "Bam · Bear cub",
  otter: "Dubu · Otter",
  magpie: "Kkachi · Magpie",
} as const;
export type Companion = keyof typeof companions;

export function isCompanion(value: string | null | undefined): value is Companion {
  return !!value && Object.hasOwn(companions, value);
}

export function artworkName(id: Companion) {
  if (id === "spring") return "hodu";
  if (id === "summer") return "frog";
  if (id === "autumn") return "rabbit";
  return id;
}

export const expressions = [
  "idle",
  "happy",
  "celebrating",
  "surprised",
  "annoyed",
  "sad",
  "thinking",
  "sleeping",
  "determined",
] as const;
export type Expression = (typeof expressions)[number];

export function seatExpression(
  reaction: ReturnType<typeof seatReaction>,
  active: boolean,
  disconnected: boolean,
  result?: "win" | "loss",
  declaredGo = false,
): Expression {
  if (disconnected) return "sleeping";
  if (result) return result === "win" ? "celebrating" : "sad";
  if (reaction?.kind === "loss") return reaction.ppeok ? "surprised" : "annoyed";
  if (reaction?.kind === "cheer") return "celebrating";
  if (reaction?.kind === "collect") return "happy";
  if (declaredGo && active) return "determined";
  return active ? "thinking" : "idle";
}
