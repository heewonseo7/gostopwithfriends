import type { CardId } from "../../../packages/engine/src/cards.ts";
import type { PiTransfer } from "../../../packages/engine/src/rewards.ts";
import type { SpecialCapture, TurnRecord } from "../../../packages/engine/src/turn.ts";
import type { ClientState } from "./multiplayer.ts";
import { initialClientState } from "./multiplayer.ts";

export const specialLabels: Record<SpecialCapture["kind"], string> = {
  ppeok: "Ppeok · 뻑",
  jjok: "Jjok · 쪽",
  ttadak: "Ttadak · 따닥",
  sweep: "Sweep · 싹쓸이",
  stack_capture: "Stack capture · 뻑 먹기",
  ja_ppeok: "Own stack capture · 자뻑",
  shake: "Shake · 흔들기",
  bomb: "Bomb · 폭탄",
};

type FeedbackAction = TurnRecord["move"] | "choose_match" | "claim_bonus" | "go" | "stop";

export interface TurnFeedback {
  readonly id: string;
  readonly actor: string;
  readonly action: FeedbackAction;
  readonly played: readonly CardId[];
  readonly drawn: CardId | null;
  readonly claimed: readonly CardId[];
  readonly stockBonuses: readonly CardId[];
  readonly revealed: readonly CardId[];
  readonly specials: readonly SpecialCapture[];
  readonly transfers: readonly PiTransfer[];
  readonly captures: readonly { readonly player: string; readonly cards: readonly CardId[] }[];
  readonly tableArrivals: readonly CardId[];
  readonly nextPlayer: string | null;
  readonly goCount: number | null;
}

export interface PresentationState {
  readonly client: ClientState;
  readonly feedback: TurnFeedback | null;
  readonly dealId: string | null;
}
export const initialPresentation: PresentationState = {
  client: initialClientState,
  feedback: null,
  dealId: null,
};

// A single adjacent authoritative update is the only eligible source of motion.
// No private hands, guessed card order, or historical playback are needed.
export function updatePresentation(
  previous: PresentationState,
  client: ClientState,
): PresentationState {
  const empty = { client, feedback: null, dealId: null };
  const oldRoom = previous.client.room;
  const room = client.room;
  const before = oldRoom?.view;
  const after = room?.view;
  if (
    previous.client.connection !== "connected" ||
    client.connection !== "connected" ||
    !oldRoom ||
    !room ||
    !after ||
    oldRoom.roomId !== room.roomId ||
    oldRoom.self !== room.self ||
    oldRoom.disconnected.length ||
    room.disconnected.length
  )
    return empty;
  // Deal only after observing a real start or ready-next handoff. A first
  // snapshot, resumed seat, or skipped round is not an opening animation.
  if (
    room.phase === "playing" &&
    ((!before && oldRoom.phase === "awaiting_start_ack" && after.roundNumber === 1) ||
      (before &&
        oldRoom.phase === "round_over" &&
        after.roundNumber === before.roundNumber + 1 &&
        after.revision === before.revision + 1))
  ) {
    return { ...empty, dealId: JSON.stringify([room.roomId, after.roundNumber, after.revision]) };
  }
  if (!before || before.roundNumber !== after.roundNumber) return empty;
  if (after.revision === before.revision)
    return { client, feedback: previous.feedback, dealId: previous.dealId };
  if (after.revision !== before.revision + 1 || oldRoom.phase !== "playing") return empty;

  const oldRound = before.round;
  const round = after.round;
  const record = round.lastTurn;
  const newRecord = record !== null && record.drawn !== oldRound.lastTurn?.drawn;
  const resolvedMatch = !!oldRound.pending && !round.pending && !!record && !newRecord;
  const claimed = round.preplayBonuses.filter((id) => !oldRound.preplayBonuses.includes(id));
  const declaration = round.scores.find((entry) => {
    const old = oldRound.scores.find((score) => score.id === entry.id)?.declaration.goCount;
    return old !== undefined && entry.declaration.goCount > old;
  });
  const stopped = !oldRound.result && round.result?.reason === "stop";

  let actor: string;
  let action: FeedbackAction;
  if (newRecord) {
    actor = record.playerId;
    action = record.move;
  } else if (resolvedMatch) {
    actor = record.playerId;
    action = "choose_match";
  } else if (claimed.length) {
    actor = oldRound.currentPlayer;
    action = "claim_bonus";
  } else if (declaration) {
    actor = declaration.id;
    action = "go";
  } else if (stopped) {
    actor = oldRound.currentPlayer;
    action = "stop";
  } else return empty;

  const captures = round.players.flatMap((player) => {
    const oldCards = new Set(oldRound.players.find((old) => old.id === player.id)?.captured ?? []);
    const cards = player.captured.filter((id) => !oldCards.has(id));
    return cards.length ? [{ player: player.id, cards }] : [];
  });
  const tableArrivals = round.table.filter((id) => !oldRound.table.includes(id));
  return {
    client,
    dealId: null,
    feedback: {
      id: JSON.stringify([room.roomId, after.roundNumber, after.revision]),
      actor,
      action,
      played: newRecord ? record.playedCards : [],
      drawn: newRecord ? record.drawn : null,
      stockBonuses: newRecord ? (record.stockBonuses ?? []) : [],
      revealed: newRecord ? record.revealed : [],
      specials: newRecord ? record.specials : [],
      claimed,
      transfers: (newRecord && !round.pending) || resolvedMatch ? round.lastTransfers : [],
      captures,
      tableArrivals,
      nextPlayer:
        room.phase === "playing" && round.currentPlayer !== oldRound.currentPlayer
          ? round.currentPlayer
          : null,
      goCount: declaration?.declaration.goCount ?? null,
    },
  };
}
