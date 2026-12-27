"use client";

import { useState } from "react";
import type { RoomSettings } from "../../../../packages/protocol/src/index.ts";
import type { GameSession } from "../../hooks/use-game-session.ts";
import { AccountPanel } from "../../components/account-panel.tsx";
import { CardArtwork } from "../../components/artwork.tsx";
import styles from "./lobby.module.css";

export function useLobbyForm() {
  const [mode, setMode] = useState<RoomSettings["mode"]>("matgo");
  const [rounds, setRounds] = useState(1);
  const [bonuses, setBonuses] = useState(false);
  const [code, setCode] = useState("");
  return { mode, setMode, rounds, setRounds, bonuses, setBonuses, code, setCode };
}

export function LobbyScreen({
  busy,
  send,
  form,
}: Pick<GameSession, "busy" | "send"> & { form: ReturnType<typeof useLobbyForm> }) {
  const { mode, setMode, rounds, setRounds, bonuses, setBonuses, code, setCode } = form;
  return (
    <>
      <section className={styles["lobby-hero"]} aria-labelledby="game-title">
        <div className={styles["hero-copy"]}>
          <h1 id="game-title">
            Go<span>!</span>
            <br />
            or Stop<span>?</span>
          </h1>
          <p>
            A Korean flower card game. Match the seasons, collect your cards, and know when to stop.
          </p>
          <a className={styles["hero-action"]} href="#play">
            Play with friends <span aria-hidden="true">→</span>
          </a>
        </div>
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
          <span className={styles["hero-stamp"]} lang="ko">
            花札
          </span>
        </div>
      </section>
      <section className={styles["play-section"]} id="play" aria-labelledby="play-heading">
        <h2 id="play-heading">Play a game</h2>
        <div className={styles["lobby-grid"]}>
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
            <h3>Host a private room</h3>
            <fieldset className={styles["mode-picker"]}>
              <legend>Choose a game</legend>
              <label className={[styles["mode-tile"], styles["matgo-tile"]].join(" ")}>
                <input
                  type="radio"
                  name="mode"
                  value="matgo"
                  checked={mode === "matgo"}
                  onChange={() => setMode("matgo")}
                />
                <span className={styles["mode-art"]} aria-hidden="true">
                  <CardArtwork id="hwatu-02-1" label="" />
                  <CardArtwork id="hwatu-02-2" label="" />
                </span>
                <span className={styles["mode-name"]}>
                  Matgo <span lang="ko">맞고</span>
                </span>
                <span className={styles["mode-count"]}>2 players</span>
              </label>
              <label className={[styles["mode-tile"], styles["gostop-tile"]].join(" ")}>
                <input
                  type="radio"
                  name="mode"
                  value="gostop"
                  checked={mode === "gostop"}
                  onChange={() => setMode("gostop")}
                />
                <span className={styles["mode-art"]} aria-hidden="true">
                  <CardArtwork id="hwatu-03-1" label="" />
                  <CardArtwork id="hwatu-03-2" label="" />
                  <CardArtwork id="hwatu-03-3" label="" />
                </span>
                <span className={styles["mode-name"]}>
                  Go-Stop <span lang="ko">고스톱</span>
                </span>
                <span className={styles["mode-count"]}>3 players</span>
              </label>
            </fieldset>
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
            <button className={styles["primary-action"]} disabled={busy}>
              Create room <span aria-hidden="true">→</span>
            </button>
          </form>
          <form
            className={["panel", styles["join-panel"]].join(" ")}
            onSubmit={(event) => {
              event.preventDefault();
              send({ type: "join_room", roomId: code.trim() });
            }}
          >
            <h3>Join a friend</h3>
            <p className="muted">Enter the invite code from your host.</p>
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
            <button
              className={[styles["primary-action"], "secondary"].join(" ")}
              disabled={busy || !code.trim()}
            >
              Join room <span aria-hidden="true">→</span>
            </button>
          </form>
        </div>
      </section>
      <details className={styles["account-drawer"]} id="account">
        <summary>Account &amp; profile</summary>
        <AccountPanel />
      </details>
    </>
  );
}
