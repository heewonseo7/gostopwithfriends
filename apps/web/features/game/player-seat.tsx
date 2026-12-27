import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import { HwatuArtwork } from "../../components/artwork.tsx";
import { playerName, signedPoints } from "../../lib/score-display.ts";
import styles from "./game.module.css";

export function PlayerSeat({ room, id }: { room: RoomSnapshot; id: string }) {
  const view = room.view;
  const player = view?.round.players.find((entry) => entry.id === id);
  const score = view?.round.scores.find((entry) => entry.id === id);
  const standing = view?.standings.find((entry) => entry.id === id);
  if (!view || !player || !score || !standing) return null;

  const self = id === room.self;
  const active = room.phase === "playing" && view.round.currentPlayer === id;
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
          <strong>{playerName(room, id)}</strong>
          <span>
            {disconnected ? "Disconnected" : active ? "Turn" : `${player.handCount} cards`}
          </span>
        </div>
        <div className={styles["seat-score"]}>
          <strong>{score.score.total}</strong>
          <span>round pts</span>
        </div>
      </div>
      <div className={styles["seat-stats"]}>
        <span>
          {signedPoints(standing.points)} match pts · {standing.roundWins} wins
        </span>
        {score.declaration.goCount > 0 && <span>Go ×{score.declaration.goCount}</span>}
      </div>
      <dl className={styles["capture-counts"]}>
        {(
          [
            ["Bright", score.score.counts.gwang],
            ["Animal", score.score.counts.yeol],
            ["Ribbon", score.score.counts.tti],
            ["Pi", score.score.counts.pi],
          ] as const
        ).map(([label, count]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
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
    </article>
  );
}
