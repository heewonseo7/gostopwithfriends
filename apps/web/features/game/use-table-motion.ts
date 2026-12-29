"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type { RoomSnapshot } from "../../../../packages/protocol/src/index.ts";
import type { TurnFeedback } from "../../lib/turn-feedback.ts";
import { capturedMatch, planCardFlights, tableTiming, pickupAt } from "../../lib/table-motion.ts";

type Spot = { element: HTMLElement; rect: DOMRect };
type BoardPositions = {
  cards: Map<string, Spot>;
  backs: Map<string, Spot[]>;
  hand: Spot[];
  field: Map<string, Spot>;
  stock: Spot | null;
};

function spot(element: HTMLElement | null): Spot | null {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return rect.width && rect.height ? { element, rect } : null;
}

function positions(root: HTMLElement): BoardPositions {
  const cards = new Map<string, Spot>();
  const hand: Spot[] = [];
  const field = new Map<string, Spot>();
  for (const tile of root.querySelectorAll<HTMLElement>("[data-card-id]")) {
    const face = spot(tile.querySelector<HTMLElement>(".artwork-frame"));
    if (!face || !tile.dataset.cardId) continue;
    cards.set(tile.dataset.cardId, face);
    if (tile.dataset.testid === "own-card") hand.push(face);
    if (tile.dataset.testid === "table-card") field.set(tile.dataset.cardId, face);
  }
  const backs = new Map<string, Spot[]>();
  for (const seat of root.querySelectorAll<HTMLElement>("[data-player-id]")) {
    if (!seat.dataset.playerId) continue;
    backs.set(
      seat.dataset.playerId,
      [...seat.querySelectorAll<HTMLElement>('.artwork-frame[data-side="back"]')]
        .map(spot)
        .filter((entry): entry is Spot => entry !== null),
    );
  }
  return {
    cards,
    backs,
    hand,
    field,
    stock: spot(root.querySelector<HTMLElement>(".stock-back .artwork-frame")),
  };
}

// All poses share the target's center, so a full-sized card can settle
// on the field, then travel as a pair into a much smaller scoring pile.
function pose(
  from: DOMRect,
  to: DOMRect,
  target: DOMRect,
  t: number,
  lift = 0,
  angle = 0,
  size = 1,
) {
  const mix = (a: number, b: number) => a + (b - a) * t;
  const x = mix(from.x + from.width / 2, to.x + to.width / 2) - target.x - target.width / 2;
  const y =
    mix(from.y + from.height / 2, to.y + to.height / 2) - target.y - target.height / 2 - lift;
  return `translate(${x}px,${y}px) rotate(${angle}deg) scale(${(size * mix(from.width, to.width)) / target.width},${(size * mix(from.height, to.height)) / target.height})`;
}

function cloneFace(element: HTMLElement) {
  const copy = element.cloneNode(true) as HTMLElement;
  Object.assign(copy.style, {
    width: "100%",
    height: "100%",
    boxShadow: "none",
    margin: "0",
    pointerEvents: "none",
  });
  return copy;
}

type FlightOptions = {
  source: Spot;
  target: Spot;
  back?: Spot | null;
  via?: DOMRect;
  delay: number;
  kind: string;
  pickup?: number;
};

// A short-lived, input-transparent visual clone. The real target keeps its
// layout, semantics and legal actions, and is restored even on interruption.
function fly({
  source,
  target,
  back,
  via,
  delay,
  kind,
  pickup = tableTiming.collectAt,
}: FlightOptions): () => void {
  const ghost = document.createElement("div");
  ghost.className = "motion-ghost";
  ghost.dataset.motionKind = kind;
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  const rect = target.rect;
  Object.assign(ghost.style, {
    position: "fixed",
    zIndex: "50",
    pointerEvents: "none",
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    transformOrigin: "center",
    perspective: "850px",
  });
  const front = cloneFace(target.element);
  const flip = !!back && target.element.dataset.side === "front";
  const animations: Animation[] = [];
  let flipper: HTMLElement | null = null;
  if (flip && back) {
    flipper = document.createElement("div");
    Object.assign(flipper.style, {
      width: "100%",
      height: "100%",
      position: "relative",
      transformStyle: "preserve-3d",
    });
    for (const [face, rotate] of [
      [cloneFace(back.element), "0deg"],
      [front, "180deg"],
    ] as const) {
      Object.assign(face.style, {
        position: "absolute",
        inset: "0",
        backfaceVisibility: "hidden",
        transform: `rotateY(${rotate})`,
      });
      flipper.append(face);
    }
    ghost.append(flipper);
  } else ghost.append(front);
  document.body.append(ghost);

  const dealing = kind === "deal";
  const gathering = kind === "capture" || kind === "transfer";
  const duration = via
    ? pickup - delay + tableTiming.collect
    : dealing
      ? tableTiming.deal
      : gathering
        ? tableTiming.collect
        : tableTiming.move;
  // Keep the authoritative destination in the DOM. Cancelled animations never
  // hold up the next legal action, turn clock or network message.
  const hide = target.element.animate([{ opacity: 0 }, { opacity: 0 }], {
    duration: duration + delay,
    fill: "both",
  });
  const from = source.rect;
  const landing = via ?? rect;
  const tilt = landing.x > from.x ? 1 : -1;
  const lift = Math.min(
    32,
    Math.max(9, Math.hypot(landing.x - from.x, landing.y - from.y) * 0.085),
  );
  const impact = dealing || gathering ? 0.8 : tableTiming.landing / duration;
  const shadow = "drop-shadow(0 2px 2px #08193c45)";
  const frames: Keyframe[] = [
    { offset: 0, transform: pose(from, landing, rect, 0), filter: shadow, easing: "ease-out" },
    {
      offset: impact * 0.49,
      transform: pose(from, landing, rect, 0.59, lift, tilt * (gathering ? 3 : 7), 1.055),
      filter: "drop-shadow(0 11px 7px #07163152)",
      easing: "cubic-bezier(.42,0,.65,.64)",
    },
    {
      offset: impact,
      transform: pose(from, landing, rect, 1, 0, via ? -5 : 0, 0.975),
      filter: shadow,
      easing: "ease-out",
    },
  ];
  if (via) {
    const release = (pickup - delay) / duration;
    frames.push(
      {
        offset: Math.min(impact + 65 / duration, release),
        transform: pose(via, rect, rect, 0, 2, -4, 1.015),
        filter: shadow,
      },
      {
        offset: release,
        transform: pose(via, rect, rect, 0, 0, -4),
        filter: shadow,
        easing: "ease-in-out",
      },
      {
        offset: release + (1 - release) * 0.54,
        transform: pose(via, rect, rect, 0.57, 15, 4 * tilt),
        filter: "drop-shadow(0 7px 4px #07163142)",
        easing: "ease-out",
      },
    );
  }
  frames.push({ offset: 1, transform: pose(rect, rect, rect, 1), filter: shadow });
  const movement = ghost.animate(frames, { duration, delay, fill: "both" });
  animations.push(hide, movement);
  if (flipper) {
    animations.push(
      flipper.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(180deg)" }], {
        delay: delay + 35,
        duration: tableTiming.landing - 55,
        fill: "both",
        easing: "ease-in-out",
      }),
    );
  }
  let ended = false;
  const finish = () => {
    if (ended) return;
    ended = true;
    for (const animation of animations) animation.cancel();
    ghost.remove();
  };
  void movement.finished.then(finish, finish);
  return finish;
}

