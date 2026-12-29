"use client";

import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CardArtwork, characters, HwatuArtwork } from "../../components/artwork.tsx";
import { Scenery } from "../../components/seasonal-mat.tsx";
import styles from "./lobby.module.css";

const faces = ["02", "10", "01", "03", "08"];

export function useOpeningDeal(queued: boolean) {
  const scene = useContext(Scenery);
  const [opening, setOpening] = useState(!queued);
  const [reduced, setReduced] = useState(false);
  const checked = useRef(false);
  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    function update() {
      setReduced(preference.matches);
      if (preference.matches) setOpening(false);
    }
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  useLayoutEffect(() => {
    if (checked.current) return;
    checked.current = true;
    if (location.hash) {
      setOpening(false);
    }
    try {
      if (sessionStorage.getItem("gostop.opened")) setOpening(false);
      sessionStorage.setItem("gostop.opened", "1");
    } catch {
      // A blocked storage API shouldn't keep the menu hidden.
    }
  }, []);
  useEffect(() => {
    if (!opening) return;
    const finish = () => setOpening(false);
    const timeout = window.setTimeout(finish, 1750);
    window.addEventListener("keydown", finish);
    window.addEventListener("pointerdown", finish);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("keydown", finish);
      window.removeEventListener("pointerdown", finish);
    };
  }, [opening]);
  return {
    opening: opening && !queued && scene?.motion !== false,
    replay: reduced || queued || scene?.motion === false ? undefined : () => setOpening(true),
  };
}

export function OpeningDeal({ replay }: { replay: (() => void) | undefined }) {
  const scene = useContext(Scenery);
  return (
    <section className={styles.intro} aria-labelledby="game-title">
      <button
        type="button"
        className={styles.fan}
        aria-label="Replay opening deal"
        disabled={!replay}
        aria-hidden={!replay}
        onClick={replay}
      >
        {faces.map((month) => (
          <span key={month} className={styles.piece} aria-hidden="true">
            <CardArtwork id={`hwatu-${month}-1`} label="" />
            {month === "01" && <HwatuArtwork side="back" />}
          </span>
        ))}
        {!scene &&
          Object.entries(characters).map(([name, src]) => (
            <img
              key={name}
              src={src}
              data-character={name}
              className={styles.character}
              alt=""
              width="128"
              height="128"
              draggable={false}
            />
          ))}
      </button>
      <h1 id="game-title">
        Go-Stop<span lang="ko">고스톱</span>
      </h1>
    </section>
  );
}
