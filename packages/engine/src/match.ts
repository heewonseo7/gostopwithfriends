import { deal } from "./deal.ts";
import { createDeck } from "./deck.ts";
import type { RandomInt } from "./deck.ts";
import { assertExceptionPreset, defaultExceptionPreset } from "./exceptions.ts";
import type { ExceptionPreset } from "./exceptions.ts";
import {
  applyRoundAction,
  assertRoundState,
  getRoundActions,
  getRoundView,
  startScoredRound,
} from "./round.ts";
import type { RoundAction, RoundState } from "./round.ts";
import { DEAL_RULES, isCupRule, type CupRule } from "./rules.ts";
import type { GameMode } from "./rules.ts";
import type { RoundResult } from "./scoring.ts";
import type { PlayerId } from "./state.ts";

export const MAX_DEAL_ATTEMPTS = 32;

export interface MatchOptions {
  readonly mode: GameMode;
  readonly players: readonly PlayerId[];
  readonly roundLimit?: number;
  readonly bonusCards?: boolean;
  readonly cupRule?: CupRule;
  readonly exceptionPreset?: ExceptionPreset;
  readonly initialDealer?: PlayerId;
}

export interface MatchConfig {
  readonly mode: GameMode;
  readonly players: readonly PlayerId[];
  readonly roundLimit: number;
  readonly bonusCards: boolean;
  readonly cupRule?: CupRule;
  readonly exceptionPreset: ExceptionPreset;
  readonly initialDealer: PlayerId;
}

export interface CompletedRound {
  readonly number: number;
  readonly dealer: PlayerId;
  readonly previousDraw: boolean;
  readonly dealAttempts: number;
  readonly roundRevision: number;
  readonly result: RoundResult;
}

export interface MatchState {
  readonly config: MatchConfig;
  readonly phase: "playing" | "round_over" | "finished";
  readonly revision: number;
  readonly roundNumber: number;
  readonly dealAttempts: number;
  readonly round: RoundState;
  readonly history: readonly CompletedRound[];
}

function assertConfig(config: MatchConfig): void {
  const rules = DEAL_RULES[config.mode];
  if (
    !rules ||
    config.players.length !== rules.playerCount ||
    config.players.some((p) => typeof p !== "string" || !p.trim()) ||
    new Set(config.players).size !== config.players.length ||
    !config.players.includes(config.initialDealer)
  )
    throw new Error("Invalid match seats");
  if (!Number.isSafeInteger(config.roundLimit) || config.roundLimit < 1 || config.roundLimit > 100)
    throw new Error("Invalid round limit");
  if (config.cupRule !== undefined && !isCupRule(config.cupRule))
    throw new Error("Invalid cup rule");
  if (typeof config.bonusCards !== "boolean") throw new Error("Invalid bonus setting");
  assertExceptionPreset(config.mode, config.exceptionPreset);
}

function startDeal(config: MatchConfig, dealer: PlayerId, previousDraw: boolean, rng: RandomInt) {
  for (let dealAttempts = 1; dealAttempts <= MAX_DEAL_ATTEMPTS; dealAttempts++) {
    const round = startScoredRound(
      deal({
        mode: config.mode,
        players: config.players,
        dealer,
        bonusCards: config.bonusCards,
        deck: createDeck(rng, config.bonusCards),
      }),
      previousDraw,
      config.exceptionPreset,
      config.cupRule,
    );
    if (round.phase !== "redeal_required") return { round, dealAttempts };
  }
  throw new Error("Redeal attempt limit exceeded");
}

function nextDealer(players: readonly PlayerId[], completed: CompletedRound): PlayerId {
  if (completed.result.reason === "nagari") return completed.dealer;
  const offset = players.indexOf(completed.dealer);
  for (let i = 0; i < players.length; i++) {
    const id = players[(offset + i) % players.length]!;
    if (completed.result.winners.includes(id)) return id;
  }
  throw new Error("No round winner");
}

