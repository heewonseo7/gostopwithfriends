import { CARDS, BONUS_CARDS } from "../../../packages/engine/src/cards.ts";

export const CARD_ARTWORK_ASPECT = { width: 360, height: 600 } as const;
export const ARTWORK_EXTENSIONS = ["svg", "webp", "png"] as const;
export const CARD_BACK_ID = "card-back";
export const artworkEntries = [
  ...[...CARDS, ...BONUS_CARDS].map((card) => ({
    id: card.id,
    name: card.name,
    filename: card.artwork,
    base: card.artwork.replace(/\.svg$/, ""),
  })),
  { id: CARD_BACK_ID, name: "Shared card back", filename: "card-back.svg", base: "card-back" },
];
export type ArtworkManifest = Readonly<Record<string, string>>;

export function allowedArtworkFiles(base: string): string[] {
  return ARTWORK_EXTENSIONS.map((ext) => `${base}.${ext}`);
}

const entriesById = new Map(artworkEntries.map((entry) => [entry.id, entry]));

// The browser only accepts exact registry basenames, never paths or remote URLs.
export function artworkUrl(id: string, manifest: ArtworkManifest): string | null {
  const entry = entriesById.get(id);
  const file = Object.hasOwn(manifest, id) ? manifest[id] : undefined;
  return entry && file && allowedArtworkFiles(entry.base).includes(file)
    ? `/assets/cards/${file}`
    : null;
}
