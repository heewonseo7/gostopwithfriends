import { parseTurnAction } from "./actions.ts";
import { getCard, isBonusCard } from "./cards.ts";
import type { CardId } from "./cards.ts";
import { inspectOpening } from "./deal.ts";
import { assertCompleteDeck } from "./deck.ts";
import { DEAL_RULES } from "./rules.ts";
import type { OpeningState, PlayerId, PlayerState } from "./state.ts";

export type TurnPhase =
  | "play_card"
  | "choose_match"
  | "turn_complete"
  | "exhausted"
  | "redeal_required"
  | "opening_quads";

export interface Stack {
  readonly bonusCards?: readonly CardId[];
  readonly month: number;
  readonly owner: PlayerId | null;
}

export interface SpecialCapture {
  readonly kind:
    "ppeok" | "jjok" | "ttadak" | "sweep" | "stack_capture" | "ja_ppeok" | "shake" | "bomb";
  readonly month: number | null;
  readonly piReward: 0 | 1 | 2;
}

export interface TurnRecord {
  readonly preplayBonuses?: readonly CardId[];
  readonly stockBonuses?: readonly CardId[];
  readonly playerId: PlayerId;
  readonly played: CardId | null;
  readonly playedCards: readonly CardId[];
  readonly move: "play_card" | "shake" | "bomb" | "draw_only";
  readonly revealed: readonly CardId[];
  readonly drawn: CardId;
  readonly captured: readonly CardId[];
  readonly specials: readonly SpecialCapture[];
}

export interface PlayerAbilities {
  readonly id: PlayerId;
  readonly shakenMonths: readonly number[];
  readonly revealedCards?: readonly CardId[];
  readonly bombedMonths: readonly number[];
  readonly drawOnlyCount: number;
}

export function drawOnlyCredits(abilities: PlayerAbilities): number {
  return 2 * abilities.bombedMonths.length - abilities.drawOnlyCount;
}

export interface TurnState extends Omit<OpeningState, "phase" | "revision"> {
  readonly phase: TurnPhase;
  readonly preplayBonuses?: readonly CardId[];
  readonly revision: number;
  readonly turn: number;
  readonly abilities: readonly PlayerAbilities[];
  readonly stacks: readonly Stack[];
  readonly pending: { readonly card: CardId; readonly options: readonly CardId[] } | null;
  readonly lastTurn: TurnRecord | null;
}

export type TurnAction =
  | { readonly type: "claim_bonus"; readonly card: CardId }
  | { readonly type: "play_card"; readonly card: CardId; readonly target?: CardId }
  | { readonly type: "choose_match"; readonly target: CardId }
  | { readonly type: "shake"; readonly card: CardId }
  | { readonly type: "bomb"; readonly month: number }
  | { readonly type: "draw_only" };

const monthOf = (id: CardId) => getCard(id).month;

export function matchingCards(table: readonly CardId[], card: CardId): CardId[] {
  if (isBonusCard(card)) return [];
  const month = monthOf(card);
  return table.filter((id) => monthOf(id) === month);
}

export function startRound(opening: OpeningState): TurnState {
  const inspection = inspectOpening(opening);
  const phase = inspection.tableQuads.length
    ? "redeal_required"
    : inspection.players.some((p) => p.quads.length)
      ? "opening_quads"
      : "play_card";
  const state: TurnState = {
    ...opening,
    phase,
    revision: 1,
    turn: 0,
    abilities: opening.players.map((p) => ({
      id: p.id,
      shakenMonths: [],
      bombedMonths: [],
      drawOnlyCount: 0,
    })),
    stacks: inspection.tableTriples.map((month) => ({ month, owner: null })),
    pending: null,
    lastTurn: null,
  };
  assertTurnState(state);
  return state;
}

