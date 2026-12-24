import type { CardId } from "./cards.ts";
import type { GameMode } from "./rules.ts";

export type PlayerId = string;

export interface PlayerState {
  readonly id: PlayerId;
  readonly hand: readonly CardId[];
  readonly captured: readonly CardId[];
}

export interface OpeningState {
  readonly bonusCards?: boolean;
  readonly mode: GameMode;
  readonly phase: "opening";
  readonly revision: 0;
  readonly dealer: PlayerId;
  readonly currentPlayer: PlayerId;
  readonly players: readonly PlayerState[];
  readonly table: readonly CardId[];
  readonly deck: readonly CardId[];
}

export interface PlayerView {
  readonly mode: GameMode;
  readonly phase: "opening";
  readonly revision: number;
  readonly dealer: PlayerId;
  readonly currentPlayer: PlayerId;
  readonly hand: readonly CardId[];
  readonly deckCount: number;
  readonly table: readonly CardId[];
  readonly players: readonly {
    readonly id: PlayerId;
    readonly handCount: number;
    readonly captured: readonly CardId[];
  }[];
}

export function getPlayerView(state: OpeningState, playerId: PlayerId): PlayerView {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error("Unknown player");
  return {
    mode: state.mode,
    phase: state.phase,
    revision: state.revision,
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
  };
}
