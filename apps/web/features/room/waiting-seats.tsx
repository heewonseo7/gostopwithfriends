import { useContext } from "react";
import { DEAL_RULES } from "../../../../packages/engine/src/rules.ts";
import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import { SeatPortrait, characters } from "../../components/artwork.tsx";
import { LocalSeat } from "../../components/table-style.tsx";
import { TigerCub } from "../../components/tiger-cub.tsx";
import { playerName } from "../../lib/score-display.ts";
import styles from "./waiting-seats.module.css";

export function WaitingSeats({ room }: { room: RoomSnapshot }) {
  const local = useContext(LocalSeat);
  const seats = DEAL_RULES[room.settings.mode].playerCount;
  const together = room.players.length > 1 && !room.disconnected.length;
  // Other visitors are local illustrations. Peers do not send portrait data.
  const friends = room.players.filter((id) => id !== room.self);
  return (
    <ul
      className={styles.table}
      aria-label="Seats at the table"
      data-motion={local?.motion !== false || undefined}
    >
      {Array.from({ length: seats }, (_, index) => {
        const id = room.players[index];
        if (!id)
          return (
            <li key={index} className={styles.empty}>
              <span className={styles.placeholder} aria-hidden="true" />
              <strong>Open seat</strong>
            </li>
          );
        const self = room.self === id;
        const away = room.disconnected.includes(id);
        const portrait = self ? local?.portrait : null;
        const visitor = self
          ? characters.chick
          : friends.indexOf(id) > 0
            ? characters.fawn
            : characters.warbler;
        return (
          <li key={id} data-away={away || undefined}>
            <div
              className={styles.visitor}
              key={together ? "together" : "waiting"}
              aria-hidden="true"
            >
              {portrait === "spring" ? (
                <TigerCub
                  place="guest"
                  face={away ? "sleeping" : together ? "celebrating" : "idle"}
                  motion={local?.motion !== false}
                />
              ) : portrait ? (
                <SeatPortrait motif={portrait} cheer={together} />
              ) : (
                <img src={visitor + (together ? "#cheer" : "")} width="72" height="72" alt="" />
              )}
            </div>
            <strong>{self ? "You" : playerName(room, id)}</strong>
            <small>{away ? "Disconnected" : id === room.host ? "Host" : "Connected"}</small>
          </li>
        );
      })}
    </ul>
  );
}
