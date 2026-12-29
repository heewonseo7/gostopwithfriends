"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { getCard } from "../../../packages/engine/src/cards.ts";
import { soundLevels, type SoundLevel } from "../lib/table-sound.ts";
import type { GameSession } from "../hooks/use-game-session.ts";
import { SeatPortrait, CardArtwork, HwatuArtwork } from "./artwork.tsx";
import { companions, expressions, type Companion } from "../lib/companions.ts";
import { lineup, readSeason, type Season } from "../lib/seasons.ts";
import styles from "./table-style.module.css";

const cloths = { pine: "Pine", blue: "Blue", plum: "Plum", night: "Midnight" };
const defaultCloth = "blue";
const portraits = {
  ...companions,
  warbler: "February warbler",
  chick: "January crane",
  fawn: "October fawn",
  blossom: "Cherry blossom",
  bird: "Warbler",
  maple: "Maple",
  crane: "Crane",
  deer: "Deer",
};
type Cloth = keyof typeof cloths;
type Portrait = keyof typeof portraits;
export const LocalSeat = createContext<{
  portrait: Portrait | null;
  motion?: boolean;
  visitors?: readonly [Companion, Companion] | undefined;
  open: () => void;
} | null>(null);

export function readLook(
  color: string | null,
  face: string | null,
): { cloth: Cloth; portrait: Portrait | null } {
  return {
    cloth: color && Object.hasOwn(cloths, color) ? (color as Cloth) : defaultCloth,
    portrait: face && Object.hasOwn(portraits, face) ? (face as Portrait) : null,
  };
}

export function useTableStyle() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [cloth, setCloth] = useState<Cloth>(defaultCloth);
  const [season, setSeason] = useState<Season | "classic">("spring");
  const [motion, setMotion] = useState(true);
  const [portrait, setPortrait] = useState<Portrait | null>(null);
  useEffect(() => {
    try {
      setSeason(readSeason(localStorage.getItem("gostop.season")));
      setMotion(localStorage.getItem("gostop.sceneryMotion") !== "off");
      const color = localStorage.getItem("gostop.cloth");
      const face = localStorage.getItem("gostop.portrait");
      const saved = readLook(color, face);
      setCloth(saved.cloth);
      setPortrait(saved.portrait);
    } catch {
      /* Storage is optional. */
    }
  }, []);
  function choose(next: Season | "classic", animate = motion) {
    setSeason(next);
    setMotion(animate);
    try {
      localStorage.setItem("gostop.season", next);
      localStorage.setItem("gostop.sceneryMotion", animate ? "on" : "off");
    } catch {
      // Preferences can still be previewed in this tab.
    }
  }
  function change(color: Cloth, face: Portrait | null) {
    setCloth(color);
    setPortrait(face);
    try {
      localStorage.setItem("gostop.cloth", color);
      if (face) localStorage.setItem("gostop.portrait", face);
      else localStorage.removeItem("gostop.portrait");
    } catch {
      /* This tab still remembers the choice. */
    }
  }
  const friends = season === "classic" ? null : lineup(season, portrait);
  return {
    cloth,
    portrait,
    activePortrait: portrait ?? friends?.[1] ?? null,
    visitors: friends ? ([friends[0], friends[2]] as const) : undefined,
    change,
    season,
    motion,
    choose,
    dialog,
    open: () => dialog.current?.showModal(),
  };
}

export function AccountLook() {
  const seat = useContext(LocalSeat);
  if (!seat) return null;
  return (
    <button type="button" className={styles.accountLook} onClick={seat.open} aria-haspopup="dialog">
      {seat.portrait && <SeatPortrait motif={seat.portrait} />}
      Customize on this device
    </button>
  );
}

// Fixed examples only, independent of the current deal.
const previewCards = ["hwatu-01-1", "hwatu-03-1", "hwatu-08-1", "hwatu-10-1"];

