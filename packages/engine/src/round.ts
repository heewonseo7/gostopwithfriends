import { parseRoundAction } from "./actions.ts";
import { assertExceptionPreset, defaultExceptionPreset, evaluateExceptions } from "./exceptions.ts";
import type { ExceptionPreset, CompletedTurn, SideAward } from "./exceptions.ts";
import { inspectOpening } from "./deal.ts";
import { DEAL_RULES, isCupRule, type CupRule } from "./rules.ts";
import { calculateScore, pointsFromLiabilities, settleStop } from "./scoring.ts";
import type { Declaration, RoundResult, ScoreBreakdown } from "./scoring.ts";
import { settleRewards } from "./rewards.ts";
import type { PiTransfer } from "./rewards.ts";
import type { OpeningState, PlayerId } from "./state.ts";
import {
  advanceResolvedTurn,
  applyTurnAction,
  assertTurnState,
  getLegalActions,
  getTurnView,
  startRound,
} from "./turn.ts";
import type { TurnAction, TurnState } from "./turn.ts";

export type RoundAction = TurnAction | { readonly type: "go" } | { readonly type: "stop" };
export interface RoundState {
  readonly phase: "playing" | "go_stop" | "finished" | "redeal_required";
  readonly revision: number;
  readonly board: TurnState;
  readonly declarations: readonly {
    readonly id: PlayerId;
    readonly goCount: number;
    readonly lastGoScore: number | null;
  }[];
  readonly previousDraw: boolean;
  readonly exceptionPreset: ExceptionPreset;
  readonly cupRule?: CupRule;
  readonly completedTurns: readonly CompletedTurn[];
  readonly result: RoundResult | null;
  readonly lastTransfers: readonly PiTransfer[];
}

export function canDeclare(score: number, threshold: number, declaration: Declaration): boolean {
  return (
    score >= threshold && (declaration.lastGoScore === null || score > declaration.lastGoScore)
  );
}

function openingQuadResult(opening: OpeningState, previousDraw: boolean): RoundResult {
  const inspection = inspectOpening(opening);
  const winners = inspection.players.filter((p) => p.quads.length > 0).map((p) => p.id);
  if (!winners.length || inspection.tableQuads.length) throw new Error("Invalid opening winner");
  const losers = opening.players.filter((p) => !winners.includes(p.id));
  const award = (opening.mode === "matgo" ? 10 : 5) * (previousDraw ? 2 : 1);
  const points = opening.players.map((p) => ({
    id: p.id,
    delta: winners.includes(p.id) ? award * losers.length : -award * winners.length,
  }));
  return { reason: "opening_quads", winners, liabilities: [], points };
}

export function startScoredRound(
  opening: OpeningState,
  previousDraw = false,
  exceptionPreset = defaultExceptionPreset(opening.mode),
  cupRule: CupRule = "auto",
): RoundState {
  assertExceptionPreset(opening.mode, exceptionPreset);
  const board = startRound(opening);
  const result = board.phase === "opening_quads" ? openingQuadResult(opening, previousDraw) : null;
  const state: RoundState = {
    phase: board.phase === "redeal_required" ? "redeal_required" : result ? "finished" : "playing",
    revision: 1,
    board,
    declarations: opening.players.map((p) => ({ id: p.id, goCount: 0, lastGoScore: null })),
    previousDraw,
    exceptionPreset,
    ...(cupRule === "auto" ? {} : { cupRule }),
    completedTurns: [],
    result,
    lastTransfers: [],
  };
  assertRoundState(state);
  return state;
}

export function roundScores(state: RoundState): {
  id: PlayerId;
  score: ScoreBreakdown;
  declaration: Declaration;
  shakeCount: number;
  bombCount: number;
}[] {
  return state.board.players.map((p) => ({
    id: p.id,
    score: calculateScore(p.captured, state.cupRule),
    declaration: { ...state.declarations.find((d) => d.id === p.id)! },
    shakeCount: state.board.abilities.find((a) => a.id === p.id)!.shakenMonths.length,
    bombCount: state.board.abilities.find((a) => a.id === p.id)!.bombedMonths.length,
  }));
}

export function getRoundActions(state: RoundState, player: PlayerId): RoundAction[] {
  if (state.phase === "go_stop" && player === state.board.currentPlayer)
    return state.board.deck.length ? [{ type: "go" }, { type: "stop" }] : [{ type: "stop" }];
  if (state.phase === "playing") return getLegalActions(state.board, player);
  return [];
}

function exceptionStatus(state: RoundState) {
  return evaluateExceptions(
    state.exceptionPreset,
    state.board.players.map((p) => p.id),
    state.completedTurns,
  );
}

function withSideAwards(result: RoundResult, awards: readonly SideAward[]): RoundResult {
  if (!awards.length) return result;
  return {
    ...result,
    sideAwards: awards,
    points: result.points.map((p) => ({
      ...p,
      delta:
        p.delta +
        awards.reduce(
          (sum, award) =>
            sum +
            (p.id === award.recipient
              ? award.pointsPerOpponent * (result.points.length - 1)
              : -award.pointsPerOpponent),
          0,
        ),
    })),
  };
}

