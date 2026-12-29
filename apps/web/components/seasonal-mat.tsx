"use client";

import type { CSSProperties } from "react";
import { createContext, useContext } from "react";
import { environments, mat, paperPosition, seasons, type Season } from "../lib/seasons.ts";
import { CourtyardCub } from "./tiger-cub.tsx";
import styles from "./seasonal-mat.module.css";

type Scene = { season: Season; choose: (next: Season) => void; motion: boolean };
export const Scenery = createContext<Scene | null>(null);

export function seasonColors(season: Season) {
  const scene = environments[season];
  return {
    "--felt": scene.felt,
    "--rail": scene.rail,
    "--accent": scene.accent,
    "--mat": 'url("' + mat.src + '")',
    "--mat-width": (100 * mat.width) / mat.panel + "%",
    "--mat-x": paperPosition(season),
  } as CSSProperties;
}

export function SeasonalMat({ waiting }: { waiting: boolean }) {
  const scene = useContext(Scenery);
  if (!scene) return null;
  const { season, choose, motion } = scene;
  const { title, companion } = environments[season];
  return (
    <aside className={styles.mat} aria-label={title}>
      <div key={season} className={styles.art} data-motion={motion || undefined}>
        <div className={styles.paper} role="img" aria-label={companion + " · " + title} />
        {season === "spring" && <CourtyardCub motion={motion} waiting={waiting} />}
        {motion && (
          <div className={styles.scatter} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
      <div className={styles.switcher}>
        <div className={styles.place} aria-live="polite">
          {title}
        </div>
        <div className={styles.picker} role="group" aria-label="Season">
          {seasons.map((s) => (
            <button type="button" key={s} aria-pressed={s === season} onClick={() => choose(s)}>
              <span style={{ backgroundPositionX: paperPosition(s) }} aria-hidden="true" />
              {environments[s].name}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
