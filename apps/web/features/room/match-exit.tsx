"use client";

import { useId, useRef } from "react";
import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import type { GameSession } from "../../hooks/use-game-session.ts";
import { useRoomSeats } from "../../hooks/use-room-seats.ts";
import { isCompanion } from "../../lib/companions.ts";
import { CompanionArt } from "../../components/companion.tsx";
import styles from "./match-exit.module.css";

export function MatchExit({
  room,
  busy,
  send,
  betweenRounds = false,
}: Pick<GameSession, "busy" | "send"> & { room: RoomSnapshot; betweenRounds?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const description = useId();
  const { portraitFor } = useRoomSeats(room);
  const portrait = portraitFor(room.self);
  const solo =
    !!room.botPlayers?.length &&
    room.players.every((id) => id === room.self || room.botPlayers?.includes(id));
  const view = room.view;
  if (!view) return null;
  return (
    <>
      <button
        type="button"
        className={betweenRounds ? styles.between : styles.exit}
        disabled={busy}
        aria-haspopup={solo ? undefined : "dialog"}
        aria-label={solo ? "Leave practice" : "Forfeit match"}
        onClick={() => {
          if (solo) send({ type: "leave_room", roomId: room.roomId });
          else dialog.current?.showModal();
        }}
      >
        {solo ? "Leave" : "Forfeit"}
        <span>{solo ? " practice" : " match"}</span>
      </button>
      {!solo && (
        <dialog
          className={styles.confirm}
          ref={dialog}
          aria-labelledby={title}
          aria-describedby={description}
        >
          {isCompanion(portrait) && (
            <div className={styles.friend}>
              <CompanionArt id={portrait} expression="surprised" size="player" />
            </div>
          )}
          <h2 id={title}>Forfeit this match?</h2>
          <p id={description}>
            You’ll take a loss and the match will end for everyone.{" "}
            {betweenRounds ? "Completed rounds will still count." : "The turn timer keeps running."}
          </p>
          <button type="button" onClick={() => dialog.current?.close()}>
            Keep playing
          </button>
          <button
            type="button"
            disabled={busy}
            className={styles.forfeit}
            onClick={() => {
              if (send({ type: "forfeit_match", roomId: room.roomId, revision: view.revision }))
                dialog.current?.close();
            }}
          >
            Confirm forfeit
          </button>
        </dialog>
      )}
    </>
  );
}
