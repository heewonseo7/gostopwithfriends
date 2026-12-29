"use client";

import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { getCard, isBonusCard } from "../../../packages/engine/src/cards.ts";
import { artworkUrl, CARD_ARTWORK_ASPECT, CARD_BACK_ID } from "../lib/artwork.ts";
import { TigerCub } from "./tiger-cub.tsx";
import type { Expression } from "../lib/companions.ts";
import { seasonPortrait, type Season } from "../lib/seasons.ts";
import type { ArtworkManifest } from "../lib/artwork.ts";

const ArtworkContext = createContext<ArtworkManifest>({});

export function ArtworkProvider({
  manifest,
  children,
}: {
  manifest: ArtworkManifest;
  children: ReactNode;
}) {
  return <ArtworkContext.Provider value={manifest}>{children}</ArtworkContext.Provider>;
}

// Portraits always use fixed public assets, independent of the actual hand.
const portraits = {
  crane: "hwatu-01-1",
  deer: "hwatu-10-1",
  blossom: "hwatu-03-1",
  bird: "hwatu-02-1",
  maple: "hwatu-10-3",
};
export const characters = {
  warbler: "/assets/characters/warbler.svg",
  chick: "/assets/characters/crane.svg",
  fawn: "/assets/characters/fawn.svg",
};

type Portrait = keyof typeof portraits | keyof typeof characters;
export function SeatPortrait({
  motif,
  cheer,
  expression = "idle",
}: {
  motif: Portrait | Season;
  cheer?: boolean;
  expression?: Expression;
}) {
  const manifest = useContext(ArtworkContext);
  if (motif === "spring") {
    return (
      <span className="seat-portrait" data-motif={motif} aria-hidden="true">
        <TigerCub place="portrait" face={expression} />
      </span>
    );
  }
  if (motif === "summer" || motif === "autumn") {
    return (
      <span
        className="seat-portrait"
        data-motif={motif}
        style={seasonPortrait(motif)}
        aria-hidden="true"
      />
    );
  }
  const src =
    motif === "warbler" || motif === "chick" || motif === "fawn"
      ? characters[motif] + (cheer ? "#cheer" : "")
      : artworkUrl(portraits[motif], manifest);
  return (
    <span
      className="seat-portrait"
      data-motif={motif}
      aria-hidden="true"
      style={src ? { backgroundImage: `url("${src}")` } : undefined}
    >
      {!src && "화"}
    </span>
  );
}

type ArtworkSide = { side: "front"; id: string; label: string } | { side: "back" };

export function HwatuArtwork(props: ArtworkSide) {
  const { side } = props;
  const id = props.side === "front" ? props.id : CARD_BACK_ID;
  const label = props.side === "front" ? props.label : "";
  const fallback =
    side === "back" ? (
      <strong>HWATU</strong>
    ) : isBonusCard(id) ? (
      <strong className="bonus-value" role="img" aria-label={label || getCard(id).name}>
        {getCard(id).piValue}
        <small>Pi</small>
      </strong>
    ) : (
      <strong>{label || "Hwatu"}</strong>
    );
  const available = useContext(ArtworkContext);
  const src = artworkUrl(id, available);
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = src !== null && src !== failed;
  return (
    <span
      className="artwork-frame"
      data-side={side}
      data-artwork={showImage ? "image" : "fallback"}
      aria-hidden={side === "back" ? true : undefined}
    >
      {showImage ? (
        // Direct local static exports are already optimized. No remote loaders or SVG inlining.
        <img
          src={src}
          alt={label}
          width={CARD_ARTWORK_ASPECT.width}
          height={CARD_ARTWORK_ASPECT.height}
          loading="eager"
          decoding="async"
          draggable={false}
          onError={() => setFailed(src)}
        />
      ) : (
        <span className="artwork-placeholder">{fallback}</span>
      )}
    </span>
  );
}

export function CardArtwork({ id, label }: { id: string; label: string }) {
  return <HwatuArtwork side="front" id={id} label={label} />;
}

export function CardBack() {
  return (
    <span className="stock-back" aria-hidden="true">
      <HwatuArtwork side="back" />
    </span>
  );
}