export function TableStylePicker({
  style,
  sound,
}: {
  style: ReturnType<typeof useTableStyle>;
  sound: GameSession["sound"];
}) {
  const [sample, setSample] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const card = getCard(previewCards[sample % previewCards.length]!);
  function tryCard() {
    setSample((i) => i + 1);
    setUnavailable(sound.enabled && !sound.preview());
  }
  return (
    <>
      <button className={styles.open} type="button" aria-haspopup="dialog" onClick={style.open}>
        Customize
      </button>
      <dialog
        className={styles.dialog}
        aria-labelledby="table-style-title"
        ref={style.dialog}
        onClose={() => setUnavailable(false)}
      >
        <h2 id="table-style-title">Make it yours</h2>
        <p>These settings stay in this browser.</p>
        <button
          type="button"
          className={styles.preview}
          onClick={tryCard}
          aria-label="Try a card"
          aria-describedby="card-example"
        >
          <span aria-hidden="true" className={styles.seat}>
            <SeatPortrait
              motif={style.activePortrait ?? "warbler"}
              expression={expressions[sample % expressions.length]!}
            />
            <span>You</span>
          </span>
          <span aria-hidden="true" className={styles.hand}>
            <HwatuArtwork side="back" />
            <HwatuArtwork side="back" />
            <span className={styles.played} key={card.id}>
              <CardArtwork id={card.id} label={card.name} />
            </span>
          </span>
          <span className={styles.try}>Try a card</span>
        </button>
        <span id="card-example" className={styles.announcement} aria-live="polite">
          {card.name} · {sound.enabled ? "Card sounds " + soundLevels[sound.level] : "Muted"}
        </span>
        {unavailable && <p role="status">Sound isn’t ready. Try again in a moment.</p>}
        <fieldset>
          <legend>
            Your portrait{" "}
            <span>{style.activePortrait ? portraits[style.activePortrait] : "Seat default"}</span>
          </legend>
          <div className={styles.portraits}>
            <label>
              <input
                type="radio"
                name="portrait"
                aria-label="Seat default"
                checked={style.portrait === null}
                onChange={() => style.change(style.cloth, null)}
              />
              <span className={styles.auto}>Auto</span>
            </label>
            {(Object.keys(portraits) as Portrait[]).map((face) => (
              <label key={face} title={portraits[face]}>
                <input
                  type="radio"
                  name="portrait"
                  aria-label={portraits[face]}
                  checked={style.portrait === face}
                  onChange={() => style.change(style.cloth, face)}
                />
                <SeatPortrait motif={face} sample />
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Lobby scenery</legend>
          <div className={styles.settings}>
            <label className="check">
              <input
                type="checkbox"
                checked={style.season !== "classic"}
                onChange={(e) => style.choose(e.target.checked ? "spring" : "classic")}
              />
              Seasonal art
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={style.motion}
                disabled={style.season === "classic"}
                onChange={(e) => style.choose(style.season, e.target.checked)}
              />
              Motion
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>{style.season === "classic" ? "Lobby & table" : "Card table"}</legend>
          <div className={styles.row}>
            {(Object.keys(cloths) as Cloth[]).map((color) => (
              <label key={color}>
                <input
                  type="radio"
                  name="cloth"
                  checked={style.cloth === color}
                  onChange={() => style.change(color, style.portrait)}
                />
                <span data-swatch={color} className={styles.swatch}>
                  <b aria-hidden="true">Go</b>
                  {cloths[color]}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Card sounds</legend>
          <div className={styles.row}>
            {(Object.keys(soundLevels) as SoundLevel[]).map((level) => (
              <label key={level}>
                <input
                  type="radio"
                  name="volume"
                  checked={sound.level === level}
                  onChange={() => {
                    setUnavailable(false);
                    sound.select(level);
                  }}
                />
                <span className={styles.level}>{soundLevels[level]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className={styles.controls}>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              style.change(defaultCloth, null);
              style.choose("spring", true);
            }}
          >
            Reset look
          </button>
          <button
            type="button"
            className={styles.done}
            onClick={() => style.dialog.current?.close()}
          >
            Done
          </button>
        </div>
      </dialog>
    </>
  );
}