function exceptionalResult(state: RoundState): RoundResult | null {
  const { terminal, awards } = exceptionStatus(state);
  if (!terminal) return null;
  const players = state.board.players.map((p) => p.id);
  const base = terminal.pointsPerOpponent;
  const factor = state.previousDraw ? 2 : 1;
  const liabilities = players
    .filter((id) => id !== terminal.winner)
    .map((opponent) => ({
      opponent,
      payer: opponent,
      base,
      goBonus: 0,
      multipliers: state.previousDraw ? [{ reason: "nagari" as const, factor }] : [],
      points: base * factor,
    }));
  return withSideAwards(
    pointsFromLiabilities(players, [terminal.winner], liabilities, terminal.reason),
    awards,
  );
}

function drawResult(state: RoundState): RoundResult {
  return withSideAwards(
    pointsFromLiabilities(
      state.board.players.map((p) => p.id),
      [],
      [],
      "nagari",
    ),
    exceptionStatus(state).awards,
  );
}

function advance(state: RoundState): RoundState {
  const board = advanceResolvedTurn(state.board);
  if (board.phase === "exhausted")
    return {
      ...state,
      board,
      phase: "finished",
      result: drawResult(state),
    };
  return { ...state, board, phase: "playing" };
}

function finishStopped(state: RoundState): RoundState {
  const scores = roundScores(state);
  const winner = scores.find((p) => p.id === state.board.currentPlayer)!;
  return {
    ...state,
    phase: "finished",
    result: withSideAwards(
      settleStop(
        state.board.mode,
        winner,
        scores.filter((p) => p.id !== winner.id),
        state.previousDraw,
      ),
      exceptionStatus(state).awards,
    ),
  };
}

export function applyRoundAction(
  state: RoundState,
  player: PlayerId,
  rawAction: unknown,
): RoundState {
  const action = parseRoundAction(rawAction);
  assertRoundState(state);
  if (player !== state.board.currentPlayer) throw new Error("Wrong player");
  let next: RoundState;
  if (action.type === "go" || action.type === "stop") {
    if (state.phase !== "go_stop" || (action.type === "go" && !state.board.deck.length))
      throw new Error("Illegal Go/Stop");
    if (action.type === "stop") next = finishStopped(state);
    else {
      const score = roundScores(state).find((p) => p.id === player)!.score.total;
      next = advance({
        ...state,
        declarations: state.declarations.map((d) =>
          d.id === player ? { ...d, goCount: d.goCount + 1, lastGoScore: score } : d,
        ),
      });
    }
  } else {
    if (state.phase !== "playing") throw new Error("Round is not awaiting a card action");
    const board = applyTurnAction(state.board, player, action);
    next = { ...state, board, lastTransfers: [] };
    if (board.phase === "turn_complete") {
      const settled = settleRewards(board.players, player, board.lastTurn!.specials, state.cupRule);
      next = {
        ...next,
        board: { ...board, players: settled.players },
        lastTransfers: settled.transfers,
        completedTurns: [
          ...state.completedTurns,
          {
            playerId: player,
            ppeok: board.lastTurn!.specials.some((s) => s.kind === "ppeok"),
            captured:
              board.lastTurn!.captured.length > 0 ||
              Boolean(board.lastTurn!.preplayBonuses?.length) ||
              settled.transfers.length > 0,
          },
        ],
      };
      const result = exceptionalResult(next);
      const current = roundScores(next).find((p) => p.id === player)!;
      next = result
        ? { ...next, phase: "finished", result }
        : canDeclare(current.score.total, DEAL_RULES[board.mode].stopThreshold, current.declaration)
          ? { ...next, phase: "go_stop" }
          : advance(next);
    }
  }
  next = { ...next, revision: state.revision + 1 };
  assertRoundState(next);
  return next;
}

