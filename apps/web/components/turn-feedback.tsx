import { useRoomSeats } from "../hooks/use-room-seats.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import { specialLabels } from "../lib/turn-feedback.ts";
import type { TurnFeedback as Feedback } from "../lib/turn-feedback.ts";
import { Cards } from "./cards.tsx";

const actionLabels: Record<Feedback["action"], string> = {
  play_card: "played",
  shake: "shook",
  bomb: "bombed",
  draw_only: "drew only",
  choose_match: "matched the drawn card",
  claim_bonus: "claimed a bonus card",
  go: "declared Go",
  stop: "declared Stop",
};

export function TurnFeedback({
  room,
  feedback,
}: {
  room: RoomSnapshot;
  feedback: Feedback | null;
}) {
  const { nameFor } = useRoomSeats(room);
  if (!feedback) return null;
  return (
    <section
      className="turn-feedback"
      aria-label="Latest confirmed move"
      data-testid="turn-feedback"
    >
      <div key={feedback.id} className="feedback-event" data-feedback-id={feedback.id}>
        <div className="feedback-heading" role="status" aria-live="polite">
          <strong>
            {nameFor(feedback.actor)} {actionLabels[feedback.action]}
            {feedback.goCount !== null ? ` (${feedback.goCount})` : ""}.
          </strong>
          {feedback.nextPlayer && <span>Next: {nameFor(feedback.nextPlayer)}</span>}
        </div>
        {(feedback.played.length > 0 ||
          feedback.drawn ||
          feedback.claimed.length > 0 ||
          feedback.stockBonuses.length > 0) && (
          <div className="feedback-cards">
            {feedback.played.length > 0 && (
              <div className="feedback-group feedback-play">
                <h4>Played</h4>
                <Cards ids={feedback.played} />
              </div>
            )}
            {feedback.drawn && (
              <div className="feedback-group feedback-draw">
                <h4>Stock draw</h4>
                <Cards ids={[feedback.drawn]} />
              </div>
            )}
            {feedback.claimed.length > 0 && (
              <div className="feedback-group feedback-bonus">
                <h4>Claimed bonus</h4>
                <Cards ids={feedback.claimed} />
              </div>
            )}
            {feedback.stockBonuses.length > 0 && (
              <div className="feedback-group feedback-bonus">
                <h4>Stock bonus</h4>
                <Cards ids={feedback.stockBonuses} />
              </div>
            )}
          </div>
        )}
        {feedback.revealed.length > 0 && (
          <div className="feedback-group">
            <h4>Revealed with shake</h4>
            <Cards ids={feedback.revealed} />
          </div>
        )}
        {(feedback.specials.length > 0 ||
          feedback.captures.length > 0 ||
          feedback.transfers.length > 0) && (
          <div className="feedback-outcomes">
            {feedback.specials.length > 0 && (
              <ul className="special-events" aria-label="Special moves">
                {feedback.specials.map((special, index) => (
                  <li
                    key={`${special.kind}-${index}`}
                    className={`event-tag event-${special.kind}`}
                  >
                    {specialLabels[special.kind]}
                  </li>
                ))}
              </ul>
            )}
            {feedback.captures.map((capture) => (
              <p key={capture.player} data-testid="capture-feedback">
                {nameFor(capture.player)} gained {capture.cards.length} captured card
                {capture.cards.length === 1 ? "" : "s"}.
              </p>
            ))}
            {feedback.transfers.map((transfer, index) => (
              <p className="transfer-feedback" key={index}>
                {nameFor(transfer.to)} received {transfer.units} pi from {nameFor(transfer.from)} ·{" "}
                {specialLabels[transfer.reason]}
              </p>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
