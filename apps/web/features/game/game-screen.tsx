"use client";

import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import type { GameSession } from "../../hooks/use-game-session.ts";
import { TurnFeedback } from "../../components/turn-feedback.tsx";
import { CaptureScores } from "../../components/capture-scores.tsx";
import { RoundSettlement } from "../../components/round-settlement.tsx";
import { playerName, signedPoints } from "../../lib/score-display.ts";
import styles from "./game.module.css";
import { CardInteraction } from "../../components/card-interaction.tsx";

export function GameScreen({
  room,
  busy,
  send,
  feedback,
}: Pick<GameSession, "busy" | "send" | "feedback"> & { room: RoomSnapshot }) {
  const view = room.view;
  if (!view) return null;
  return (
    <>
      <section className={["panel", styles["game-table"]].join(" ")}>
        <div className="room-heading">
          <h2>
            Round {view.roundNumber}/{room.settings.roundLimit}
          </h2>
        </div>
        <p role="status" aria-atomic="true">
          {room.phase === "playing"
            ? view.round.currentPlayer === room.self
              ? "Your turn"
              : `${playerName(room, view.round.currentPlayer)}'s turn`
            : room.phase === "round_over"
              ? "Round complete"
              : room.phase === "finished"
                ? `Winner(s): ${view.winners.map((id) => playerName(room, id)).join(", ")}`
                : "Match ended"}
        </p>
        <div className={styles.standings}>
          {view.standings.map((p) => (
            <div
              key={p.id}
              className={
                room.phase === "playing" && p.id === view.round.currentPlayer
                  ? styles["active-seat"]
                  : undefined
              }
              aria-current={
                room.phase === "playing" && p.id === view.round.currentPlayer ? "true" : undefined
              }
            >
              <strong>
                {playerName(room, p.id)}
                {room.phase === "playing" && p.id === view.round.currentPlayer ? " · Turn" : ""}
              </strong>
              <span>
                {signedPoints(p.points)} match pts · {p.roundWins} wins
              </span>
            </div>
          ))}
        </div>
        <CardInteraction
          room={room}
          busy={busy}
          tableArrivals={new Set(feedback?.tableArrivals ?? [])}
          onAction={(action) =>
            send({
              type: "play_action",
              roomId: room.roomId,
              revision: view.revision,
              action,
            }) ?? false
          }
        />
        <TurnFeedback room={room} feedback={feedback} />
        <CaptureScores room={room} feedback={feedback} />
      </section>
      <RoundSettlement room={room} />
      {room.phase === "round_over" && (
        <section className="panel">
          <h2>Next round</h2>
          <p>
            {room.readyNext.length}/{room.players.length} players ready
          </p>
          <button
            disabled={busy || room.readyNext.includes(room.self) || !!room.disconnected.length}
            onClick={() =>
              send({ type: "ready_next", roomId: room.roomId, revision: view.revision })
            }
          >
            Ready for next round
          </button>
        </section>
      )}
      {["playing", "round_over"].includes(room.phase) && (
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
