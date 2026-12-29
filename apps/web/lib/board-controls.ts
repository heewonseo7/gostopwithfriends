import type { RoundAction } from "../../../packages/engine/src/round.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";

type BoardSnapshot = Pick<RoomSnapshot, "phase" | "disconnected"> & {
  readonly view: {
    readonly legalActions: readonly RoundAction[];
    readonly round: { readonly hand: readonly string[]; readonly table: readonly string[] };
  } | null;
};

type TableAction = Extract<RoundAction, { type: "choose_match" | "play_card" }>;

// Selecting a card moves focus to its confirmation or first legal capture.
// Holding the key through that focus change must never confirm the play.
export function isHeldActivation({ key, repeat }: Pick<KeyboardEvent, "key" | "repeat">) {
  return repeat && (key === "Enter" || key === " ");
}

export function cardFocusIndex(key: string, index: number, count: number): number | null {
  if (index < 0 || index >= count) return null;
  switch (key) {
    case "ArrowLeft":
      return (index + count - 1) % count;
    case "ArrowRight":
      return (index + 1) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

export function boardLocked(room: BoardSnapshot, busy: boolean): boolean {
  return busy || room.phase !== "playing" || room.disconnected.length > 0 || !room.view;
}

// Only project actions supplied by the authoritative snapshot; never infer legality from months.
export function boardControls(room: BoardSnapshot, busy: boolean, selected: string | null) {
  const actions = boardLocked(room, busy) ? [] : (room.view?.legalActions ?? []);
  const hand = room.view?.round.hand ?? [];
  const table = room.view?.round.table ?? [];
  const selectable = new Set<string>();
  const tableActions = new Map<string, TableAction>();
  const selectedActions: RoundAction[] = [];
  const globalActions: RoundAction[] = [];

  for (const action of actions) {
    switch (action.type) {
      case "play_card":
      case "claim_bonus":
      case "shake":
        if (!hand.includes(action.card)) break;
        if (
          action.type === "play_card" &&
          action.target !== undefined &&
          !table.includes(action.target)
        )
          break;
        selectable.add(action.card);
        if (action.card !== selected) break;
        if (action.type === "play_card" && action.target !== undefined) {
          tableActions.set(action.target, action);
        } else {
          selectedActions.push(action);
        }
        break;
      case "choose_match":
        if (table.includes(action.target)) tableActions.set(action.target, action);
        break;
      case "bomb":
      case "draw_only":
      case "go":
      case "stop":
        globalActions.push(action);
        break;
    }
  }
  return { selectable, tableActions, selectedActions, globalActions };
}

// Any authoritative update or lock transition invalidates unsent local selection.
export function boardInteractionKey(room: RoomSnapshot, busy: boolean): string {
  return JSON.stringify([
    room.roomId,
    room.self,
    room.roomRevision,
    room.view?.revision,
    boardLocked(room, busy),
  ]);
}
