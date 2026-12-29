"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { getCard } from "../../../packages/engine/src/cards.ts";
import { soundLevels, type SoundLevel } from "../lib/table-sound.ts";
import type { GameSession } from "../hooks/use-game-session.ts";
import { SeatPortrait, CardArtwork, HwatuArtwork } from "./artwork.tsx";
import styles from "./table-style.module.css";

const cloths = { blue: "Pool blue", pine: "Pine green", night: "Midnight" };
const portraits = {
  blossom: "Cherry blossom",
  bird: "Warbler",
  maple: "Maple",
  crane: "Crane",
  deer: "Deer",
};
type Cloth = keyof typeof cloths;
type Portrait = keyof typeof portraits;
export const LocalSeat = createContext<{ portrait: Portrait | null; open: () => void } | null>(
  null,
);

export function readLook(
  color: string | null,
  face: string | null,
): { cloth: Cloth; portrait: Portrait | null } {
  return {
    cloth: color && Object.hasOwn(cloths, color) ? (color as Cloth) : "blue",
    portrait: face && Object.hasOwn(portraits, face) ? (face as Portrait) : null,
  };
}

export function useTableStyle() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [cloth, setCloth] = useState<Cloth>("blue");
  const [portrait, setPortrait] = useState<Portrait | null>(null);
  useEffect(() => {
    try {
      const color = localStorage.getItem("gostop.cloth");
      const face = localStorage.getItem("gostop.portrait");
      const saved = readLook(color, face);
      setCloth(saved.cloth);
      setPortrait(saved.portrait);
    } catch {
      /* Storage is optional. */
    }
  }, []);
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
  return { cloth, portrait, change, dialog, open: () => dialog.current?.showModal() };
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
  const card = getCard(previewCards[sample]!);
  function tryCard() {
    setSample((i) => (i + 1) % previewCards.length);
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
            <SeatPortrait motif={style.portrait ?? "blossom"} />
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
            Your portrait <span>{style.portrait ? portraits[style.portrait] : "Seat default"}</span>
          </legend>
          <div className={styles.row}>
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
                <SeatPortrait motif={face} />
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Table cloth</legend>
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
          <button type="button" className="secondary" onClick={() => style.change("blue", null)}>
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
