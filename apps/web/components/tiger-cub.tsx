"use client";

import { useEffect, useId, useState } from "react";
import { mat } from "../lib/seasons.ts";
import type { Expression } from "../lib/companions.ts";
import styles from "./tiger-cub.module.css";

// Paths follow the original print in sheet coordinates. Each independently
// moving part samples the same image, including its paper grain.
const cuts = {
  head: "M315 222C313 192 358 181 360 213Q385 214 403 239C428 225 451 251 436 273Q428 286 412 285Q416 304 397 315Q382 321 363 319L351 322L343 318Q337 305 313 303Q289 295 283 270Q272 271 275 253Q274 238 287 242Q292 234 303 231Z",
  tail: "M449 342C459 321 435 311 446 288C460 253 502 258 490 283Q488 289 480 290C457 295 484 321 473 347Z",
  left: "M272 327Q275 301 301 301L313 304C344 304 350 346 330 340Q326 345 314 341Q302 344 294 329Z",
  right:
    "M357 331Q362 310 398 310Q413 313 415 329L405 337Q395 351 381 345Q371 348 367 343Q357 345 357 331Z",
  edge: "M243 327.5Q378 325 511 356V148H243Z",
  roof: "M273 209L427 211V266H273Z",
  sky: "M311 211Q312 190 338 190Q360 190 364 211Z",
  wall: "M272 266H427V350H272Z",
  plaster: "M426 258H496V353H426Z",
  wood: "M426 227H443V259H426Z",
  cloth: "M292 328Q360 329 415 336V351H292Z",
};
type Cut = keyof typeof cuts;

function ExpressionMarks({ face }: { face: Expression }) {
  const smile = face === "happy" || face === "celebrating";
  const closed = smile || face === "sleeping";
  const quiet = face === "thinking" || face === "sleeping" || face === "sad";
  return (
    <g fill="none" strokeLinecap="round">
      <g className={closed ? undefined : styles.blink} stroke="#482720" strokeWidth="3.5">
        <path
          fill="#fbb33d"
          stroke="none"
          d="M311 240Q315 225 328 228Q334 246 312 246Z M352 263Q355 245 373 251Q379 254 376 270L357 270Z"
        />
        <path
          d={
            smile
              ? "M315 240Q318 232 325 235M357 259Q365 252 372 264"
              : "M314 239Q319 244 326 236M356 257Q360 265 372 263"
          }
        />
      </g>
      {smile && (
        <g fill="#f58266" opacity=".77" transform="rotate(23 328 253)">
          <ellipse cx="306" cy="255" rx="7" ry="4" />
          <ellipse cx="365" cy="257" rx="8" ry="4" />
        </g>
      )}
      {(quiet || face === "surprised") && (
        <g>
          <path
            fill="#ffefd6"
            d="M306 255Q317 249 323 259Q330 257 344 269C338 293 304 286 306 255Z"
          />
          <g transform="rotate(22 327 257)">
            {face === "surprised" ? (
              <ellipse cx="328" cy="267" rx="6" ry="7.5" fill="#7a362c" />
            ) : (
              <path
                d={
                  face === "sad"
                    ? "M318 267Q328 257 337 267"
                    : "M316 259Q322 266 327 258Q333 266 339 259"
                }
                stroke="#63341f"
                strokeWidth="3"
              />
            )}
          </g>
        </g>
      )}
      {face === "thinking" && (
        <path d="M380 231L384 223M385 235L393 230" stroke="#fff5da" strokeWidth="3.5" />
      )}
    </g>
  );
}

type Place = "courtyard" | "portrait" | "guest";
const windows = { courtyard: "4 0 500 362", portrait: "265 173 179 179", guest: "261 178 236 173" };

