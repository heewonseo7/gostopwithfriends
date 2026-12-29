import { useRoomSeats } from "../hooks/use-room-seats.ts";
import type { TurnFeedback } from "../lib/turn-feedback.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import { captureDisplay } from "../lib/score-display.ts";
import { Cards } from "./cards.tsx";

export function CaptureScores({
  room,
  feedback,
}: {
  room: RoomSnapshot;
  feedback?: TurnFeedback | null;
}) {
  const { nameFor } = useRoomSeats(room);
  const round = room.view?.round;
  if (!round) return null;
  return (
    <section className="capture-scores" aria-label="Capture scores">
      <div className="room-heading">
        <h3>Captured cards &amp; round scores</h3>
        {round.previousDraw && <span className="carryover">Previous round drawn · carryover</span>}
      </div>
      {round.players.map((player) => {
        const scored = round.scores.find((entry) => entry.id === player.id);
        if (!scored) return null;
        const { score, declaration, shakeCount, bombCount } = scored;
        const { categories, combinations } = captureDisplay(player.captured, score);
        return (
          <article
            key={player.id}
            className="capture-player"
            data-testid="capture-player"
            data-player-id={player.id}
          >
            <div className="capture-header">
              <div>
                <h4>{nameFor(player.id)}</h4>
                <span className="muted">
                  {player.handCount} in hand · {player.captured.length} captured
                </span>
              </div>
              <div className="round-score">
                <strong data-testid="round-score">{score.total}</strong>
                <span> captured pts</span>
              </div>
            </div>
            <dl className="score-facts">
              <div>
                <dt>Go</dt>
                <dd>{declaration.goCount}</dd>
              </div>
              <div>
                <dt>Shake</dt>
                <dd>{shakeCount}</dd>
              </div>
              <div>
                <dt>Bomb</dt>
                <dd>{bombCount}</dd>
              </div>
              {declaration.lastGoScore !== null && (
                <div>
                  <dt>Last Go score</dt>
                  <dd>{declaration.lastGoScore}</dd>
                </div>
              )}
            </dl>
            <div className="capture-groups">
              {categories.map((category) => (
                <section
                  className="capture-category"
                  key={category.key}
                  data-category={category.key}
                >
                  <div className="capture-category-heading">
                    <div>
                      <h4>{category.label}</h4>
                      <p className="muted">
                        {category.description} · {category.count}
                        {category.key === "pi" ? " units" : " cards"}
                      </p>
                    </div>
                    <strong>{category.points} pts</strong>
                  </div>
                  <Cards
                    ids={category.cards}
                    cupAsPi={score.cupAs === "pi"}
                    arrivals={
                      new Set(feedback?.captures.find((c) => c.player === player.id)?.cards ?? [])
                    }
                    arrivalAnimation
                  />
                </section>
              ))}
            </div>
            {score.cupAs && (
              <p className="muted">
                Chrysanthemum cup counts as {score.cupAs === "pi" ? "2 pi units" : "one yeol card"}.
              </p>
            )}
            {combinations.length > 0 && (
              <div className="score-combinations">
                <h4>Scoring combinations</h4>
                <ul>
                  {combinations.map((combo) => (
                    <li key={combo.key}>
                      {combo.label} <strong>+{combo.points}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
