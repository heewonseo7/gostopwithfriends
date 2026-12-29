"use client";

import { useRoomSeats } from "../../hooks/use-room-seats.ts";
import { Scenery } from "../../components/seasonal-mat.tsx";
import { useContext, useEffect, useRef, useState } from "react";
import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import type { GameSession } from "../../hooks/use-game-session.ts";
import { DEAL_RULES } from "../../../../packages/engine/src/rules.ts";
import { WaitingSeats } from "./waiting-seats.tsx";
import { SoundButton } from "../../components/sound-button.tsx";
import { GameScreen } from "../game/game-screen.tsx";
import { MatchExit } from "./match-exit.tsx";
import { MatchOutcome } from "./match-outcome.tsx";
import { RoundSettlement } from "../../components/round-settlement.tsx";
import styles from "./match-outcome.module.css";

const terminal = ["finished", "forfeited", "failed"];

function RoomClock({ clock }: { clock: RoomSnapshot["clock"] }) {
  const [remaining, setRemaining] = useState(clock?.remainingMs ?? 0);
  useEffect(() => {
    if (!clock) return;
    const start = performance.now();
    const update = () =>
      setRemaining(
        Math.max(0, clock.remainingMs - (clock.running ? performance.now() - start : 0)),
      );
    update();
    if (!clock.running) return;
    const interval = window.setInterval(update, 250);
    return () => window.clearInterval(interval);
  }, [clock]);
  return clock ? (
    <span
      className="clock"
      data-urgent={(clock.running && remaining <= 8000) || undefined}
      role="timer"
      aria-live="off"
      aria-label="Turn time remaining"
    >
      {Math.ceil(remaining / 1000)}s{clock.running ? "" : " (paused)"}
    </span>
  ) : null;
}

