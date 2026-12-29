"use client";

import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { getCard, isBonusCard } from "../../../packages/engine/src/cards.ts";
import { artworkUrl, CARD_ARTWORK_ASPECT, CARD_BACK_ID } from "../lib/artwork.ts";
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

// Public table portraits are fixed crops of the deck, independent of a deal.
const portraits = {
  crane: "hwatu-01-1",
  deer: "hwatu-10-1",
  blossom: "hwatu-03-1",
  bird: "hwatu-02-1",
  maple: "hwatu-10-3",
};
export function SeatPortrait({ motif }: { motif: keyof typeof portraits }) {
  const src = artworkUrl(portraits[motif], useContext(ArtworkContext));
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
