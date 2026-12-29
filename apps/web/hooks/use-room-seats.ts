import { useContext } from "react";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import { LocalSeat } from "../components/table-style.tsx";
import { companions, isCompanion } from "../lib/companions.ts";
import { playerName } from "../lib/score-display.ts";

// A bot has the same local name in the hand, feedback, and settlement.
// Keep the original public seating order even if a player leaves after a match.
export function useRoomSeats(room: RoomSnapshot) {
  const local = useContext(LocalSeat);
  function portraitFor(id: string) {
    if (id === room.self) return local?.portrait;
    if (!local?.visitors) return null;
    const players = room.view?.config.players ?? room.commitment?.options.players ?? room.players;
    const others = players.filter((player) => player !== room.self);
    return local.visitors[others.indexOf(id)];
  }
  function nameFor(id: string) {
    const portrait = portraitFor(id);
    if (room.botPlayers?.includes(id) && isCompanion(portrait))
      return companions[portrait].split(" · ")[0] + " · Bot";
    return playerName(room, id);
  }
  return { portraitFor, nameFor, motion: local?.motion };
}
