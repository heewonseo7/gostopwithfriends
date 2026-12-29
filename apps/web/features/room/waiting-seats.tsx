import { useRoomSeats } from "../../hooks/use-room-seats.ts";
import Image from "next/image";
import { landscape, Scenery } from "../../components/seasonal-mat.tsx";
import { useContext } from "react";
import { DEAL_RULES } from "../../../../packages/engine/src/rules.ts";
import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import { SeatPortrait, characters } from "../../components/artwork.tsx";

import styles from "./waiting-seats.module.css";

export function WaitingSeats({ room }: { room: RoomSnapshot }) {
  const scene = useContext(Scenery);
  const { nameFor, portraitFor, motion } = useRoomSeats(room);
  const seats = DEAL_RULES[room.settings.mode].playerCount;
  const together = room.players.length > 1 && !room.disconnected.length;
  // Other visitors are local illustrations. Peers do not send portrait data.
  const friends = room.players.filter((id) => id !== room.self);
  return (
    <div className={styles.setting}>
      {scene && (
        <Image
          src={landscape(scene.season)}
          fill
          sizes="(max-width: 520px) 96vw, 480px"
          alt=""
          className={styles.sky}
        />
      )}
      <ul
        className={styles.table}
        aria-label="Seats at the table"
        data-motion={motion !== false || undefined}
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
          const portrait = portraitFor(id);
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
                {portrait ? (
                  <SeatPortrait
                    motif={portrait}
                    cheer={together}
                    expression={away ? "sleeping" : together ? "celebrating" : "idle"}
                  />
                ) : (
                  <img src={visitor + (together ? "#cheer" : "")} width="72" height="72" alt="" />
                )}
              </div>
              <strong>{self ? "You" : nameFor(id)}</strong>
              <small>{away ? "Disconnected" : id === room.host ? "Host" : "Connected"}</small>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