export function assertRoundState(state: RoundState): void {
  assertTurnState(state.board);
  if (!["playing", "go_stop", "finished", "redeal_required"].includes(state.phase))
    throw new Error("Unknown round phase");
  const ids = state.board.players.map((p) => p.id);
  assertExceptionPreset(state.board.mode, state.exceptionPreset);
  if (state.cupRule !== undefined && !isCupRule(state.cupRule)) throw new Error("Invalid cup rule");
  const completed = state.board.turn + Number(state.board.phase === "turn_complete");
  const dealerIndex = ids.indexOf(state.board.dealer);
  if (
    state.completedTurns.length !== completed ||
    state.completedTurns.some((t, i) => t.playerId !== ids[(dealerIndex + i) % ids.length])
  )
    throw new Error("Invalid completed-turn history");
  if (state.board.phase === "turn_complete") {
    const record = state.board.lastTurn!;
    const event = state.completedTurns.at(-1)!;
    if (
      event.ppeok !== record.specials.some((s) => s.kind === "ppeok") ||
      event.captured !==
        (record.captured.length > 0 ||
          Boolean(record.preplayBonuses?.length) ||
          state.lastTransfers.length > 0)
    )
      throw new Error("Invalid latest completed turn");
  }
  const exceptional = exceptionalResult(state);
  if (
    exceptional &&
    (state.phase !== "finished" || JSON.stringify(state.result) !== JSON.stringify(exceptional))
  )
    throw new Error("Missing exceptional result");
  if (
    state.declarations.length !== ids.length ||
    new Set(state.declarations.map((d) => d.id)).size !== ids.length ||
    state.declarations.some(
      (d) =>
        !ids.includes(d.id) ||
        !Number.isInteger(d.goCount) ||
        d.goCount < 0 ||
        d.goCount > state.completedTurns.filter((t) => t.playerId === d.id).length ||
        (d.goCount === 0) !== (d.lastGoScore === null) ||
        (d.lastGoScore !== null &&
          (!Number.isInteger(d.lastGoScore) ||
            d.lastGoScore < DEAL_RULES[state.board.mode].stopThreshold)),
    )
  )
    throw new Error("Invalid declaration");
  if (!Number.isSafeInteger(state.revision) || state.revision < 1)
    throw new Error("Invalid round revision");
  if (typeof state.previousDraw !== "boolean") throw new Error("Invalid draw carryover");
  if ((state.phase === "finished") !== !!state.result) throw new Error("Invalid result phase");
  if (state.phase === "playing" && !["play_card", "choose_match"].includes(state.board.phase))
    throw new Error("Invalid playing board");
  if (state.phase === "redeal_required") {
    if (state.board.phase !== "redeal_required") throw new Error("Invalid redeal board");
    const opening = inspectOpening({ ...state.board, phase: "opening", revision: 0 });
    if (!opening.tableQuads.length) throw new Error("Invalid redeal board");
  }
  if (state.phase === "go_stop") {
    const current = roundScores(state).find((p) => p.id === state.board.currentPlayer)!;
    if (
      state.board.phase !== "turn_complete" ||
      !canDeclare(
        current.score.total,
        DEAL_RULES[state.board.mode].stopThreshold,
        current.declaration,
      )
    )
      throw new Error("Invalid Go/Stop decision");
  }
  if (state.result) {
    const reason = state.result.reason;
    if (
      reason === "stop" &&
      (state.board.phase !== "turn_complete" ||
        !canDeclare(
          roundScores(state).find((p) => p.id === state.board.currentPlayer)!.score.total,
          DEAL_RULES[state.board.mode].stopThreshold,
          state.declarations.find((d) => d.id === state.board.currentPlayer)!,
        ) ||
        JSON.stringify(state.result) !== JSON.stringify(finishStopped(state).result))
    )
      throw new Error("Invalid stop result");
    if (
      reason === "nagari" &&
      (state.board.phase !== "exhausted" ||
        JSON.stringify(state.result) !== JSON.stringify(drawResult(state)))
    )
      throw new Error("Invalid draw result");
    if (
      (reason === "three_ppeok" || reason === "heodang") &&
      (!exceptional || state.board.phase !== "turn_complete")
    )
      throw new Error("Invalid exceptional result");
    if (!["stop", "nagari", "opening_quads", "three_ppeok", "heodang"].includes(reason))
      throw new Error("Invalid result reason");
    if (
      reason === "opening_quads" &&
      (state.board.phase !== "opening_quads" ||
        JSON.stringify(state.result) !==
          JSON.stringify(
            openingQuadResult(
              { ...state.board, phase: "opening", revision: 0 },
              state.previousDraw,
            ),
          ))
    )
      throw new Error("Invalid opening result");
    if (
      state.result.points.length !== ids.length ||
      new Set(state.result.points.map((p) => p.id)).size !== ids.length ||
      state.result.points.some((p) => !ids.includes(p.id) || !Number.isSafeInteger(p.delta)) ||
      state.result.points.reduce((sum, p) => sum + p.delta, 0) !== 0
    )
      throw new Error("Invalid settlement");
  }
}

export function getRoundView(state: RoundState, player: PlayerId) {
  const turn = getTurnView(state.board, player);
  return {
    ...turn,
    phase: state.phase,
    boardPhase: state.board.phase,
    revision: state.revision,
    scores: roundScores(state),
    previousDraw: state.previousDraw,
    exceptionPreset: state.exceptionPreset,
    ...(state.cupRule ? { cupRule: state.cupRule } : {}),
    exceptions: exceptionStatus(state),
    result: state.result ? structuredClone(state.result) : null,
    lastTransfers: structuredClone(state.lastTransfers),
    legalActions: state.phase === "playing" ? turn.legalActions : getRoundActions(state, player),
  };
}
