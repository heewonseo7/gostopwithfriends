"use client";

import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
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

function ArtworkImage({ id, label, fallback }: { id: string; label: string; fallback: ReactNode }) {
  const available = useContext(ArtworkContext);
  const src = artworkUrl(id, available);
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = src !== null && src !== failed;
  return (
    <span className="artwork-frame" data-artwork={showImage ? "image" : "fallback"}>
      {showImage ? (
        // Direct local static exports are already optimized. No remote loaders or SVG inlining.
        <img
          src={src}
          alt={label}
          width={CARD_ARTWORK_ASPECT.width}
          height={CARD_ARTWORK_ASPECT.height}
          loading="lazy"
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
  return <ArtworkImage id={id} label={label} fallback={<strong>{label}</strong>} />;
}

export function CardBack() {
  return (
    <span className="stock-back" aria-hidden="true">
      <ArtworkImage id={CARD_BACK_ID} label="" fallback={<strong>HWATU</strong>} />
    </span>
  );
}
