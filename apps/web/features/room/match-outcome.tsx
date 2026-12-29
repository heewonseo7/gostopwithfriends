"use client";

import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import type { GameSession } from "../../hooks/use-game-session.ts";
import { CardArtwork } from "../../components/artwork.tsx";
import { getCard } from "../../../../packages/engine/src/cards.ts";
import { Button } from "../../components/ui/button.tsx";
import { playerName, resultLabels, signedPoints } from "../../lib/score-display.ts";
import styles from "./match-outcome.module.css";

const forfeitLabels = {
  turn_timeout: "Turn time expired",
  ready_timeout: "Next-round readiness expired",
  disconnect_timeout: "Reconnection time expired",
  resignation: "Player resigned",
};

const failureLabels = {
  engine_error: "The game could not continue safely.",
  disconnect_timeout: "Players could not reconnect in time.",
  handshake_timeout: "The shuffle verification did not finish in time.",
};

export function MatchOutcome({
  room,
  busy,
  send,
}: Pick<GameSession, "busy" | "send"> & { room: RoomSnapshot }) {
  const view = room.view;
  const nextRound = room.phase === "round_over";
  const finished = room.phase === "finished";
  const forfeited = room.phase === "forfeited";
  const failed = room.phase === "failed";
  if (!nextRound && !finished && !forfeited && !failed) return null;

  const result = nextRound || finished ? view?.round.result : null;
  const winners = nextRound ? result?.winners : forfeited ? room.forfeit?.winners : view?.winners;
  const won = winners?.includes(room.self);
  const shared = (winners?.length ?? 0) > 1;
  const title = failed
    ? "Match interrupted"
    : forfeited
      ? won
        ? "You won by forfeit"
        : "Match forfeited"
      : nextRound
        ? "Round complete"
        : shared
          ? won
            ? "You tied for first"
            : "Match complete"
          : won
            ? "You won!"
            : "Match complete";

  const description = failed
    ? room.failureReason
      ? failureLabels[room.failureReason]
      : "The game could not continue."
    : forfeited
      ? room.forfeit
        ? `${forfeitLabels[room.forfeit.reason]} · ${room.forfeit.forfeited.map((id) => playerName(room, id)).join(", ")}`
        : "The match ended by forfeit."
      : result
        ? resultLabels[result.reason]
        : null;

  // The fan belongs to this round. In a longer match its winner can differ
  // from the overall winner. Never substitute a hand or unrevealed cards.
  const captures =
    result?.winners.length === 1 && winners?.includes(result.winners[0]!)
      ? view?.round.players.find((player) => player.id === result.winners[0])?.captured
      : undefined;
  const fan = (captures ?? [])
    .map(getCard)
    .filter((card) => card.month !== 0)
    .sort((a, b) => Number(b.category === "gwang") - Number(a.category === "gwang"))
    .slice(0, 3);
  const standings = [...(view?.standings ?? [])].sort((a, b) => b.points - a.points);
  const ready = room.readyNext.includes(room.self);
  return (
    <section className={styles.outcome} aria-label="Match result" data-testid="match-outcome">
      {fan.length === 3 && (
        <div className={styles.fan} data-testid="result-fan" aria-hidden="true">
          {fan.map((card) => (
            <CardArtwork key={card.id} id={card.id} label={card.name} />
          ))}
        </div>
      )}
      <div className={styles.heading} role="status">
        <p className={styles.korean} lang="ko">
          {failed || forfeited ? "종료" : nextRound ? "한 판 종료" : "게임 종료"}
        </p>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
        {!failed && !!winners?.length && (
          <p className={styles.winner}>
            {shared ? "Joint winners" : nextRound ? "Round winner" : "Winner"}:{" "}
            {winners.map((id) => playerName(room, id)).join(", ")}
          </p>
        )}
        {nextRound && !winners?.length && <p>No round winner.</p>}
        {(forfeited || failed) && !view && <p>No final-round settlement was made.</p>}
      </div>
      {standings.length > 0 && (
        <table className={styles.standings}>
          <caption>{failed || forfeited ? "Completed-round points" : "Match standings"}</caption>
          <thead>
            <tr>
              <th scope="col">Player</th>
              {nextRound && <th scope="col">Round</th>}
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((entry) => (
              <tr key={entry.id} data-self={entry.id === room.self}>
                <th scope="row">
                  {playerName(room, entry.id)}
                  {!failed && winners?.includes(entry.id) && (
                    <span className={styles.winnerMark}> · Winner</span>
                  )}
                </th>
                {nextRound && (
                  <td>{signedPoints(result?.points.find((p) => p.id === entry.id)?.delta ?? 0)}</td>
                )}
                <td>{signedPoints(entry.points)} pts</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className={styles.actions}>
        {nextRound && view ? (
          <>
            <p role="status">
              {room.readyNext.length}/{view.config.players.length} players ready
              {room.disconnected.length > 0 ? " · Waiting for reconnection" : ""}
            </p>
            <Button
              fullWidth
              disabled={busy || ready || !!room.disconnected.length}
              onClick={() =>
                send({ type: "ready_next", roomId: room.roomId, revision: view.revision })
              }
            >
              {ready ? "Waiting for others…" : "Ready for next round"}
            </Button>
            <Button
              variant="quiet"
              fullWidth
              disabled={busy}
              onClick={() => {
                if (window.confirm("Forfeit this match?"))
                  send({ type: "forfeit_match", roomId: room.roomId, revision: view.revision });
              }}
            >
              Forfeit match
            </Button>
          </>
        ) : (
          <Button
            fullWidth
            disabled={busy}
            onClick={() => send({ type: "leave_room", roomId: room.roomId })}
          >
            Return to lobby
          </Button>
        )}
      </div>
    </section>
  );
}