export function getLegalActions(state: TurnState, playerId: PlayerId): TurnAction[] {
  if (playerId !== state.currentPlayer) return [];
  if (state.phase === "choose_match") {
    return state.pending!.options.map((target) => ({ type: "choose_match", target }));
  }
  if (state.phase !== "play_card") return [];
  const player = state.players.find((p) => p.id === playerId);
  const hand = player?.hand ?? [];
  const abilities = state.abilities.find((a) => a.id === playerId)!;
  const groups: CardId[][] = [];
  const floor: CardId[][] = [];
  for (const card of state.table) (floor[monthOf(card)] ??= []).push(card);
  const actions = hand.flatMap<TurnAction>((card) => {
    if (isBonusCard(card)) return [{ type: "claim_bonus", card }];
    const month = monthOf(card);
    (groups[month] ??= []).push(card);
    const matches = floor[month] ?? [];
    return matches.length === 2
      ? matches.map((target) => ({ type: "play_card", card, target }))
      : [{ type: "play_card", card }];
  });
  for (let month = 1; month <= 12; month++) {
    const triple = groups[month];
    if (
      triple?.length !== 3 ||
      abilities.shakenMonths.includes(month) ||
      abilities.bombedMonths.includes(month)
    )
      continue;
    const matchCount = floor[month]?.length ?? 0;
    if (matchCount === 0)
      actions.push(...triple.map<TurnAction>((card) => ({ type: "shake", card })));
    if (matchCount === 1) actions.push({ type: "bomb", month });
  }
  if (drawOnlyCredits(abilities) > 0) actions.push({ type: "draw_only" });
  return actions;
}

function sameAction(a: TurnAction, b: TurnAction): boolean {
  if (a.type === "play_card" && b.type === "play_card")
    return a.card === b.card && a.target === b.target;
  if (a.type === "claim_bonus" && b.type === "claim_bonus") return a.card === b.card;
  if (a.type === "shake" && b.type === "shake") return a.card === b.card;
  if (a.type === "bomb" && b.type === "bomb") return a.month === b.month;
  if (a.type === "draw_only" && b.type === "draw_only") return true;
  return a.type === "choose_match" && b.type === "choose_match" && a.target === b.target;
}

interface WorkingTurn {
  table: CardId[];
  stacks: Stack[];
  captured: CardId[];
  specials: SpecialCapture[];
}

function capture(work: WorkingTurn, ids: readonly CardId[]) {
  work.table = work.table.filter((id) => !ids.includes(id));
  work.captured.push(...ids);
}

function resolveCard(
  work: WorkingTurn,
  card: CardId,
  matches: readonly CardId[],
  player: PlayerId,
  target?: CardId,
): void {
  if (matches.length === 0) {
    work.table.push(card);
  } else if (matches.length === 3) {
    const month = monthOf(card);
    const stack = work.stacks.find((s) => s.month === month);
    if (!stack) throw new Error("Untracked triple");
    capture(work, [card, ...matches, ...(stack.bonusCards ?? [])]);
    work.stacks = work.stacks.filter((s) => s.month !== month);
    const own = stack.owner === player;
    work.specials.push({ kind: own ? "ja_ppeok" : "stack_capture", month, piReward: own ? 2 : 1 });
  } else {
    capture(work, [card, matches.length === 2 ? target! : matches[0]!]);
  }
}

function commitCaptures(
  players: readonly PlayerState[],
  playerId: PlayerId,
  captured: readonly CardId[],
): PlayerState[] {
  return players.map((p) =>
    p.id === playerId ? { ...p, captured: [...p.captured, ...captured] } : p,
  );
}

function lastTurnRewards(specials: readonly SpecialCapture[], final: boolean): SpecialCapture[] {
  return specials.map((s) =>
    final && (s.kind === "jjok" || s.kind === "ttadak" || s.kind === "sweep")
      ? { ...s, piReward: 0 }
      : s,
  );
}