function settleRound(state: MatchState): MatchState {
  if (state.round.phase !== "finished") return state;
  const entry: CompletedRound = {
    number: state.roundNumber,
    dealer: state.round.board.dealer,
    previousDraw: state.round.previousDraw,
    dealAttempts: state.dealAttempts,
    roundRevision: state.round.revision,
    result: structuredClone(state.round.result!),
  };
  return {
    ...state,
    history: [...state.history, entry],
    phase: state.roundNumber === state.config.roundLimit ? "finished" : "round_over",
  };
}

export function createMatch(options: MatchOptions, rng: RandomInt): MatchState {
  const players = [...options.players];
  const rules = DEAL_RULES[options.mode];
  if (
    !rules ||
    players.length !== rules.playerCount ||
    new Set(players).size !== players.length ||
    players.some((p) => typeof p !== "string" || !p.trim())
  )
    throw new Error("Invalid match seats");
  let initialDealer = options.initialDealer;
  if (initialDealer === undefined) {
    const seat = rng(players.length);
    if (!Number.isInteger(seat) || seat < 0 || seat >= players.length)
      throw new Error("Invalid random seat");
    initialDealer = players[seat]!;
  }
  const config: MatchConfig = {
    mode: options.mode,
    players,
    initialDealer,
    roundLimit: options.roundLimit ?? 10,
    bonusCards: options.bonusCards ?? false,
    ...(options.cupRule === undefined ? {} : { cupRule: options.cupRule }),
    exceptionPreset: options.exceptionPreset ?? defaultExceptionPreset(options.mode),
  };
  assertConfig(config);
  const next = settleRound({
    config,
    phase: "playing",
    revision: 1,
    roundNumber: 1,
    ...startDeal(config, initialDealer, false, rng),
    history: [],
  });
  assertMatchState(next);
  return next;
}

function assertRevision(state: MatchState, expectedRevision: number): void {
  if (expectedRevision !== state.revision) throw new Error("Stale match revision");
}

export function applyMatchAction(
  state: MatchState,
  player: PlayerId,
  expectedRevision: number,
  action: unknown,
): MatchState {
  assertRevision(state, expectedRevision);
  assertMatchState(state);
  if (state.phase !== "playing") throw new Error("Match is not playing");
  const round = applyRoundAction(state.round, player, action);
  const next = settleRound({ ...state, round, revision: state.revision + 1 });
  assertMatchState(next);
  return next;
}

// Server-only transition. Call after clients have received the completed-round result.
export function advanceMatch(
  state: MatchState,
  expectedRevision: number,
  rng: RandomInt,
): MatchState {
  assertRevision(state, expectedRevision);
  assertMatchState(state);
  if (state.phase !== "round_over") throw new Error("No next round available");
  const last = state.history.at(-1)!;
  const next = settleRound({
    ...state,
    ...startDeal(
      state.config,
      nextDealer(state.config.players, last),
      last.result.reason === "nagari",
      rng,
    ),
    phase: "playing",
    roundNumber: state.roundNumber + 1,
    revision: state.revision + 1,
  });
  assertMatchState(next);
  return next;
}

export function getMatchActions(state: MatchState, player: PlayerId): RoundAction[] {
  return state.phase === "playing" ? getRoundActions(state.round, player) : [];
}

export function matchStandings(state: MatchState) {
  return state.config.players.map((id) => ({
    id,
    points: state.history.reduce(
      (sum, entry) => sum + entry.result.points.find((p) => p.id === id)!.delta,
      0,
    ),
    roundWins: state.history.filter((entry) => entry.result.winners.includes(id)).length,
  }));
}

export function getMatchWinners(state: MatchState): PlayerId[] {
  if (state.phase !== "finished") return [];
  const standings = matchStandings(state);
  const max = Math.max(...standings.map((p) => p.points));
  return standings.filter((p) => p.points === max).map((p) => p.id);
}

export function nagariStreak(state: MatchState): number {
  let streak = 0;
  for (
    let i = state.history.length - 1;
    i >= 0 && state.history[i]!.result.reason === "nagari";
    i--
  )
    streak++;
  return streak;
}

function validAttempts(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 1 && n <= MAX_DEAL_ATTEMPTS;
}

