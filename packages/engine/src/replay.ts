import { parseRoundAction } from "./actions.ts";
import { assertExceptionPreset, defaultExceptionPreset } from "./exceptions.ts";
import { advanceMatch, applyMatchAction, createMatch } from "./match.ts";
import type { MatchOptions, MatchState } from "./match.ts";
import type { ExceptionPreset } from "./exceptions.ts";
import type { RandomInt } from "./deck.ts";
import type { RoundAction } from "./round.ts";
import { isCupRule, type CupRule, type GameMode } from "./rules.ts";

export const REPLAY_VERSION = "gostop-engine-v1";
export const MAX_REPLAY_EVENTS = 10000;

export interface ReplayOptions {
  readonly mode: GameMode;
  readonly players: readonly string[];
  readonly roundLimit: number;
  readonly bonusCards: boolean;
  readonly cupRule?: CupRule;
  readonly exceptionPreset: ExceptionPreset;
  readonly initialDealer?: string;
}

export type ReplayEvent =
  | {
      readonly kind: "action";
      readonly revision: number;
      readonly player: string;
      readonly action: RoundAction;
    }
  | { readonly kind: "advance"; readonly revision: number };

export interface ReplayLog {
  readonly version: typeof REPLAY_VERSION;
  readonly options: ReplayOptions;
  readonly events: readonly ReplayEvent[];
  readonly finalRevision: number;
  readonly finalPhase: MatchState["phase"];
}

export function normalizeReplayOptions(options: MatchOptions): ReplayOptions {
  const { mode, players, initialDealer } = options;
  const roundLimit = options.roundLimit ?? 10;
  const bonusCards = options.bonusCards ?? false;
  if (mode !== "matgo" && mode !== "gostop") throw new Error("Invalid replay mode");
  if (
    !Array.isArray(players) ||
    players.length !== (mode === "matgo" ? 2 : 3) ||
    players.some((p) => typeof p !== "string" || !p.trim() || p.length > 128) ||
    new Set(players).size !== players.length ||
    (initialDealer !== undefined && !players.includes(initialDealer))
  )
    throw new Error("Invalid replay seats");
  if (
    !Number.isSafeInteger(roundLimit) ||
    roundLimit < 1 ||
    roundLimit > 100 ||
    typeof bonusCards !== "boolean" ||
    (options.cupRule !== undefined && !isCupRule(options.cupRule))
  )
    throw new Error("Invalid replay settings");
  const exceptionPreset = options.exceptionPreset ?? defaultExceptionPreset(mode);
  assertExceptionPreset(mode, exceptionPreset);
  return {
    mode,
    players: [...players],
    roundLimit,
    bonusCards,
    ...(options.cupRule === undefined ? {} : { cupRule: options.cupRule }),
    exceptionPreset,
    ...(initialDealer === undefined ? {} : { initialDealer }),
  };
}

export interface RecordedMatch {
  readonly state: MatchState;
  readonly log: ReplayLog;
}

export function startRecordedMatch(options: MatchOptions, rng: RandomInt): RecordedMatch {
  const normalized = normalizeReplayOptions(options);
  const state = createMatch(normalized, rng);
  return {
    state,
    log: {
      version: REPLAY_VERSION,
      options: normalized,
      events: [],
      finalRevision: state.revision,
      finalPhase: state.phase,
    },
  };
}

function recordNext(recorded: RecordedMatch, state: MatchState, event: ReplayEvent): RecordedMatch {
  return {
    state,
    log: {
      ...recorded.log,
      events: [...recorded.log.events, event],
      finalRevision: state.revision,
      finalPhase: state.phase,
    },
  };
}

export function recordMatchAction(
  recorded: RecordedMatch,
  player: string,
  revision: number,
  rawAction: unknown,
): RecordedMatch {
  if (recorded.log.events.length >= MAX_REPLAY_EVENTS)
    throw new Error("Replay event limit exceeded");
  const action = parseRoundAction(rawAction);
  const next = applyMatchAction(recorded.state, player, revision, action);
  return recordNext(recorded, next, { kind: "action", revision, player, action });
}

// Server-only transition, never a player command.
export function recordMatchAdvance(
  recorded: RecordedMatch,
  revision: number,
  rng: RandomInt,
): RecordedMatch {
  if (recorded.log.events.length >= MAX_REPLAY_EVENTS)
    throw new Error("Replay event limit exceeded");
  const next = advanceMatch(recorded.state, revision, rng);
  return recordNext(recorded, next, { kind: "advance", revision });
}

function object(value: unknown): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    throw new Error("Invalid replay object");
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): void {
  if (Object.keys(value).length !== keys.length || keys.some((k) => !Object.hasOwn(value, k)))
    throw new Error("Invalid replay fields");
}

export function parseReplayLog(value: unknown): ReplayLog {
  const log = object(value);
  exactKeys(log, ["version", "options", "events", "finalRevision", "finalPhase"]);
  if (log.version !== REPLAY_VERSION) throw new Error("Unsupported replay version");
  const opts = object(log.options);
  exactKeys(opts, [
    "mode",
    "players",
    "roundLimit",
    "bonusCards",
    ...(Object.hasOwn(opts, "cupRule") ? ["cupRule"] : []),
    "exceptionPreset",
    ...(Object.hasOwn(opts, "initialDealer") ? ["initialDealer"] : []),
  ]);
  if (
    typeof opts.roundLimit !== "number" ||
    typeof opts.bonusCards !== "boolean" ||
    (Object.hasOwn(opts, "cupRule") && !isCupRule(opts.cupRule)) ||
    typeof opts.exceptionPreset !== "string" ||
    (Object.hasOwn(opts, "initialDealer") && typeof opts.initialDealer !== "string")
  )
    throw new Error("Invalid replay settings");
  const options = normalizeReplayOptions(opts as unknown as MatchOptions);
  if (
    !Array.isArray(log.events) ||
    log.events.length > MAX_REPLAY_EVENTS ||
    log.finalRevision !== log.events.length + 1 ||
    (log.finalPhase !== "playing" &&
      log.finalPhase !== "round_over" &&
      log.finalPhase !== "finished")
  )
    throw new Error("Invalid replay length or phase");
  const events = log.events.map((raw, index): ReplayEvent => {
    const event = object(raw);
    if (event.revision !== index + 1) throw new Error("Replay revision mismatch");
    if (event.kind === "advance") {
      exactKeys(event, ["kind", "revision"]);
      return { kind: "advance", revision: index + 1 };
    }
    if (
      event.kind !== "action" ||
      typeof event.player !== "string" ||
      !options.players.includes(event.player)
    )
      throw new Error("Invalid replay event");
    exactKeys(event, ["kind", "revision", "player", "action"]);
    return {
      kind: "action",
      revision: index + 1,
      player: event.player,
      action: parseRoundAction(event.action),
    };
  });
  return {
    version: REPLAY_VERSION,
    options,
    events,
    finalRevision: events.length + 1,
    finalPhase: log.finalPhase,
  };
}

export function replayMatch(
  value: unknown,
  rng: RandomInt,
  onState?: (state: MatchState) => void,
): MatchState {
  const log = parseReplayLog(value);
  let state = createMatch(log.options, rng);
  onState?.(structuredClone(state));
  for (const event of log.events) {
    state =
      event.kind === "advance"
        ? advanceMatch(state, event.revision, rng)
        : applyMatchAction(state, event.player, event.revision, event.action);
    onState?.(structuredClone(state));
  }
  if (state.revision !== log.finalRevision || state.phase !== log.finalPhase)
    throw new Error("Replay final state mismatch");
  return state;
}