export function applyTurnAction(
  state: TurnState,
  playerId: PlayerId,
  rawAction: unknown,
): TurnState {
  const action = parseTurnAction(rawAction);
  assertTurnState(state);
  if (!getLegalActions(state, playerId).some((legal) => sameAction(legal, action)))
    throw new Error("Illegal action");

  if (action.type === "claim_bonus") {
    const next: TurnState = {
      ...state,
      revision: state.revision + 1,
      deck: state.deck.slice(1),
      players: state.players.map((p) =>
        p.id === playerId
          ? {
              ...p,
              hand: [...p.hand.filter((id) => id !== action.card), state.deck[0]!],
              captured: [...p.captured, action.card],
            }
          : p,
      ),
      preplayBonuses: [...(state.preplayBonuses ?? []), action.card],
    };
    assertTurnState(next);
    return next;
  }

  if (action.type === "choose_match") {
    const pending = state.pending!;
    const record = state.lastTurn!;
    const selected = [pending.card, action.target];
    const next: TurnState = {
      ...state,
      phase: "turn_complete",
      revision: state.revision + 1,
      table: state.table.filter((id) => id !== action.target),
      players: commitCaptures(state.players, playerId, selected),
      pending: null,
      lastTurn: { ...record, captured: [...record.captured, ...selected] },
    };
    assertTurnState(next);
    return next;
  }

  const hand = state.players.find((p) => p.id === playerId)!.hand;
  const playedCards =
    action.type === "bomb"
      ? hand.filter((id) => monthOf(id) === action.month)
      : action.type === "draw_only"
        ? []
        : [action.card];
  const played = playedCards[0] ?? null;
  const revealed =
    action.type === "shake" ? hand.filter((id) => monthOf(id) === monthOf(action.card)) : [];
  const abilities = state.abilities.map((a) => {
    if (a.id !== playerId) return a;
    if (action.type === "shake")
      return {
        ...a,
        shakenMonths: [...a.shakenMonths, monthOf(action.card)],
        revealedCards: [...(a.revealedCards ?? []), ...revealed],
      };
    if (action.type === "bomb") return { ...a, bombedMonths: [...a.bombedMonths, action.month] };
    if (action.type === "draw_only") return { ...a, drawOnlyCount: a.drawOnlyCount + 1 };
    return a;
  });
  const deck = [...state.deck];
  const stockBonuses: CardId[] = [];
  while (isBonusCard(deck[0]!)) stockBonuses.push(deck.shift()!);
  const drawn = deck.shift()!;
  if (effectiveStock(state) === 1) stockBonuses.push(...deck.splice(0));
  const players = state.players.map((p) =>
    p.id === playerId ? { ...p, hand: p.hand.filter((id) => !playedCards.includes(id)) } : p,
  );
  const work: WorkingTurn = {
    table: [...state.table],
    stacks: [...state.stacks],
    captured: [],
    specials: [],
  };
  const handMatches = played ? matchingCards(work.table, played) : [];
  const month = played ? monthOf(played) : null;
  let pending: TurnState["pending"] = null;

  if (action.type === "shake") work.specials.push({ kind: "shake", month, piReward: 0 });
  if (action.type === "bomb") {
    capture(work, [...playedCards, ...handMatches]);
    work.specials.push({ kind: "bomb", month, piReward: 1 });
  }
  if (played && action.type !== "bomb" && month === monthOf(drawn)) {
    switch (handMatches.length) {
      case 0:
        capture(work, [played, drawn]);
        work.specials.push({ kind: "jjok", month, piReward: 1 });
        break;
      case 1:
        work.table.push(played, drawn);
        work.stacks.push({
          month,
          owner: playerId,
          ...(stockBonuses.length ? { bonusCards: stockBonuses } : {}),
        });
        work.specials.push({ kind: "ppeok", month, piReward: 0 });
        break;
      case 2:
        capture(work, [played, drawn, ...handMatches]);
        work.specials.push({ kind: "ttadak", month, piReward: 1 });
        break;
      default:
        throw new Error("Impossible same-month draw");
    }
  } else {
    if (played && action.type !== "bomb")
      resolveCard(
        work,
        played,
        handMatches,
        playerId,
        action.type === "play_card" ? action.target : undefined,
      );
    const stockMatches = matchingCards(work.table, drawn);
    if (stockMatches.length === 2) {
      pending = { card: drawn, options: stockMatches };
    } else {
      resolveCard(work, drawn, stockMatches, playerId);
    }
  }

  if (
    !pending &&
    (action.type === "play_card" || action.type === "shake") &&
    work.table.length === 0 &&
    state.table.length === 2 &&
    monthOf(state.table[0]!) !== monthOf(state.table[1]!)
  ) {
    work.specials.push({ kind: "sweep", month: null, piReward: 1 });
  }
  if (!work.specials.some((s) => s.kind === "ppeok")) work.captured.push(...stockBonuses);
  const next: TurnState = {
    ...state,
    preplayBonuses: [],
    phase: pending ? "choose_match" : "turn_complete",
    revision: state.revision + 1,
    players: commitCaptures(players, playerId, work.captured),
    table: work.table,
    deck,
    stacks: work.stacks,
    abilities,
    pending,
    lastTurn: {
      playerId,
      ...(state.preplayBonuses?.length ? { preplayBonuses: state.preplayBonuses } : {}),
      ...(stockBonuses.length ? { stockBonuses } : {}),
      played,
      playedCards,
      move: action.type,
      revealed,
      drawn,
      captured: work.captured,
      specials: lastTurnRewards(work.specials, deck.length === 0),
    },
  };
  assertTurnState(next);
  return next;
}

