"use client";

import { isCupRule, type CupRule } from "../../../../packages/engine/src/rules.ts";
import { useState, useEffect } from "react";
import { normalizeRoomCode, ROOM_CODE_LENGTH } from "../../../../packages/protocol/src/index.ts";
import type { RoomSettings } from "../../../../packages/protocol/src/index.ts";
import type { GameSession } from "../../hooks/use-game-session.ts";
import { Button } from "../../components/ui/button.tsx";
import { OpeningDeal, useOpeningDeal } from "./opening-deal.tsx";
import styles from "./lobby.module.css";

export function useLobbyForm() {
  const [mode, setMode] = useState<RoomSettings["mode"]>("matgo");
  const [rounds, setRounds] = useState(1);
  const [cupRule, setCupRule] = useState<CupRule>("auto");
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
  return {
    mode,
    setMode,
    rounds,
    setRounds,
    bonuses,
    setBonuses,
    cupRule,
    setCupRule,
    code,
    setCode,
  };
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
  const {
    mode,
    setMode,
    rounds,
    setRounds,
    bonuses,
    setBonuses,
    cupRule,
    setCupRule,
    code,
    setCode,
  } = form;
  const inviteCode = normalizeRoomCode(code);
  const { opening, replay } = useOpeningDeal(!!queue);
  return (
    <div className={styles.lobby} data-opening={opening || undefined}>
      <OpeningDeal replay={replay} />
      {queue ? (
        <section className={styles.search} aria-label="Matchmaking">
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
                settings: {
                  mode,
                  roundLimit: rounds,
                  bonusCards: bonuses,
                  ...(cupRule === "auto" ? {} : { cupRule }),
                },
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
              aria-describedby="quick-rules"
              className={styles.quick}
              fullWidth
              disabled={busy}
              onClick={() => send({ type: "join_queue", mode })}
            >
              Quick play
            </Button>
            <p id="quick-rules" className={styles.quickHint}>
              One round · Auto cup · No bonus cards
            </p>
            <div className={styles.choices}>
              <Button type="submit" variant="secondary" fullWidth disabled={busy}>
                Create room
              </Button>
              <Button type="submit" value="practice" variant="secondary" fullWidth disabled={busy}>
                Practice with bots
              </Button>
            </div>
            <details
              className={styles.settings}
              onToggle={({ currentTarget }) => {
                if (currentTarget.open) currentTarget.scrollIntoView({ block: "nearest" });
              }}
            >
              <summary>
                <span>Room &amp; practice</span>
                <span>
                  {rounds === 1
                    ? "1 round"
                    : rounds >= 2 && rounds <= 100
                      ? rounds + " rounds"
                      : "Set rounds"}
                  {bonuses ? " · Bonus" : ""}
                  {cupRule === "auto" ? null : cupRule === "animal" ? " · Animal" : " · 2\u00a0Pi"}
                </span>
                <span className={styles.edit}>Edit</span>
                <span className={styles.close}>Done</span>
              </summary>
              <div className={styles["game-options"]}>
                <label>
                  Rounds
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={rounds || ""}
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
                <fieldset className={styles.cup} aria-describedby="cup-hint">
                  <legend>September cup</legend>
                  <div>
                    {(["auto", "animal", "double_pi"] as const).map((rule) => (
                      <label key={rule}>
                        <input
                          type="radio"
                          name="cup"
                          value={rule}
                          checked={cupRule === rule}
                          onChange={(event) => {
                            if (isCupRule(event.currentTarget.value))
                              setCupRule(event.currentTarget.value);
                          }}
                        />
                        {rule === "auto" ? "Auto" : rule === "animal" ? "Animal" : "Double Pi"}
                      </label>
                    ))}
                  </div>
                  <p id="cup-hint">
                    {cupRule === "auto"
                      ? "Take the higher score. Ties count as an animal."
                      : cupRule === "animal"
                        ? "Always count the cup as one animal."
                        : "Always count the cup as two Pi."}
                  </p>
                </fieldset>
              </div>
            </details>
          </form>

          <form
            className={styles.join}
            onSubmit={(event) => {
              event.preventDefault();
              if (inviteCode) send({ type: "join_room", roomCode: inviteCode });
            }}
          >
            <label>
              <span>Room code</span>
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
                placeholder="Room code"
                className={styles.code}
              />
            </label>
            <Button type="submit" className={styles["join-button"]} disabled={busy || !inviteCode}>
              Join room
            </Button>
          </form>
          <p className={styles.privacy}>Players can review every hand after the match.</p>
        </section>
      )}
    </div>
  );
}