export function assertMatchState(state: MatchState): void {
  const { config, round, history } = state;
  assertConfig(config);
  assertRoundState(round);
  if (
    !Number.isSafeInteger(state.roundNumber) ||
    state.roundNumber < 1 ||
    state.roundNumber > config.roundLimit ||
    !validAttempts(state.dealAttempts)
  )
    throw new Error("Invalid match round");
  if (
    round.board.mode !== config.mode ||
    Boolean(round.board.bonusCards) !== config.bonusCards ||
    round.exceptionPreset !== config.exceptionPreset ||
    (round.cupRule ?? "auto") !== (config.cupRule ?? "auto") ||
    JSON.stringify(round.board.players.map((p) => p.id)) !== JSON.stringify(config.players) ||
    round.phase === "redeal_required"
  )
    throw new Error("Invalid round configuration");
  const settled = round.phase === "finished";
  const expectedPhase = settled
    ? state.roundNumber === config.roundLimit
      ? "finished"
      : "round_over"
    : "playing";
  if (state.phase !== expectedPhase || history.length !== state.roundNumber - Number(!settled))
    throw new Error("Invalid match phase or history length");
  let dealer = config.initialDealer;
  let previousDraw = false;
  let pastRevisions = 0;
  for (const [i, entry] of history.entries()) {
    const result = entry.result;
    if (
      entry.number !== i + 1 ||
      entry.dealer !== dealer ||
      entry.previousDraw !== previousDraw ||
      !validAttempts(entry.dealAttempts) ||
      !Number.isSafeInteger(entry.roundRevision) ||
      entry.roundRevision < 1
    )
      throw new Error("Invalid round history");
    if (
      !["stop", "nagari", "opening_quads", "three_ppeok", "heodang"].includes(result.reason) ||
      (result.reason === "nagari") !== (result.winners.length === 0) ||
      new Set(result.winners).size !== result.winners.length ||
      result.winners.some((id) => !config.players.includes(id)) ||
      (result.reason !== "opening_quads" && result.winners.length > 1) ||
      result.points.length !== config.players.length ||
      new Set(result.points.map((p) => p.id)).size !== config.players.length ||
      result.points.some((p) => !config.players.includes(p.id) || !Number.isSafeInteger(p.delta)) ||
      result.points.reduce((sum, p) => sum + p.delta, 0) !== 0
    )
      throw new Error("Invalid match settlement");
    if (entry.number < state.roundNumber) pastRevisions += entry.roundRevision;
    if (entry.number === state.roundNumber) {
      if (
        entry.dealer !== round.board.dealer ||
        entry.previousDraw !== round.previousDraw ||
        entry.roundRevision !== round.revision ||
        entry.dealAttempts !== state.dealAttempts ||
        JSON.stringify(entry.result) !== JSON.stringify(round.result)
      )
        throw new Error("Current round settlement mismatch");
    }
    dealer = nextDealer(config.players, entry);
    previousDraw = result.reason === "nagari";
  }
  if (!settled && (round.board.dealer !== dealer || round.previousDraw !== previousDraw))
    throw new Error("Incorrect dealer or Nagari carryover");
  if (!Number.isSafeInteger(state.revision) || state.revision !== pastRevisions + round.revision)
    throw new Error("Invalid match revision");
  const standings = matchStandings(state);
  if (
    standings.some((p) => !Number.isSafeInteger(p.points)) ||
    standings.reduce((sum, p) => sum + p.points, 0) !== 0
  )
    throw new Error("Invalid cumulative points");
}

export function getMatchView(state: MatchState, player: PlayerId) {
  const round = getRoundView(state.round, player);
  return {
    config: structuredClone(state.config),
    phase: state.phase,
    revision: state.revision,
    roundNumber: state.roundNumber,
    dealAttempts: state.dealAttempts,
    round,
    history: structuredClone(state.history),
    standings: matchStandings(state),
    nagariStreak: nagariStreak(state),
    winners: getMatchWinners(state),
    legalActions:
      state.phase === "playing" ? round.legalActions.map((action) => ({ ...action })) : [],
  };
}