export function useTableMotion(
  room: RoomSnapshot,
  feedback: TurnFeedback | null,
  dealId: string | null,
  enabled = true,
) {
  const root = useRef<HTMLElement>(null);
  const previous = useRef<BoardPositions | null>(null);
  const lastEvent = useRef<string | null>(null);
  const cleanup = useRef<(() => void)[]>([]);
  const cancel = () => {
    for (const stop of cleanup.current) stop();
    cleanup.current = [];
  };

  useEffect(() => {
    if (!enabled) return;
    let frame: number | undefined;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reposition = () => {
      cancel();
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        previous.current = root.current && !preference.matches ? positions(root.current) : null;
      });
    };
    for (const name of ["pointerdown", "keydown"] as const)
      window.addEventListener(name, cancel, { passive: true, capture: true });
    for (const name of ["scroll", "resize"] as const)
      window.addEventListener(name, reposition, { passive: true, capture: true });
    preference.addEventListener("change", reposition);
    return () => {
      cancel();
      if (frame !== undefined) cancelAnimationFrame(frame);
      for (const name of ["pointerdown", "keydown"] as const)
        window.removeEventListener(name, cancel, true);
      for (const name of ["scroll", "resize"] as const)
        window.removeEventListener(name, reposition, true);
      preference.removeEventListener("change", reposition);
    };
  }, [enabled]);

  useLayoutEffect(() => {
    if (!root.current) return;
    if (
      !enabled ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof Element.prototype.animate !== "function"
    ) {
      cancel();
      previous.current = null;
      lastEvent.current = dealId ?? feedback?.id ?? null;
      return;
    }
    const before = previous.current;
    const current = positions(root.current);
    previous.current = current;
    const event = dealId ?? feedback?.id ?? null;
    if (event === lastEvent.current) return;
    cancel();
    lastEvent.current = event;
    if (!event || room.disconnected.length) return;

    if (dealId && current.stock) {
      // Deal only visible destinations. The opponent's actual card IDs are
      // never needed, even transiently, to animate their face-down cards.
      const destinations = [
        ...current.hand,
        ...[...current.backs.values()].flat(),
        ...current.field.values(),
      ];
      for (const [index, target] of destinations.entries()) {
        cleanup.current.push(
          fly({
            source: current.stock,
            target,
            back: current.stock,
            delay: index * tableTiming.dealStep,
            kind: "deal",
          }),
        );
      }
      return;
    }
    if (!feedback || !before) return;
    const previousField = new Set(before.field.keys());
    for (const flight of planCardFlights(feedback)) {
      const target = current.cards.get(flight.card);
      const source =
        flight.origin === "stock"
          ? before.stock
          : flight.origin === "hand" && flight.actor !== room.self
            ? before.backs.get(flight.actor)?.at(-1)
            : before.cards.get(flight.card);
      if (!target || !source) continue;
      const match = flight.viaField && capturedMatch(flight.card, previousField, feedback);
      const via = (match && before.field.get(match)?.rect) || before.stock?.rect;

      cleanup.current.push(
        fly({
          source,
          target,
          back: source.element.dataset.side === "back" ? source : null,
          pickup: pickupAt(feedback),
          ...(flight.viaField && via ? { via } : {}),
          delay: flight.delay,
          kind: flight.kind,
        }),
      );
    }
  }, [room, feedback, dealId, enabled]);

  return root;
}
