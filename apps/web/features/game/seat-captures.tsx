import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import { CardArtwork } from "../../components/artwork.tsx";
import { cardName } from "../../components/cards.tsx";
import { captureDisplay } from "../../lib/score-display.ts";
import styles from "./game.module.css";

const pileNames = { gwang: "Bright", yeol: "Animal", tti: "Ribbon", pi: "Pi" };

export function SeatCaptures({
  room,
  id,
  arrivals,
}: {
  room: RoomSnapshot;
  id: string;
  arrivals?: ReadonlySet<string>;
}) {
  const player = room.view?.round.players.find((entry) => entry.id === id);
  const score = room.view?.round.scores.find((entry) => entry.id === id)?.score;
  if (!player || !score) return null;

  return (
    <div
      className={styles["capture-tray"]}
      aria-label="Public captured cards"
      data-testid="seat-captures"
    >
      {captureDisplay(player.captured, score).categories.map((category) => (
        <section
          key={category.key}
          className={styles["capture-pile"]}
          aria-label={category.description + " · " + category.label}
          data-category={category.key}
          title={category.label + " · " + category.description}
        >
          <div className={styles["pile-label"]}>
            <span className={styles["pile-english"]}>{pileNames[category.key]}</span>
            <span>{category.count}</span>
          </div>
          <div className={styles["pile-cards"]}>
            {!category.cards.length && (
              <span className={styles.imprint} lang="ko" aria-hidden="true">
                {category.label.split(" · ")[1]}
              </span>
            )}
            {category.cards.map((card) => (
              <span
                key={card}
                title={cardName(card)}
                className={[styles["captured-card"], arrivals?.has(card) && "card-arrival-animate"]
                  .filter(Boolean)
                  .join(" ")}
                data-testid="seat-capture-card"
                data-card-id={card}
              >
                <CardArtwork id={card} label={cardName(card)} />
              </span>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