// Low-level turn advance; callers must settle rewards and score first for actual games.
export function advanceResolvedTurn(state: TurnState): TurnState {
  assertTurnState(state);
  if (state.phase !== "turn_complete") throw new Error("Turn must be complete");
  const i = state.players.findIndex((p) => p.id === state.currentPlayer);
  const next: TurnState = {
    ...state,
    phase: state.deck.length === 0 ? "exhausted" : "play_card",
    currentPlayer:
      state.deck.length === 0
        ? state.currentPlayer
        : state.players[(i + 1) % state.players.length]!.id,
    turn: state.turn + 1,
    revision: state.revision + 1,
  };
  assertTurnState(next);
  return next;
}

// Diagnostic bypass for capture-only simulations.
export const advanceUnscored = advanceResolvedTurn;

function effectiveStock(state: TurnState): number {
  if (!state.bonusCards) return state.deck.length;
  return (
    state.deck.length -
    [...state.deck, ...state.players.flatMap((p) => p.hand)].filter(isBonusCard).length
  );
}

export function assertTurnState(state: TurnState): void {
  const rules = DEAL_RULES[state.mode];
  if (
    ![
      "play_card",
      "choose_match",
      "turn_complete",
      "exhausted",
      "redeal_required",
      "opening_quads",
    ].includes(state.phase)
  )
    throw new Error("Unknown turn phase");
  const seats = state.players.map((p) => p.id);
  if (
    !rules ||
    seats.length !== rules.playerCount ||
    new Set(seats).size !== seats.length ||
    seats.some((id) => !id.trim()) ||
    !seats.includes(state.dealer) ||
    !seats.includes(state.currentPlayer)
  )
    throw new Error("Invalid seats");
  if (
    !Number.isSafeInteger(state.revision) ||
    state.revision < 1 ||
    !Number.isSafeInteger(state.turn) ||
    state.turn < 0
  )
    throw new Error("Invalid revision or turn");
  if ((state.phase === "choose_match") !== !!state.pending)
    throw new Error("Invalid pending phase");
  const hands = state.players.flatMap((p) => p.hand);
  assertCompleteDeck(
    [
      ...state.deck,
      ...state.table,
      ...hands,
      ...state.players.flatMap((p) => p.captured),
      ...(state.pending ? [state.pending.card] : []),
      ...state.stacks.flatMap((stack) => stack.bonusCards ?? []),
    ],
    state.bonusCards,
  );
  if (
    state.table.some(isBonusCard) ||
    state.stacks.some((stack) => stack.bonusCards?.some((id) => !isBonusCard(id))) ||
    (state.pending && isBonusCard(state.pending.card))
  )
    throw new Error("Invalid bonus card location");
  if (
    state.preplayBonuses?.some(
      (id) =>
        !isBonusCard(id) ||
        !state.players.find((p) => p.id === state.currentPlayer)?.captured.includes(id),
    )
  )
    throw new Error("Invalid preplay bonus history");
  if (
    state.abilities.length !== seats.length ||
    new Set(state.abilities.map((a) => a.id)).size !== seats.length ||
    state.abilities.some((a) => !seats.includes(a.id))
  )
    throw new Error("Invalid ability seats");
  for (const a of state.abilities) {
    const months = [...a.shakenMonths, ...a.bombedMonths];
    if (
      new Set(months).size !== months.length ||
      months.some((m) => !Number.isInteger(m) || m < 1 || m > 12) ||
      !Number.isInteger(a.drawOnlyCount) ||
      a.drawOnlyCount < 0 ||
      drawOnlyCredits(a) < 0
    )
      throw new Error("Invalid special move history");
  }
  const remaining = effectiveStock(state);
  if (hands.length + state.abilities.reduce((sum, a) => sum + drawOnlyCredits(a), 0) !== remaining)
    throw new Error("Stock and hand count mismatch");
  const handSize = rules.handPackets[0] + rules.handPackets[1];
  const initialStock = handSize * rules.playerCount;
  const inProgress = state.phase === "choose_match" || state.phase === "turn_complete";
  if (initialStock - remaining !== state.turn + Number(inProgress))
    throw new Error("Turn count mismatch");
  const dealerIndex = seats.indexOf(state.dealer);
  const expectedTurn = state.phase === "exhausted" ? state.turn - 1 : state.turn;
  if (state.currentPlayer !== seats[(dealerIndex + expectedTurn) % seats.length])
    throw new Error("Incorrect current player");
  for (let offset = 0; offset < seats.length; offset++) {
    const seat = (dealerIndex + offset) % seats.length;
    const consumed = state.turn + Number(inProgress);
    const played = Math.floor(consumed / seats.length) + Number(offset < consumed % seats.length);
    const ability = state.abilities.find((a) => a.id === seats[seat])!;
    const credits = drawOnlyCredits(ability);
    if (ability.shakenMonths.length + ability.bombedMonths.length + ability.drawOnlyCount > played)
      throw new Error("Too many special moves for turn count");
    for (const month of ability.bombedMonths) {
      if (
        [
          ...state.deck,
          ...state.table,
          ...hands,
          ...(state.pending ? [state.pending.card] : []),
        ].some((id) => monthOf(id) === month)
      )
        throw new Error("Bombed month not fully captured");
    }
    const revealed = ability.revealedCards ?? [];
    if (
      new Set(revealed).size !== revealed.length ||
      revealed.length !== ability.shakenMonths.length * 3 ||
      revealed.some((id) => !ability.shakenMonths.includes(monthOf(id))) ||
      ability.shakenMonths.some(
        (month) => revealed.filter((id) => monthOf(id) === month).length !== 3,
      )
    )
      throw new Error("Invalid revealed hand");
    if (state.players[seat]!.hand.length + credits !== handSize - played)
      throw new Error("Incorrect hand size for turn");
  }
  if (state.phase === "play_card" && state.deck.length === 0) throw new Error("No remaining stock");
  if (state.phase === "exhausted" && (state.deck.length || state.table.length))
    throw new Error("Exhausted round has cards remaining");
  if (inProgress && (!state.lastTurn || state.lastTurn.playerId !== state.currentPlayer))
    throw new Error("Missing or incorrect last turn");
  if (state.pending) {
    const matches = matchingCards(state.table, state.pending.card);
    if (
      matches.length !== 2 ||
      state.pending.options.length !== 2 ||
      new Set(state.pending.options).size !== 2 ||
      state.pending.options.some((id) => !matches.includes(id))
    )
      throw new Error("Invalid stock choice");
    if (state.lastTurn?.drawn !== state.pending.card) throw new Error("Pending card mismatch");
  }
  if (new Set(state.stacks.map((s) => s.month)).size !== state.stacks.length)
    throw new Error("Duplicate stack");
  const tableCounts = new Uint8Array(13);
  for (const id of state.table) tableCounts[monthOf(id)]!++;
  for (let month = 1; month <= 12; month++) {
    const count = tableCounts[month];
    const stack = state.stacks.find((s) => s.month === month);
    if (count === 4 && state.phase !== "redeal_required") throw new Error("Unexpected table quad");
    if (
      (count === 3) !== !!stack ||
      (stack && stack.owner !== null && !seats.includes(stack.owner))
    )
      throw new Error("Invalid stack metadata");
  }
  if (state.stacks.some((s) => s.month < 1 || s.month > 12 || !Number.isInteger(s.month)))
    throw new Error("Invalid stack month");
}

export function getTurnView(state: TurnState, playerId: PlayerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error("Unknown player");
  return {
    mode: state.mode,
    phase: state.phase,
    revision: state.revision,
    turn: state.turn,
    dealer: state.dealer,
    currentPlayer: state.currentPlayer,
    hand: [...player.hand],
    deckCount: state.deck.length,
    table: [...state.table],
    players: state.players.map((p) => ({
      id: p.id,
      handCount: p.hand.length,
      captured: [...p.captured],
    })),
    stacks: structuredClone(state.stacks),
    preplayBonuses: [...(state.preplayBonuses ?? [])],
    abilities: state.abilities.map((a) => ({
      id: a.id,
      shakeCount: a.shakenMonths.length,
      bombCount: a.bombedMonths.length,
      drawOnlyCredits: drawOnlyCredits(a),
      revealed: state.players
        .find((p) => p.id === a.id)!
        .hand.filter((id) => a.revealedCards?.includes(id)),
    })),
    pending: state.pending
      ? { card: state.pending.card, options: [...state.pending.options] }
      : null,
    lastTurn: state.lastTurn ? structuredClone(state.lastTurn) : null,
    legalActions: getLegalActions(state, playerId),
  };
}
