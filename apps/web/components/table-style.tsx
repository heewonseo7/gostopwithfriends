"use client";

import { createContext, useEffect, useRef, useState } from "react";
import { SeatPortrait } from "./artwork.tsx";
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
export const LocalPortrait = createContext<Portrait | null>(null);

export function useTableStyle() {
  const [cloth, setCloth] = useState<Cloth>("blue");
  const [portrait, setPortrait] = useState<Portrait | null>(null);
  useEffect(() => {
    try {
      const color = localStorage.getItem("gostop.cloth");
      const face = localStorage.getItem("gostop.portrait");
      if (color && Object.hasOwn(cloths, color)) setCloth(color as Cloth);
      if (face && Object.hasOwn(portraits, face)) setPortrait(face as Portrait);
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
  return { cloth, portrait, change };
}

export function TableStylePicker({ style }: { style: ReturnType<typeof useTableStyle> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className={styles.open}
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        Customize
      </button>
      <dialog className={styles.dialog} aria-labelledby="table-style-title" ref={dialog}>
        <h2 id="table-style-title">Make it yours</h2>
        <p>These choices are just for your screen, saved on this device.</p>
        <fieldset>
          <legend>Your portrait</legend>
          <div className={styles.row}>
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
        <div className={styles.controls}>
          <button className="secondary" onClick={() => style.change("blue", null)}>
            Reset
          </button>
          <button className={styles.done} onClick={() => dialog.current?.close()}>
            Done
          </button>
        </div>
      </dialog>
    </>
  );
}
