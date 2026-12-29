"use client";

import { useRoomSeats } from "../../hooks/use-room-seats.ts";
import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import type { GameSession } from "../../hooks/use-game-session.ts";
import { CompanionArt } from "../../components/companion.tsx";
import { isCompanion } from "../../lib/companions.ts";
import { CardArtwork } from "../../components/artwork.tsx";
import { getCard } from "../../../../packages/engine/src/cards.ts";
import { Button } from "../../components/ui/button.tsx";
import {
  scoringGroups,
  explainMultiplier,
  isMatchDraw,
  multiplierLabels,
  resultLabels,
  signedPoints,
} from "../../lib/score-display.ts";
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
  const { nameFor, portraitFor, motion } = useRoomSeats(room);
  const view = room.view;
  const nextRound = room.phase === "round_over";
  const finished = room.phase === "finished";
  const forfeited = room.phase === "forfeited";
  const failed = room.phase === "failed";
  if (!nextRound && !finished && !forfeited && !failed) return null;

  const result = nextRound || finished ? view?.round.result : null;
  const drawn = finished && view && isMatchDraw(view);
  const winners = nextRound
    ? result?.winners
    : forfeited
      ? room.forfeit?.winners
      : drawn
        ? []
        : view?.winners;
  const won = winners?.includes(room.self);
  const shared = (winners?.length ?? 0) > 1;
  const soleWinner = winners?.length === 1 ? winners[0] : null;
  const portrait = portraitFor(soleWinner ?? room.self);
  const matchTitle = drawn
    ? "It’s a draw"
    : !soleWinner
      ? "Match complete"
      : won
        ? "You won!"
        : nameFor(soleWinner).split(" · ")[0] + " won";
  const title = failed
    ? "Match interrupted"
    : forfeited
      ? won
        ? "You won by forfeit"
        : "Match forfeited"
      : nextRound
        ? result?.reason === "nagari"
          ? "Round drawn"
          : "Round complete"
        : shared
          ? won
            ? "You tied for first"
            : "Match complete"
          : matchTitle;

  const description = failed
    ? room.failureReason
      ? failureLabels[room.failureReason]
      : "The game could not continue."
    : forfeited
      ? room.forfeit
        ? `${forfeitLabels[room.forfeit.reason]} · ${room.forfeit.forfeited.map((id) => nameFor(id)).join(", ")}`
        : "The match ended by forfeit."
      : result?.reason === "nagari"
        ? "Nagari · The deck ran out before anyone called Stop."
        : result
          ? resultLabels[result.reason]
          : null;

  const roundWinner = result?.winners.length === 1 ? result.winners[0] : null;
  const winnerScore =
    roundWinner && result?.reason === "stop"
      ? view?.round.scores.find((item) => item.id === roundWinner)?.score
      : null;
  const captures = view?.round.players.find((player) => player.id === roundWinner)?.captured ?? [];
  const groups = winnerScore ? scoringGroups(captures, winnerScore) : [];
  // A final round can go to someone other than the match winner.
  const fan =
    roundWinner && winners?.includes(roundWinner)
      ? [...new Set(groups.flatMap((group) => group.cards))]
          .map(getCard)
          .filter((card) => card.month !== 0)
          .slice(0, 3)
      : [];
  const showRound = nextRound || (finished && !!result && (view?.roundNumber ?? 1) > 1);
  const reasons = [
    ...new Set(result?.liabilities.flatMap((share) => share.multipliers.map((m) => m.reason))),
  ];
  const redirected = result?.liabilities.some((share) => share.payer !== share.opponent);
  const standings = [...(view?.standings ?? [])].sort((a, b) => b.points - a.points);
  const ready = room.readyNext.includes(room.self);
  return (
    <section
      className={styles.outcome}
      aria-label="Match result"
      data-testid="match-outcome"
      data-still={motion === false || undefined}
      data-celebrate={!!won && !shared && !!result}
    >
      {won && !shared && result && (
        <div className={styles.petals} aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => (
            <i
              key={i}
              style={{ left: 6 + ((i * 71) % 90) + "%", animationDelay: (i % 5) * 0.1 + "s" }}
            />
          ))}
        </div>
      )}
      {fan.length === 3 && (
        <div className={styles.fan} data-testid="result-fan" aria-hidden="true">
          {fan.map((card) => (
            <CardArtwork key={card.id} id={card.id} label={card.name} />
          ))}
        </div>
      )}
      <div className={styles.heading} role="status">
        {isCompanion(portrait) && !failed && (
          <span className={styles.friend}>
            <CompanionArt
              id={portrait}
              size="player"
              expression={soleWinner || won ? "celebrating" : winners?.length ? "sad" : "surprised"}
            />
          </span>
        )}
        <p className={styles.korean} lang="ko">
          {won && !shared && result
            ? "승리"
            : drawn || (nextRound && result?.reason === "nagari")
              ? "무승부"
              : failed || forfeited
                ? "종료"
                : nextRound
                  ? "한 판 종료"
                  : "게임 종료"}
        </p>
        <h2>{title}</h2>
        {description && (!groups.length || result?.reason !== "stop") && <p>{description}</p>}
        {!failed &&
          !(finished && soleWinner) &&
          !!winners?.length &&
          (!groups.length || shared || !roundWinner || !winners.includes(roundWinner)) && (
            <p className={styles.winner}>
              {shared ? "Joint winners" : nextRound ? "Round winner" : "Winner"}:{" "}
              {winners.map((id) => nameFor(id)).join(", ")}
            </p>
          )}
        {nextRound && result?.reason === "nagari" && (
          <p>The same dealer starts again. The next win pays double.</p>
        )}
        {(forfeited || failed) && (
          <p>
            {view?.history.length
              ? "Only completed rounds are shown below."
              : "No final-round settlement was made."}
          </p>
        )}
      </div>
      {roundWinner && winnerScore && groups.length > 0 && (
        <div className={styles.scoreStory} data-testid="score-story">
          {finished && showRound && (
            <span className={styles.roundLabel}>Round {view?.roundNumber}</span>
          )}
          <strong>
            {room.self === roundWinner ? "You" : nameFor(roundWinner).split(" · ")[0]} called Stop
            at {winnerScore.total} points
          </strong>
          <ul className={styles.sources} aria-label="Base points">
            {groups.map((group) => (
              <li key={group.label}>
                {group.label} +{group.points}
              </li>
            ))}
          </ul>
          {result?.liabilities.map((share) => (
            <div className={styles.payment} key={share.opponent}>
              <span>
                {share.payer === room.self ? "You" : nameFor(share.payer).split(" · ")[0]} paid
                {share.payer !== share.opponent
                  ? " for " +
                    (share.opponent === room.self ? "you" : nameFor(share.opponent).split(" · ")[0])
                  : ""}
              </span>
              <span>
                {(share.goBonus > 0 || share.multipliers.length > 0) && (
                  <>
                    {share.goBonus ? "(" + share.base + " + " + share.goBonus + " Go)" : share.base}
                    {share.multipliers.map((m) => (
                      <span key={m.reason}>
                        {" "}
                        × {m.factor} {multiplierLabels[m.reason].split(" · ")[0]}
                      </span>
                    ))}
                    {" = "}
                  </>
                )}
                <b>{share.points} pts</b>
              </span>
            </div>
          ))}
          {(reasons.length > 0 || redirected) && (
            <div className={styles.reasons}>
              {reasons.map((reason) => (
                <p key={reason}>
                  <b>{multiplierLabels[reason].split(" · ")[0]}</b>{" "}
                  {explainMultiplier(reason, room.settings.mode)}
                </p>
              ))}
              {redirected && (
                <p>
                  <b>Go-bak</b> The only losing player who called Go pays both shares.
                </p>
              )}
            </div>
          )}
          {!!result?.sideAwards?.length && (
            <small>Totals also include the side awards in Round breakdown.</small>
          )}
        </div>
      )}
      {standings.length > 0 && (
        <table className={styles.standings}>
          <caption>{failed || forfeited ? "Completed-round points" : "Match standings"}</caption>
          <thead>
            <tr>
              <th scope="col">Player</th>
              {showRound && <th scope="col">Round</th>}
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((entry) => (
              <tr key={entry.id} data-self={entry.id === room.self}>
                <th scope="row">
                  {nameFor(entry.id)}
                  {!failed && winners?.includes(entry.id) && (
                    <span className={styles.winnerMark}>
                      {nextRound ? "Round winner" : "Winner"}
                    </span>
                  )}
                </th>
                {showRound && (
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
