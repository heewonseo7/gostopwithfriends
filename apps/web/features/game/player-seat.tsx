import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import { DEAL_RULES } from "../../../../packages/engine/src/rules.ts";
import { HwatuArtwork } from "../../components/artwork.tsx";
import { playerName, signedPoints } from "../../lib/score-display.ts";
import styles from "./game.module.css";
import { SeatCaptures } from "./seat-captures.tsx";

export function PlayerSeat({
  room,
  id,
  arrivals,
}: {
  room: RoomSnapshot;
  id: string;
  arrivals?: ReadonlySet<string>;
}) {
  const view = room.view;
  const player = view?.round.players.find((entry) => entry.id === id);
  const score = view?.round.scores.find((entry) => entry.id === id);
  const standing = view?.standings.find((entry) => entry.id === id);
  if (!view || !player || !score || !standing) return null;

  const self = id === room.self;
  const active = room.phase === "playing" && view.round.currentPlayer === id;
  const threshold = Math.max(
    DEAL_RULES[room.settings.mode].stopThreshold,
    (score.declaration.lastGoScore ?? 0) + 1,
  );
  const disconnected = room.disconnected.includes(id);
  return (
    <article
      className={[styles.seat, active && styles["active-seat"], self && styles["own-seat"]]
        .filter(Boolean)
        .join(" ")}
      aria-current={active ? "true" : undefined}
      aria-label={playerName(room, id)}
      data-testid="player-seat"
      data-player-id={id}
      data-self={self ? "true" : undefined}
    >
      <div className={styles["seat-main"]}>
        <div className={styles["seat-name"]}>
          <strong>{self ? "You" : playerName(room, id)}</strong>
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
            <span key={index} className={styles["opponent-card"]}>
              <HwatuArtwork side="back" />
            </span>
          ))}
        </div>
      )}
      <SeatCaptures room={room} id={id} {...(arrivals ? { arrivals } : {})} />
    </article>
  );
}
