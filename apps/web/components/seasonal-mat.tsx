"use client";

import Image from "next/image";
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties } from "react";
import { companions, type Companion } from "../lib/companions.ts";
import { environments, lineup, seasons, type Season } from "../lib/seasons.ts";
import { LocalSeat } from "./table-style.tsx";
import { CompanionArt } from "./companion.tsx";
import styles from "./seasonal-mat.module.css";

type Scene = { season: Season; choose: (next: Season) => void; motion: boolean };
export const Scenery = createContext<Scene | null>(null);

export function seasonColors(season: Season) {
  const scene = environments[season];
  return { "--felt": scene.felt, "--rail": scene.rail } as CSSProperties;
}

export function landscape(season: Season) {
  return "/assets/mochi/environments/" + season + ".png";
}

export function SceneChooser({ season, choose }: Scene) {
  const picker = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className={styles.switcher}
        aria-label={"Change scenery, " + environments[season].name}
        aria-haspopup="dialog"
        onClick={() => picker.current?.showModal()}
      >
        <svg
          width="22"
          height="20"
          viewBox="0 0 24 22"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <rect x="1.5" y="2" width="21" height="18" rx="5" />
          <circle cx="8" cy="8" r="1.75" fill="currentColor" stroke="none" />
          <path
            d="M2 16l4-3.5q1.7-1.4 3.4 0l2.2 2 4.2-5q1.7-2 3.4.2l3.1 4"
            strokeLinejoin="round"
          />
        </svg>
        {environments[season].name}
      </button>
      <dialog className={styles.dialog} aria-labelledby="scenery-title" ref={picker}>
        <h2 id="scenery-title">Choose your scenery</h2>
        <div className={styles.places}>
          {seasons.map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={key === season}
              onClick={() => {
                choose(key);
                picker.current?.close();
              }}
            >
              <Image src={landscape(key)} width={320} height={180} alt="" sizes="180px" />
              {environments[key].title}
            </button>
          ))}
          <button type="button" className={styles.close} onClick={() => picker.current?.close()}>
            Close
          </button>
        </div>
      </dialog>
    </>
  );
}

const greetings = [
  "celebrating",
  "surprised",
  "happy",
  "determined",
  "sleeping",
  "thinking",
  "annoyed",
  "sad",
] as const;
function Friend({ id, center, waiting }: { id: Companion; center: boolean; waiting: boolean }) {
  const [taps, setTaps] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!taps) return;
    const timer = window.setTimeout(() => setPlaying(false), 1650);
    return () => window.clearTimeout(timer);
  }, [taps]);
  const face = playing
    ? greetings[(taps - 1) % greetings.length]!
    : waiting
      ? "thinking"
      : center
        ? "happy"
        : "idle";
  return (
    <button
      className={styles.friend}
      type="button"
      aria-label={"Play with " + companions[id].split(" · ")[0]}
      data-playing={playing || undefined}
      title={companions[id]}
      onClick={() => {
        setTaps((n) => n + 1);
        setPlaying(true);
      }}
    >
      <CompanionArt id={id} expression={face} size="hero" />
    </button>
  );
}

function Patchwork() {
  return (
    <svg viewBox="0 0 150 86" className={styles.patch} aria-hidden="true">
      <path fill="#ffe3a8" d="M0 0H134L150 42 0 86Z" />
      <path fill="#fff4ec" d="M92 0H134L150 42 105 55Z" />
      <path fill="#f697b4" d="M0 38L49 23 64 67 0 86Z" />
      <path fill="#95e5ce" d="M0 0H42L49 23 0 38Z" />
      <path fill="#c1b2f2" d="M42 0H92L105 55 64 67Z" />
      <path fill="#ffda94" d="M57 48L98 36 105 55 64 67Z" />
    </svg>
  );
}

function Backdrop({ scene }: { scene: Scene }) {
  const { season, motion } = scene;
  return (
    <>
      <div key={season} className={styles.art}>
        <Image
          src={landscape(season)}
          fill
          sizes="100vw"
          loading="eager"
          fetchPriority="high"
          alt=""
          draggable={false}
        />
        {motion && (
          <div className={styles.scatter} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
      <div className={styles.table} aria-hidden="true">
        <Patchwork />
        <Patchwork />
      </div>
    </>
  );
}

export function TableScenery({ scene }: { scene: Scene }) {
  return (
    <div className={styles.mat + " " + styles.board} data-season={scene.season} aria-hidden="true">
      <Backdrop scene={scene} />
    </div>
  );
}

export function SeasonalMat({ waiting }: { waiting: boolean }) {
  const scene = useContext(Scenery);
  const local = useContext(LocalSeat);
  if (!scene) return null;
  const { season, motion } = scene;
  const friends = lineup(season, local?.portrait);
  return (
    <aside
      className={styles.mat}
      aria-label={environments[season].title}
      data-motion={motion || undefined}
    >
      <Backdrop scene={scene} />
      <div key={"friends-" + season} className={styles.friends}>
        {friends.map((id, i) => (
          <Friend key={id} id={id} center={i === 1} waiting={waiting} />
        ))}
      </div>
    </aside>
  );
}
