import { useRoomSeats } from "../hooks/use-room-seats.ts";
import type { RoundResult } from "../../../packages/engine/src/scoring.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";
import {
  multiplierLabels,
  resultLabels,
  sideAwardLabels,
  signedPoints,
} from "../lib/score-display.ts";

function Settlement({ room, result }: { room: RoomSnapshot; result: RoundResult }) {
  const { nameFor } = useRoomSeats(room);
  return (
    <div className="settlement-body">
      <p>
        <strong>{resultLabels[result.reason]}</strong>
        {result.winners.length
          ? ` · Winner(s): ${result.winners.map((id) => nameFor(id)).join(", ")}`
          : ""}
      </p>
      <dl className="settlement-deltas">
        {result.points.map((entry) => (
          <div key={entry.id} data-testid="round-delta">
            <dt>{nameFor(entry.id)}</dt>
            <dd className={entry.delta > 0 ? "positive" : entry.delta < 0 ? "negative" : ""}>
              {signedPoints(entry.delta)} pts
            </dd>
          </div>
        ))}
      </dl>
      {result.liabilities.length > 0 && (
        <div className="settlement-detail">
          <h4>Settlement by opponent</h4>
          {result.liabilities.map((liability) => (
            <article className="liability" key={liability.opponent}>
              <div className="room-heading">
                <strong>{nameFor(liability.opponent)}</strong>
                <strong>{liability.points} pts</strong>
              </div>
              {liability.payer !== liability.opponent && (
                <p className="muted">Paid by {nameFor(liability.payer)} (Go-bak liability)</p>
              )}
              <p>
                Base {liability.base} + Go bonus {liability.goBonus}
              </p>
              {liability.multipliers.length > 0 && (
                <ul className="multiplier-list">
                  {liability.multipliers.map((multiplier) => (
                    <li key={multiplier.reason}>
                      {multiplierLabels[multiplier.reason]} ×{multiplier.factor}
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      )}
      {!!result.sideAwards?.length && (
        <div className="settlement-detail">
          <h4>Side awards (included in net points)</h4>
          <ul className="side-awards">
            {result.sideAwards.map((award, index) => (
              <li key={`${award.turn}-${index}`}>
                {nameFor(award.recipient)} · {sideAwardLabels[award.reason]} · +
                {award.pointsPerOpponent} per opponent
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function RoundSettlement({ room }: { room: RoomSnapshot }) {
  const view = room.view;
  if (!view) return null;
  const complete = room.phase === "round_over" || room.phase === "finished";
  const current = complete ? view.round.result : null;
  const earlier = view.history.filter((item) => item.number !== (current ? view.roundNumber : -1));
  if (!current && !earlier.length) return null;
  return (
    <section className="panel settlement-panel" aria-label="Round settlements">
      {current && (
        <>
          <h2>Round {view.roundNumber} settlement</h2>
          <Settlement room={room} result={current} />
        </>
      )}
      {earlier.length > 0 && (
        <details className="round-history">
          <summary>Previous rounds ({earlier.length})</summary>
          {earlier.map((entry) => (
            <details key={entry.number} className="history-entry">
              <summary>
                Round {entry.number} · {resultLabels[entry.result.reason]}
              </summary>
              <Settlement room={room} result={entry.result} />
            </details>
          ))}
        </details>
      )}
    </section>
  );
}
