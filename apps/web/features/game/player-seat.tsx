import { useRoomSeats } from "../../hooks/use-room-seats.ts";
import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import { DEAL_RULES } from "../../../../packages/engine/src/rules.ts";
import type { CSSProperties } from "react";
import { fanPosition } from "../../lib/table-layout.ts";
import { HwatuArtwork, SeatPortrait } from "../../components/artwork.tsx";
import { signedPoints } from "../../lib/score-display.ts";
import styles from "./game.module.css";
import { seatExpression } from "../../lib/companions.ts";
import { seatReaction } from "../../lib/table-moments.ts";
import type { TurnFeedback } from "../../lib/turn-feedback.ts";
import { SeatCaptures } from "./seat-captures.tsx";

export function PlayerSeat({
  room,
  id,
  arrivals,
  feedback = null,
}: {
  room: RoomSnapshot;
  id: string;
  feedback?: TurnFeedback | null;
  arrivals?: ReadonlySet<string>;
}) {
  const { nameFor, portraitFor } = useRoomSeats(room);
  const view = room.view;
  const player = view?.round.players.find((entry) => entry.id === id);
  const score = view?.round.scores.find((entry) => entry.id === id);
  const standing = view?.standings.find((entry) => entry.id === id);
  if (!view || !player || !score || !standing) return null;

  const self = id === room.self;
  const portrait = portraitFor(id);
  const active = room.phase === "playing" && view.round.currentPlayer === id;
  const threshold = Math.max(
    DEAL_RULES[room.settings.mode].stopThreshold,
    (score.declaration.lastGoScore ?? 0) + 1,
  );
  const bot = room.botPlayers?.indexOf(id) ?? -1;
  const motif =
    bot >= 0
      ? bot === 0
        ? "chick"
        : "fawn"
      : self
        ? "warbler"
        : ((["blossom", "bird", "maple"] as const)[view.config.players.indexOf(id)] ?? "blossom");
  const reaction = seatReaction(feedback, id, bot >= 0);
  const disconnected = room.disconnected.includes(id);
  const winners = room.phase === "finished" ? view.winners : view.round.result?.winners;
  const result =
    winners?.length && winners.length < view.config.players.length
      ? winners.includes(id)
        ? "win"
        : "loss"
      : undefined;
  return (
    <article
      className={[styles.seat, active && styles["active-seat"], self && styles["own-seat"]]
        .filter(Boolean)
        .join(" ")}
      aria-current={active ? "true" : undefined}
      aria-label={nameFor(id)}
      data-testid="player-seat"
      data-player-id={id}
      data-self={self ? "true" : undefined}
    >
      <div className={styles.identity}>
        <div className={styles["seat-main"]}>
          <span
            key={reaction ? feedback?.id : undefined}
            className={styles.portrait}
            data-reaction={reaction?.kind}
            aria-hidden="true"
          >
            <SeatPortrait
              motif={portrait ?? motif}
              cheer={reaction?.kind === "cheer"}
              expression={seatExpression(
                reaction,
                active,
                disconnected,
                result,
                score.declaration.goCount > 0,
              )}
            />
            {reaction?.label && <span className={styles.reaction}>{reaction.label}</span>}
          </span>
          <div className={styles.plaque}>
            <div className={styles["seat-name"]}>
              <strong>
                {self ? "You" : nameFor(id).split(" · ")[0]}
                {bot >= 0 && <small>Bot</small>}
              </strong>
              <span>
                {disconnected
                  ? "Disconnected"
                  : active
                    ? self
                      ? "Your turn"
                      : "Playing"
                    : `${player.handCount} ${player.handCount === 1 ? "card" : "cards"}`}
              </span>
            </div>
            <div className={styles["seat-score"]} title={`Go or Stop at ${threshold} points`}>
              <strong>{score.score.total}</strong>
              <span aria-label={`points, next call at ${threshold}`}>/ {threshold}</span>
            </div>
          </div>
        </div>
        {(room.settings.roundLimit > 1 || score.declaration.goCount > 0) && (
          <div className={styles["seat-stats"]}>
            {room.settings.roundLimit > 1 && <span>{signedPoints(standing.points)} match pts</span>}
            {score.declaration.goCount > 0 && <span>Go ×{score.declaration.goCount}</span>}
          </div>
        )}
        {!self && (
          <div
            className={styles["opponent-hand"]}
            aria-label={`${player.handCount} cards in hand`}
            role="img"
          >
            {Array.from({ length: player.handCount }, (_, index) => (
              <span
                key={index}
                className={styles["opponent-card"]}
                style={fanPosition(index, player.handCount) as CSSProperties}
              >
                <HwatuArtwork side="back" />
              </span>
            ))}
          </div>
        )}
      </div>
      <SeatCaptures room={room} id={id} {...(arrivals ? { arrivals } : {})} />
    </article>
  );
}