function downloadJson(name: string, body: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(body, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function RoomScreen({ room, session }: { room: RoomSnapshot; session: GameSession }) {
  const { nameFor } = useRoomSeats(room);
  const { state, busy, send, feedback, dealId } = session;
  const { playerCount: roomSize, stopThreshold } = DEAL_RULES[room.settings.mode];
  const view = room.view;
  const practice = !!room.botPlayers?.length;
  const inviteAvailable = !practice && !room.matchmade && room.phase === "lobby";
  const botTurn =
    view && room.phase === "playing" && room.botPlayers?.includes(view.round.currentPlayer);
  const ended = terminal.includes(room.phase);
  const roundEnded = room.phase === "round_over";
  const [copyResult, setCopyResult] = useState<{ code: string; message: string } | null>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const scene = useContext(Scenery);
  const floatingMenu = !!(view && scene);
  useEffect(() => {
    const menu = details.current;
    if (!floatingMenu || !menu) return;
    const dismiss = (event: Event) => {
      if (menu.open && event.target instanceof Node && !menu.contains(event.target))
        menu.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menu.open) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [floatingMenu]);

  async function copyInvite(link: boolean) {
    const value = link
      ? new URL("/#join=" + room.roomCode, window.location.origin).href
      : room.roomCode;
    try {
      await navigator.clipboard.writeText(value);
      setCopyResult({
        code: room.roomCode,
        message: link ? "Invite link copied." : "Room code copied.",
      });
    } catch {
      setCopyResult({ code: room.roomCode, message: "Select the room code to copy it manually." });
    }
  }
  return (
    <section className="room" data-phase={room.phase} data-revision={view?.revision}>
      <div className={view ? "room-summary room-summary-playing" : "panel room-summary"}>
        {view && (
          <div className="match-left">
            <div className="table-brand">
              <span aria-hidden="true" />
              Go-Stop
            </div>
            {room.phase === "playing" && <MatchExit room={room} busy={busy} send={send} />}
          </div>
        )}
        <div className="room-heading">
          <h1>
            {room.settings.mode === "matgo" ? "Matgo" : "Go-Stop"} ·{" "}
            {view
              ? `Round ${view.roundNumber} of ${room.settings.roundLimit}`
              : room.phase === "lobby"
                ? "Private room"
                : room.phase === "awaiting_start_ack" || room.phase === "contributing"
                  ? "Shuffling…"
                  : room.phase === "forfeited"
                    ? "Match ended"
                    : "Match interrupted"}
          </h1>
          {botTurn && room.clock?.running ? (
            <span className="clock">Thinking…</span>
          ) : (
            <RoomClock clock={room.clock} />
          )}
        </div>
        {view && <SoundButton sound={session.sound} />}
        {room.phase === "lobby" && <WaitingSeats room={room} />}
        <details ref={details} className="room-details" open={!view}>
          <summary>
            {view && <span className="menu-mark" aria-hidden="true" />}
            {practice
              ? "Practice details"
              : room.matchmade
                ? "Public match details"
                : inviteAvailable
                  ? "Room details & invite code"
                  : "Room details"}
          </summary>
          <div className="room-detail-body">
            {inviteAvailable && (
              <div className="invite-code-row">
                <label>
                  Invite code
                  <input
                    readOnly
                    data-testid="room-id"
                    value={room.roomCode}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <button type="button" className="secondary" onClick={() => copyInvite(false)}>
                  Copy code
                </button>
                <button type="button" onClick={() => copyInvite(true)}>
                  Copy link
                </button>
              </div>
            )}
            {inviteAvailable && copyResult?.code === room.roomCode && (
              <p role="status">{copyResult.message}</p>
            )}
            <p>
              {room.players.length}/{roomSize} players · {room.settings.roundLimit}{" "}
              {room.settings.roundLimit === 1 ? "round" : "rounds"} · Bonus cards{" "}
              {room.settings.bonusCards ? "on" : "off"} · September cup{" "}
              {room.settings.cupRule === "animal"
                ? "as animal"
                : room.settings.cupRule === "double_pi"
                  ? "as double Pi"
                  : "on auto"}{" "}
              · Go or Stop at {stopThreshold} points
            </p>
            {view && room.phase === "playing" && (
              <div className="table-help">
                <strong>How to play</strong>
                <p>
                  Match a card in your hand with the same month on the table. The draw pile flips a
                  second card for you. If there are two matches, tap the one you want.
                </p>
                <p>
                  Collect sets to score. At {stopThreshold} points you can call Stop to win or Go to
                  play on. After Go, raise your score to choose again.
                </p>
                <a href="/learn#scoring" target="_blank" rel="noopener noreferrer">
                  See scoring examples in a new tab
                </a>
                <small>The turn timer keeps running.</small>
              </div>
            )}
            {view && state.retainedManifest && (
              <p className="verified">Shuffle commitment checked.</p>
            )}
            {practice && <p>Practice games stay out of your match history.</p>}
            {room.phase !== "lobby" && (
              <ul className="players">
                {room.players.map((id) => (
                  <li key={id}>
                    {nameFor(id)}
                    {!practice && !room.matchmade && id === room.host ? " · Host" : ""}
                    {room.botPlayers?.includes(id)
                      ? ""
                      : room.disconnected.includes(id)
                        ? " · Disconnected"
                        : " · Connected"}
                    {room.phase === "contributing" && room.contributed.includes(id)
                      ? " · Contributed"
                      : ""}
                    {room.phase === "awaiting_start_ack" && room.acknowledged.includes(id)
                      ? " · Verified"
                      : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
        {room.phase === "lobby" && (
          <p role="status" className="lobby-status">
            {room.disconnected.length
              ? "Waiting for everyone to reconnect."
              : room.players.length < roomSize
                ? "Share the link or code with a friend to fill the table."
                : room.host === room.self
                  ? "Everyone’s here. Start when you’re ready."
                  : "Waiting for the host to start."}
          </p>
        )}
        {room.phase === "lobby" && room.host === room.self && (
          <button
            disabled={busy || room.players.length !== roomSize || !!room.disconnected.length}
            onClick={() => send({ type: "start_match", roomId: room.roomId })}
          >
            Start match
          </button>
        )}
        {room.phase === "lobby" &&
          room.host === room.self &&
          roomSize === 3 &&
          room.players.length === 2 && (
            <button
              className="secondary"
              disabled={busy || !!room.disconnected.length}
              onClick={() => send({ type: "start_with_bot", roomId: room.roomId })}
            >
              Practice with a bot
            </button>
          )}
        {["contributing", "awaiting_start_ack"].includes(room.phase) && (
          <p role="status">Checking shuffle commitments automatically…</p>
        )}
        {!view && state.retainedManifest && (
          <p className="verified">Shuffle manifest verified and retained on this tab.</p>
        )}
        {room.phase === "lobby" && (
          <button
            className="secondary leave-room"
            disabled={busy}
            onClick={() => send({ type: "leave_room", roomId: room.roomId })}
          >
            Leave room
          </button>
        )}
        {!ended && room.disconnected.length > 0 && state.connection === "connected" && (
          <p role="status">Player disconnected. Match actions are paused.</p>
        )}
        {state.connection !== "connected" && (
          <p>Waiting for an authoritative snapshot. Actions are paused.</p>
        )}
      </div>
      {(ended || roundEnded) && <MatchOutcome room={room} busy={busy} send={send} />}
      {(ended || roundEnded) && view && (view.round.result || view.history.length > 0) && (
        <details className={styles.settlement}>
          <summary>Round breakdown</summary>
          <RoundSettlement room={room} />
        </details>
      )}
      {view &&
        (ended || roundEnded ? (
          <details className={styles.tableReview}>
            <summary>Review game table</summary>
            <GameScreen room={room} busy={busy} send={send} feedback={null} dealId={null} />
          </details>
        ) : (
          <GameScreen room={room} busy={busy} send={send} feedback={feedback} dealId={dealId} />
        ))}
      {room.phase === "finished" && (
        <details className={styles.proof}>
          <summary>Fairness proof</summary>
          <p>
            Proofs reveal historical hands and undealt cards after a match finishes. Use the
            terminal audit command to replay and verify the proof.
          </p>
          <div className="actions">
            <button
              disabled={busy}
              onClick={() => send({ type: "get_proof", roomId: room.roomId })}
            >
              Request proof
            </button>
            {state.proof && (
              <button onClick={() => downloadJson(`${room.roomId}-proof.json`, state.proof)}>
                Download proof
              </button>
            )}
            {state.retainedManifest && (
              <button
                className="secondary"
                onClick={() => downloadJson(`${room.roomId}-manifest.json`, state.retainedManifest)}
              >
                Download manifest
              </button>
            )}
          </div>
        </details>
      )}
    </section>
  );
}
