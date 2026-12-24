import type { GameMode } from "./rules.ts";
import type { PlayerId } from "./state.ts";

export type ExceptionPreset = "none" | "traditional" | "hangame_matgo";
export type ExceptionReason = "three_ppeok" | "heodang";

export interface CompletedTurn {
  readonly playerId: PlayerId;
  readonly ppeok: boolean;
  readonly captured: boolean;
}

export interface SideAward {
  readonly turn: number;
  readonly reason: "first_ppeok" | "second_ppeok" | "third_consecutive_ppeok";
  readonly recipient: PlayerId;
  readonly pointsPerOpponent: number;
}

export function defaultExceptionPreset(mode: GameMode): ExceptionPreset {
  return mode === "matgo" ? "hangame_matgo" : "traditional";
}

export function assertExceptionPreset(mode: GameMode, preset: ExceptionPreset): void {
  if (
    !["none", "traditional", "hangame_matgo"].includes(preset) ||
    (preset === "hangame_matgo" && mode !== "matgo")
  )
    throw new Error("Invalid exception preset");
}

export function evaluateExceptions(
  preset: ExceptionPreset,
  players: readonly PlayerId[],
  history: readonly CompletedTurn[],
) {
  const counters = players.map((playerId) => ({
    playerId,
    turns: 0,
    ppeokCount: 0,
    initialPpeokStreak: 0,
    capturelessStreak: 0,
  }));
  const awards: SideAward[] = [];
  let terminal: { reason: ExceptionReason; winner: PlayerId; pointsPerOpponent: number } | null =
    null;
  for (const [turn, event] of history.entries()) {
    if (terminal) throw new Error("Turn after exceptional termination");
    const count = counters.find((c) => c.playerId === event.playerId);
    if (!count || typeof event.ppeok !== "boolean" || typeof event.captured !== "boolean")
      throw new Error("Invalid completed turn");
    count.turns++;
    if (event.ppeok) count.ppeokCount++;
    if (event.ppeok && count.initialPpeokStreak === count.turns - 1) count.initialPpeokStreak++;
    count.capturelessStreak = event.captured ? 0 : count.capturelessStreak + 1;
    if (preset === "traditional") {
      if (event.ppeok && count.turns === 1)
        awards.push({
          turn,
          reason: "first_ppeok",
          recipient: event.playerId,
          pointsPerOpponent: 3,
        });
      if (count.ppeokCount === 3)
        terminal = { reason: "three_ppeok", winner: event.playerId, pointsPerOpponent: 5 };
    }
    if (preset === "hangame_matgo") {
      if (event.ppeok && count.turns === count.initialPpeokStreak && count.turns <= 3)
        awards.push({
          turn,
          reason: (["first_ppeok", "second_ppeok", "third_consecutive_ppeok"] as const)[
            count.turns - 1
          ]!,
          recipient: event.playerId,
          pointsPerOpponent: count.turns * 7,
        });
      if (count.capturelessStreak === 5)
        terminal = { reason: "heodang", winner: event.playerId, pointsPerOpponent: 7 };
    }
  }
  return { counters, awards, terminal };
}