export function TigerCub({
  place,
  face,
  motion = false,
}: {
  place: Place;
  face: Expression;
  motion?: boolean;
}) {
  const id = useId();
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  const print = "#" + id + "print";
  const clip = (name: Cut) => "url(#" + id + name + ")";
  const scene = place === "courtyard";
  const full = place !== "portrait";
  const layers: Cut[] = full ? ["head", "tail", "left", "right", "edge"] : ["head"];
  if (scene) layers.push("sky", "roof", "wall", "plaster", "wood", "cloth");
  return (
    <svg
      className={styles[place]}
      viewBox={windows[place]}
      aria-hidden="true"
      focusable="false"
      data-expression={face}
      data-animate={motion || undefined}
    >
      <defs>
        <image
          id={id + "print"}
          href={mat.src}
          onError={() => setFailed(true)}
          width={mat.width}
          height={mat.height}
        />
        {layers.map((name) => (
          <clipPath key={name} id={id + name}>
            <path d={cuts[name]} />
          </clipPath>
        ))}
      </defs>
      {scene && (
        <g clipPath={clip("edge")}>
          {/* Continue the mountains, roof tiles and stonework behind the peeking cub. */}
          <g clipPath={clip("sky")}>
            <use href={print} transform="translate(-52 2)" />
          </g>
          <g clipPath={clip("roof")}>
            <use href={print} x="164" y="2" />
            <svg x="273" y="205" width="82" height="62" viewBox="191 204 82 62" overflow="hidden">
              <use href={print} />
            </svg>
            <svg
              x="273"
              y="209"
              width="154"
              height="14"
              viewBox="198 208 76 14"
              overflow="hidden"
              preserveAspectRatio="none"
            >
              <use href={print} />
            </svg>
          </g>
          <g clipPath={clip("wall")}>
            <use href={print} transform="translate(26 -74) scale(1.48 1.27)" />
          </g>
          <g clipPath={clip("wood")}>
            <use href={print} y="44" />
          </g>
          <g clipPath={clip("plaster")}>
            <use href={print} transform="translate(-1835 -280) scale(4.65 1.84)" />
          </g>
        </g>
      )}
      <g clipPath={full ? clip("edge") : undefined}>
        {full && (
          <g className={styles.tail}>
            <path d="M448 349L455 333L473 338L471 353Z" fill="#d48628" />
            <use href={print} clipPath={clip("tail")} />
          </g>
        )}
        <g className={styles.peek}>
          {full && (
            <g>
              <path d="M273 345Q264 292 334 294L400 293Q439 297 445 355Z" fill="#5d331f" />
              <path d="M278 342Q268 297 334 297L400 297Q436 302 440 352Z" fill="#f6a929" />
              <path
                d="M422 342Q430 317 405 312Q434 313 431 345M304 300Q278 308 283 334L291 334Q289 310 311 301"
                fill="#5d331f"
              />
              <path
                d="M303 299Q343 286 401 306Q382 327 389 343H309Q317 312 303 299Z"
                fill="#ffeed4"
              />
            </g>
          )}
          <g className={styles.head}>
            <path d="M298 291Q332 322 356 323Q383 320 402 307L399 282Z" fill="#ffedcf" />
            <use href={print} clipPath={clip("head")} />
            <ExpressionMarks face={face} />
          </g>
        </g>
      </g>
      {scene && (
        <g clipPath={clip("cloth")}>
          <use href={print} y="-75" />
          <path d="M287 329Q361 330 415 337" stroke="#408cd6" strokeWidth="3" fill="none" />
          <path
            d="M293 338Q361 339 416 348"
            stroke="#ffe6bb"
            strokeWidth="1.7"
            strokeDasharray="11 5"
            fill="none"
          />
        </g>
      )}
      {full && (
        <>
          <g className={styles.left}>
            <use href={print} clipPath={clip("left")} />
          </g>
          <g className={styles.right}>
            <use href={print} clipPath={clip("right")} />
          </g>
        </>
      )}
      {scene && face === "celebrating" && (
        <g className={styles.petal}>
          <path
            d="M296 285Q272 284 273 265L280 267L281 261Q298 265 296 285"
            fill="#ffb7c6"
            stroke="#ffebda"
            strokeWidth="1"
          />
          <path d="M296 285Q285 278 282 270Q284 280 296 285" fill="#eb7f93" />
        </g>
      )}
    </svg>
  );
}

export function CourtyardCub({ motion, waiting }: { motion: boolean; waiting: boolean }) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setPlaying(false), 1550);
    return () => window.clearTimeout(timer);
  }, [playing]);
  return (
    <>
      <TigerCub
        place="courtyard"
        motion={motion}
        face={playing ? "celebrating" : waiting ? "thinking" : "idle"}
      />
      <button
        type="button"
        className={styles.pet}
        aria-label="Play with the tiger cub"
        onClick={() => setPlaying(true)}
      />
    </>
  );
}
