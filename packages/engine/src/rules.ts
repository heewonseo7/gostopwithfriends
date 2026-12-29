export type GameMode = "matgo" | "gostop";

export type CupRule = "auto" | "animal" | "double_pi";

export function isCupRule(value: unknown): value is CupRule {
  return value === "auto" || value === "animal" || value === "double_pi";
}

export interface DealRules {
  readonly playerCount: 2 | 3;
  readonly handPackets: readonly [number, number];
  readonly tablePacket: number;
  readonly stopThreshold: number;
}

export const DEAL_RULES: Readonly<Record<GameMode, DealRules>> = Object.freeze({
  matgo: Object.freeze({
    playerCount: 2,
    handPackets: Object.freeze([5, 5] as const),
    tablePacket: 4,
    stopThreshold: 7,
  }),
  gostop: Object.freeze({
    playerCount: 3,
    handPackets: Object.freeze([4, 3] as const),
    tablePacket: 3,
    stopThreshold: 3,
  }),
});
