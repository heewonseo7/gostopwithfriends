"use client";

import { useEffect, useRef, useState } from "react";
import type { RoomSnapshot, RoomSettings } from "../../../packages/protocol/src/index.ts";
import { createGuestClient } from "../lib/multiplayer.ts";
import { initialPresentation, updatePresentation } from "../lib/turn-feedback.ts";
import { TurnFeedback } from "../components/turn-feedback.tsx";
import type { RoomCommand } from "../lib/multiplayer.ts";
import { CaptureScores } from "../components/capture-scores.tsx";
import { RoundSettlement } from "../components/round-settlement.tsx";
import { playerName, signedPoints } from "../lib/score-display.ts";
import { CardInteraction } from "../components/card-interaction.tsx";
import { AccountPanel } from "../components/account-panel.tsx";

const serverUrl = process.env.NEXT_PUBLIC_GAME_SERVER_URL || "http://localhost:3001";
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
    <span className="clock" role="timer" aria-live="off" aria-label="Turn time remaining">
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

export default function Home() {
  const [{ client: state, feedback }, setPresentation] = useState(initialPresentation);
  const [mode, setMode] = useState<RoomSettings["mode"]>("matgo");
  const [rounds, setRounds] = useState(1);
  const [bonuses, setBonuses] = useState(false);
  const [code, setCode] = useState("");
  const [configurationError, setConfigurationError] = useState("");
  const client = useRef<ReturnType<typeof createGuestClient> | null>(null);
  useEffect(() => {
    if (!window.isSecureContext) {
      setConfigurationError("Use localhost or HTTPS for secure shuffle verification.");
      return;
    }
    try {
      const connection = createGuestClient({
        url: serverUrl,
        storage: {
          getItem: (key) => window.sessionStorage.getItem(key),
          setItem: (key, value) => window.sessionStorage.setItem(key, value),
          removeItem: (key) => window.sessionStorage.removeItem(key),
        },
        onChange: (next) => setPresentation((previous) => updatePresentation(previous, next)),
      });
      client.current = connection;
      connection.start();
      return () => {
        connection.stop();
        client.current = null;
      };
    } catch (error) {
      setConfigurationError(error instanceof Error ? error.message : "Invalid configuration");
    }
  }, []);
  const room = state.room;
  const busy = state.connection !== "connected" || state.pending !== null;
  const send = (value: RoomCommand) => client.current?.command(value);
  const roomSize = room?.settings.mode === "matgo" ? 2 : 3;
  const view = room?.view;
  return (
    <main data-connection={state.connection}>
      <header>
        <h1>Go-Stop</h1>
        <span className="muted">Development lobby</span>
        <div className="connection" role="status">
          <span className={state.connection === "connected" ? "dot online" : "dot"} />
          {state.connection}
          {state.pending ? ` · ${state.pending.replaceAll("_", " ")}` : ""}
        </div>
      </header>
      {configurationError && (
        <p role="alert" className="notice">
          {configurationError}
        </p>
      )}
      {state.notice && (
        <p role="status" className="notice">
          {state.notice}
        </p>
      )}
      {state.handshakeError && (
        <p role="alert" className="notice">
          Shuffle verification: {state.handshakeError}
        </p>
      )}
      {!room && <AccountPanel />}
      {!room ? (
        <div className="lobby-grid">
          <form
            className="panel"
            onSubmit={(event) => {
              event.preventDefault();
              send({
                type: "create_room",
                settings: { mode, roundLimit: rounds, bonusCards: bonuses },
              });
            }}
          >
            <h2>Create a room</h2>
            <label>
              Mode
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as RoomSettings["mode"])}
              >
                <option value="matgo">Matgo · 2 players</option>
                <option value="gostop">Go-Stop · 3 players</option>
              </select>
            </label>
            <label>
              Rounds
              <input
                type="number"
                min={1}
                max={100}
                required
                value={rounds}
                onChange={(e) => setRounds(e.target.valueAsNumber || 0)}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={bonuses}
                onChange={(e) => setBonuses(e.target.checked)}
              />{" "}
              Bonus cards
            </label>
            <button disabled={busy}>Create room</button>
          </form>
          <form
            className="panel"
            onSubmit={(event) => {
              event.preventDefault();
              send({ type: "join_room", roomId: code.trim() });
            }}
          >
            <h2>Join a room</h2>
            <label>
              Room code
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                pattern="[A-Za-z0-9_\-]{1,64}"
                maxLength={64}
                autoComplete="off"
              />
            </label>
            <button disabled={busy || !code.trim()}>Join room</button>
          </form>
        </div>
      ) : (
        <section className="room" data-phase={room.phase} data-revision={view?.revision}>
          <div className="panel room-summary">
            <div className="room-heading">
              <h2>
                {room.settings.mode === "matgo" ? "Matgo" : "Go-Stop"} ·{" "}
                {room.phase.replaceAll("_", " ")}
              </h2>
              <RoomClock clock={room.clock} />
            </div>
            <details className="room-details" open={!view}>
              <summary>Room details &amp; invite code</summary>
              <div className="room-detail-body">
                <label>
                  Invite code
                  <input
                    readOnly
                    data-testid="room-id"
                    value={room.roomId}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <p>
                  {room.players.length}/{roomSize} players · {room.settings.roundLimit} round(s) ·
                  Bonus cards {room.settings.bonusCards ? "on" : "off"}
                </p>
                <ul className="players">
                  {room.players.map((id) => (
                    <li key={id}>
                      {playerName(room, id)}
                      {id === room.host ? " · Host" : ""}
                      {room.disconnected.includes(id) ? " · Disconnected" : " · Connected"}
                      {room.phase === "contributing" && room.contributed.includes(id)
                        ? " · Contributed"
                        : ""}
                      {room.phase === "awaiting_start_ack" && room.acknowledged.includes(id)
                        ? " · Verified"
                        : ""}
                    </li>
                  ))}
                </ul>
              </div>
            </details>
            {room.phase === "lobby" && room.host === room.self && (
              <button
                disabled={busy || room.players.length !== roomSize || !!room.disconnected.length}
                onClick={() => send({ type: "start_match", roomId: room.roomId })}
              >
                Start match
              </button>
            )}
            {["contributing", "awaiting_start_ack"].includes(room.phase) && (
              <p role="status">Checking shuffle commitments automatically…</p>
            )}
            {state.retainedManifest && (
              <p className="verified">Shuffle manifest verified and retained on this tab.</p>
            )}
            {room.phase === "failed" && <p role="alert">Match failed: {room.failureReason}</p>}
            {room.forfeit && (
              <p>
                Forfeit: {room.forfeit.reason.replaceAll("_", " ")}. Winner(s):{" "}
                {room.forfeit.winners.map((id) => playerName(room, id)).join(", ")}
              </p>
            )}
            {["lobby", ...terminal].includes(room.phase) && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => send({ type: "leave_room", roomId: room.roomId })}
              >
                Leave room
              </button>
            )}
            {room.disconnected.length > 0 && state.connection === "connected" && (
              <p role="status">Player disconnected. Match actions are paused.</p>
            )}
            {state.connection !== "connected" && (
              <p>Waiting for an authoritative snapshot. Actions are paused.</p>
            )}
          </div>
          {view && (
            <>
              <section className="panel">
                <div className="room-heading">
                  <h2>
                    Round {view.roundNumber}/{room.settings.roundLimit}
                  </h2>
                </div>
                <p role="status" aria-atomic="true">
                  {room.phase === "playing"
                    ? `${playerName(room, view.round.currentPlayer)}'s turn`
                    : room.phase === "round_over"
                      ? "Round complete"
                      : room.phase === "finished"
                        ? `Winner(s): ${view.winners.map((id) => playerName(room, id)).join(", ")}`
                        : "Match ended"}
                </p>
                <div className="standings">
                  {view.standings.map((p) => (
                    <div
                      key={p.id}
                      className={
                        room.phase === "playing" && p.id === view.round.currentPlayer
                          ? "active-seat"
                          : undefined
                      }
                      aria-current={
                        room.phase === "playing" && p.id === view.round.currentPlayer
                          ? "true"
                          : undefined
                      }
                    >
                      <strong>
                        {playerName(room, p.id)}
                        {room.phase === "playing" && p.id === view.round.currentPlayer
                          ? " · Turn"
                          : ""}
                      </strong>
                      <span>
                        {signedPoints(p.points)} match pts · {p.roundWins} wins
                      </span>
                    </div>
                  ))}
                </div>
                <CardInteraction
                  room={room}
                  busy={busy}
                  tableArrivals={new Set(feedback?.tableArrivals ?? [])}
                  onAction={(action) =>
                    send({
                      type: "play_action",
                      roomId: room.roomId,
                      revision: view.revision,
                      action,
                    }) ?? false
                  }
                />
                <TurnFeedback room={room} feedback={feedback} />
                <CaptureScores room={room} feedback={feedback} />
              </section>
              <RoundSettlement room={room} />
              {room.phase === "round_over" && (
                <section className="panel">
                  <h2>Next round</h2>
                  <p>
                    {room.readyNext.length}/{room.players.length} players ready
                  </p>
                  <button
                    disabled={
                      busy || room.readyNext.includes(room.self) || !!room.disconnected.length
                    }
                    onClick={() =>
                      send({ type: "ready_next", roomId: room.roomId, revision: view.revision })
                    }
                  >
                    Ready for next round
                  </button>
                </section>
              )}
              {["playing", "round_over"].includes(room.phase) && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Forfeit this match?"))
                      send({ type: "forfeit_match", roomId: room.roomId, revision: view.revision });
                  }}
                >
                  Forfeit match
                </button>
              )}
            </>
          )}
          {room.phase === "finished" && (
            <section className="panel">
              <h2>Match proof</h2>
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
                    onClick={() =>
                      downloadJson(`${room.roomId}-manifest.json`, state.retainedManifest)
                    }
                  >
                    Download manifest
                  </button>
                )}
              </div>
            </section>
          )}
        </section>
      )}
      <footer>
        <button
          className="secondary"
          disabled={state.connection === "connected" || !!configurationError}
          onClick={() => client.current?.reconnect()}
        >
          Reconnect
        </button>
        <button
          className="secondary"
          disabled={!!configurationError}
          onClick={() => {
            if (
              !room ||
              window.confirm(
                "Abandon this guest session? Your seat may remain reserved until timeout.",
              )
            )
              client.current?.newGuest();
          }}
        >
          New guest
        </button>
        <span className="muted">Guest session · No account required</span>
      </footer>
    </main>
  );
}
