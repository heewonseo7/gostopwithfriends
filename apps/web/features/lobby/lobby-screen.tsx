"use client";

import { useState, useEffect } from "react";
import { normalizeRoomCode, ROOM_CODE_LENGTH } from "../../../../packages/protocol/src/index.ts";
import type { RoomSettings } from "../../../../packages/protocol/src/index.ts";
import type { GameSession } from "../../hooks/use-game-session.ts";
import { AccountPanel } from "../../components/account-panel.tsx";
import { Button } from "../../components/ui/button.tsx";
import { CardArtwork } from "../../components/artwork.tsx";
import styles from "./lobby.module.css";

export function useLobbyForm() {
  const [mode, setMode] = useState<RoomSettings["mode"]>("matgo");
  const [rounds, setRounds] = useState(1);
  const [bonuses, setBonuses] = useState(false);
  const [code, setCode] = useState("");
  useEffect(() => {
    function readInvite() {
      const invite = normalizeRoomCode(
        new URLSearchParams(window.location.hash.slice(1)).get("join"),
      );
      if (invite) setCode(invite);
    }
    readInvite();
    window.addEventListener("hashchange", readInvite);
    return () => window.removeEventListener("hashchange", readInvite);
  }, []);
  return { mode, setMode, rounds, setRounds, bonuses, setBonuses, code, setCode };
}

export function LobbyScreen({
  busy,
  send,
  form,
  queue,
}: Pick<GameSession, "busy" | "send"> & {
  form: ReturnType<typeof useLobbyForm>;
  queue: RoomSettings["mode"] | null;
}) {
  const { mode, setMode, rounds, setRounds, bonuses, setBonuses, code, setCode } = form;
  const inviteCode = normalizeRoomCode(code);
  return (
    <div className={styles.lobby}>
      <section className={styles.intro} aria-labelledby="game-title">
        <div className={styles["hero-art"]} aria-hidden="true">
          <div className={styles["hero-sun"]} />
          <div className={[styles["hero-card"], styles["hero-card-left"]].join(" ")}>
            <CardArtwork id="hwatu-01-1" label="Pine and crane" />
          </div>
          <div className={[styles["hero-card"], styles["hero-card-right"]].join(" ")}>
            <CardArtwork id="hwatu-10-1" label="Maple and deer" />
          </div>
          <div className={[styles["hero-card"], styles["hero-card-center"]].join(" ")}>
            <CardArtwork id="hwatu-08-1" label="Grass and moon" />
          </div>
        </div>
        <span className={styles.korean} lang="ko">
          고스톱
        </span>
        <h1 id="game-title">Go-Stop</h1>
        <p>The Korean flower-card game.</p>
      </section>
      {queue ? (
        <section className={styles.search} aria-label="Matchmaking">
          <span className={styles.searchDot} aria-hidden="true" />
          <h2 role="status">
            Finding {queue === "matgo" ? "a Matgo opponent" : "Go-Stop players"}…
          </h2>
          <p>The match will start when everyone is ready.</p>
          <Button
            type="button"
            variant="secondary"
            fullWidth
            disabled={busy}
            onClick={() => send({ type: "leave_queue" })}
          >
            Cancel search
          </Button>
        </section>
      ) : (
        <section className={styles.play} aria-label="Play online">
          <form
            className={styles.host}
            onSubmit={(event) => {
              event.preventDefault();
              send({
                type:
                  (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "practice"
                    ? "start_practice"
                    : "create_room",
                settings: { mode, roundLimit: rounds, bonusCards: bonuses },
              });
            }}
          >
            <fieldset className={styles["mode-picker"]} disabled={busy}>
              <legend>Game mode</legend>
              <label className={styles["mode-tile"]}>
                <input
                  type="radio"
                  name="mode"
                  value="matgo"
                  checked={mode === "matgo"}
                  onChange={() => setMode("matgo")}
                />
                <span>Matgo</span>
                <small>2 players</small>
              </label>
              <label className={styles["mode-tile"]}>
                <input
                  type="radio"
                  name="mode"
                  value="gostop"
                  checked={mode === "gostop"}
                  onChange={() => setMode("gostop")}
                />
                <span>Go-Stop</span>
                <small>3 players</small>
              </label>
            </fieldset>
            <Button
              type="button"
              className={styles.quick}
              fullWidth
              disabled={busy}
              onClick={() => send({ type: "join_queue", mode })}
            >
              Quick play
            </Button>
            <p className={styles.quickHint}>Play online · One round · No bonus cards</p>
            <div className={styles.choices}>
              <Button type="submit" className={styles.create} fullWidth disabled={busy}>
                Create room
              </Button>
              <Button type="submit" value="practice" variant="secondary" fullWidth disabled={busy}>
                Practice with bots
              </Button>
            </div>
            <details className={styles.settings}>
              <summary>Room &amp; practice settings</summary>
              <div className={styles["game-options"]}>
                <label>
                  Rounds
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={rounds}
                    onChange={(e) => setRounds(e.target.valueAsNumber || 0)}
                    onInvalid={(e) => {
                      const details = e.currentTarget.closest("details");
                      if (details) details.open = true;
                    }}
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={bonuses}
                    onChange={(e) => setBonuses(e.target.checked)}
                  />
                  Bonus cards
                </label>
              </div>
            </details>
          </form>
          <div className={styles.divider}>
            <span>or</span>
          </div>
          <form
            className={styles.join}
            onSubmit={(event) => {
              event.preventDefault();
              if (inviteCode) send({ type: "join_room", roomCode: inviteCode });
            }}
          >
            <label>
              Room code
              <input
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.replace(/[a-z]/g, (letter) => letter.toUpperCase()))
                }
                required
                pattern={`[A-Za-z]{${ROOM_CODE_LENGTH}}`}
                maxLength={ROOM_CODE_LENGTH}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="ABCDEF"
                className={styles.code}
              />
            </label>
            <Button type="submit" className={styles["join-button"]} disabled={busy || !inviteCode}>
              Join room
            </Button>
          </form>
          <p className={styles.privacy}>
            After a match, players can verify the shuffle and review all hands.
          </p>
        </section>
      )}
      <details className={styles["account-drawer"]} id="account">
        <summary>Sign in / create account</summary>
        <AccountPanel />
      </details>
    </div>
  );
}
