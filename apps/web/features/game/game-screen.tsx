"use client";

import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import type { GameSession } from "../../hooks/use-game-session.ts";
import { TurnFeedback } from "../../components/turn-feedback.tsx";
import { CaptureScores } from "../../components/capture-scores.tsx";
import { RoundSettlement } from "../../components/round-settlement.tsx";
import { playerName } from "../../lib/score-display.ts";
import { PlayerSeat } from "./player-seat.tsx";
import styles from "./game.module.css";
import { specialLabels } from "../../lib/turn-feedback.ts";
import { useTableMotion } from "./use-table-motion.ts";
import { CardInteraction } from "../../components/card-interaction.tsx";

export function GameScreen({
  room,
  busy,
  send,
  feedback,
  dealId = null,
}: Pick<GameSession, "busy" | "send" | "feedback"> & {
  room: RoomSnapshot;
  dealId?: string | null;
}) {
  const tableRef = useTableMotion(room, feedback, dealId);
  const view = room.view;
  if (!view) return null;
  const seats = view.config.players;
  const selfIndex = seats.indexOf(room.self);
  const opponents = seats.slice(selfIndex + 1).concat(seats.slice(0, selfIndex));
  const notices = feedback
    ? [
        ...feedback.specials.map((special) => specialLabels[special.kind]),
        ...(feedback.action === "go"
          ? ["Go · 고"]
          : feedback.action === "stop"
            ? ["Stop · 스톱"]
            : []),
      ]
    : [];
  return (
    <>
      <section className={styles["game-table"]} aria-label="Game table" ref={tableRef}>
        <div className={styles.stitch} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <div className={styles.opponents} data-testid="opponent-seats">
          {opponents.map((id) => (
            <PlayerSeat
              key={id}
              room={room}
              id={id}
              arrivals={
                new Set(feedback?.captures.find((capture) => capture.player === id)?.cards ?? [])
              }
            />
          ))}
        </div>
        {room.phase !== "playing" && (
          <p className={styles["round-status"]} role="status">
            {room.phase === "round_over"
              ? "Round complete"
              : room.phase === "finished"
                ? `Winner(s): ${view.winners.map((id) => playerName(room, id)).join(", ")}`
                : "Match ended"}
          </p>
        )}
        <CardInteraction
          room={room}
          busy={busy}
          handHeader={
            <PlayerSeat
              room={room}
              id={room.self}
              arrivals={
                new Set(
                  feedback?.captures.find((capture) => capture.player === room.self)?.cards ?? [],
                )
              }
            />
          }
          tableArrivals={new Set(feedback?.tableArrivals ?? [])}
          tableNotice={
            notices.length > 0 && (
              <span
                key={feedback?.id}
                className={styles["table-event"]}
                data-testid="table-event"
                aria-hidden="true"
              >
                {notices.join(" · ")}
              </span>
            )
          }
          onAction={(action) =>
            send({
              type: "play_action",
              roomId: room.roomId,
              revision: view.revision,
              action,
            }) ?? false
          }
        />
      </section>
      {feedback && (
        <details className={styles["score-details"]}>
          <summary>
            <span aria-live="polite" aria-atomic="true">
              Last play ·{" "}
              {feedback.actor === room.self
                ? "You"
                : playerName(room, feedback.actor).split(" · ")[0]}
              {notices.length > 0 && " · " + notices.join(" · ")}
            </span>
          </summary>
          <TurnFeedback room={room} feedback={feedback} />
        </details>
      )}
      <details className={styles["score-details"]}>
        <summary>Captured cards &amp; scoring details</summary>
        <CaptureScores room={room} feedback={feedback} />
      </details>
      {room.phase === "playing" && <RoundSettlement room={room} />}
      {room.phase === "playing" && (
        <button
          className="secondary"
          disabled={busy}
          onClick={() => {
            if (window.confirm("Forfeit this match?"))
              send({ type: "forfeit_match", roomId: room.roomId, revision: view.revision });
          }}
        >
          Forfeit match
        </button>
      )}
    </>
  );
}
