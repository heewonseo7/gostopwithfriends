import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { CARDS, BONUS_CARDS } from "../../../packages/engine/src/cards.ts";
import { artworkEntries, artworkUrl, CARD_BACK_ID, CARD_ARTWORK_ASPECT } from "../lib/artwork.ts";
import { readArtworkInventory } from "../lib/artwork-inventory.ts";
import { ArtworkProvider, CardBack, HwatuArtwork } from "../components/artwork.tsx";
import { Cards, CardTile } from "../components/cards.tsx";

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "gostop-artwork-"));
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

const card = CARDS[0]!;
const other = CARDS[1]!;
const write = (filename: string, content = "inventory fixture (not an image)") =>
  writeFileSync(join(directory, filename), content);

it("derives one unique export filename for each 48 standard + 2 bonus faces and one back", () => {
  expect(artworkEntries).toHaveLength(51);
  expect(new Set(artworkEntries.map((entry) => entry.id)).size).toBe(51);
  expect(artworkEntries.slice(0, 50).map((entry) => entry.filename)).toEqual(
    [...CARDS, ...BONUS_CARDS].map((card) => card.artwork),
  );
  expect(artworkEntries[50]).toMatchObject({ id: CARD_BACK_ID, filename: "card-back.svg" });
  expect(CARD_ARTWORK_ASPECT.width / CARD_ARTWORK_ASPECT.height).toBe(3 / 5);
});

it("treats a missing or empty directory as an incomplete deck, not an error", () => {
  for (const dir of [directory, join(directory, "missing")]) {
    const result = readArtworkInventory(dir);
    expect(result.manifest).toEqual({});
    expect(result.missing).toHaveLength(51);
    expect(result.issues).toEqual([]);
  }
});

it("indexes only approved named local exports in all supported formats", () => {
  write(card.artwork);
  write(`${other.id}.webp`);
  write("bonus-pi-2.png");
  write("card-back.svg");
  write(".gitkeep", "");
  const result = readArtworkInventory(directory);
  expect(result.manifest).toEqual({
    [card.id]: card.artwork,
    [other.id]: `${other.id}.webp`,
    "bonus-pi-2": "bonus-pi-2.png",
    "card-back": "card-back.svg",
  });
  expect(result.missing).toHaveLength(47);
  expect(result.issues).toEqual([]);
});

it("reports duplicate formats, empty files, unexpected filenames, and nonregular files", () => {
  write(card.artwork);
  write(`${card.id}.png`);
  write(other.artwork, "");
  write("wrong-name.svg");
  mkdirSync(join(directory, "card-back.svg"));
  symlinkSync(join(directory, card.artwork), join(directory, "bonus-pi-2.svg"));
  const result = readArtworkInventory(directory);
  expect(result.manifest).toEqual({});
  expect(result.missing).toHaveLength(51);
  expect(result.issues).toHaveLength(5);
  expect(result.issues.join(" ")).toContain("Multiple exports");
  expect(result.issues.join(" ")).toContain("Unexpected export");
  expect(result.issues.join(" ")).toContain("Not a nonempty regular file");
});

it("indexes a complete export deck without requiring actual artwork content in fixtures", () => {
  for (const entry of artworkEntries) write(entry.filename);
  const result = readArtworkInventory(directory);
  expect(Object.keys(result.manifest)).toHaveLength(51);
  expect(result.missing).toEqual([]);
  expect(result.issues).toEqual([]);
});

it("constructs only exact registry-backed same-origin URLs and rejects arbitrary paths", () => {
  expect(artworkUrl(card.id, { [card.id]: card.artwork })).toBe(`/assets/cards/${card.artwork}`);
  expect(artworkUrl(card.id, { [card.id]: `${card.id}.png` })).toBe(`/assets/cards/${card.id}.png`);
  for (const value of [
    "../" + card.artwork,
    "https://example.com/" + card.artwork,
    other.artwork,
    card.artwork + "?x=1",
    "javascript:alert(1)",
  ]) {
    expect(artworkUrl(card.id, { [card.id]: value })).toBeNull();
  }
  expect(artworkUrl("not-a-card", { "not-a-card": "not-a-card.svg" })).toBeNull();
  expect(artworkUrl(card.id, {})).toBeNull();
});

it("renders card artwork only when indexed and retains text fallback for everything else", () => {
  const html = renderToStaticMarkup(
    createElement(ArtworkProvider, {
      manifest: { [card.id]: card.artwork },
      children: createElement(Cards, {
        ids: [card.id, other.id],
        interactive: new Set([card.id]),
        onSelect: () => {},
      }),
    }),
  );
  expect(html).toContain(`src="/assets/cards/${card.artwork}"`);
  expect(html).toContain(`alt="${card.name}"`);
  expect(html).toContain(`aria-label="Select ${card.name}"`);
  expect(html).toContain('width="360"');
  expect(html).toContain('height="600"');
  expect(html.match(/<img/g)).toHaveLength(1);
  expect(html).toContain(other.name);
  expect(html).toContain('data-artwork="fallback"');
  expect(html).not.toContain(`src="/assets/cards/${other.artwork}"`);
});

it("keeps stock hidden behind one shared back; missing back falls back to text", () => {
  const html = renderToStaticMarkup(
    createElement(ArtworkProvider, {
      manifest: { "card-back": "card-back.webp", [card.id]: card.artwork },
      children: createElement(CardBack),
    }),
  );
  expect(html).toContain('src="/assets/cards/card-back.webp"');
  expect(html).not.toContain(card.artwork);
  const fallback = renderToStaticMarkup(createElement(CardBack));
  expect(fallback).toContain("HWATU");
  expect(fallback).not.toContain("<img");
});

it("describes interactive cards with unique visible metadata and non-color selected state", () => {
  const html = renderToStaticMarkup(
    createElement(
      "div",
      null,
      createElement(Cards, {
        ids: [card.id],
        selected: card.id,
        interactive: new Set([card.id]),
        onSelect: () => {},
      }),
      createElement(Cards, {
        ids: [card.id],
        target: true,
        interactive: new Set([card.id]),
        onSelect: () => {},
      }),
    ),
  );
  const ids = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map((match) => match[1]);
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(2);
  for (const id of ids) expect(html).toContain(`class="card-meta" id="${id}"`);
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain(">Selected</span>");
  expect(html).toContain(`aria-label="Capture ${card.name}"`);
  expect(html).toContain(">Capture</span>");
});

it("renders the shared back without a hidden face or private identity", () => {
  const html = renderToStaticMarkup(
    createElement(ArtworkProvider, {
      manifest: { [card.id]: card.artwork, "card-back": "card-back.svg" },
      children: createElement(HwatuArtwork, { side: "back" }),
    }),
  );
  expect(html).toContain('data-side="back"');
  expect(html).toContain('aria-hidden="true"');
  expect(html).toContain('src="/assets/cards/card-back.svg"');
  expect(html).not.toContain(card.id);
  expect(html).not.toContain(card.name);
  expect(html).not.toContain("data-card-id");
});

it("renders standalone public cards with a stable front aspect and arrival state", () => {
  const html = renderToStaticMarkup(
    createElement(ArtworkProvider, {
      manifest: { [card.id]: card.artwork },
      children: createElement(CardTile, { id: card.id, arrived: true, arrivalAnimation: true }),
    }),
  );
  expect(html).toContain('data-side="front"');
  expect(html).toContain('loading="eager"');
  expect(html).toContain('data-arrival="true"');
  expect(html).toContain("card-arrival-animate");
  expect(html).not.toContain("<button");
  expect(html).not.toContain("card-back");
});

it("keeps bonus values legible and named when artwork is absent", () => {
  for (const bonus of BONUS_CARDS) {
    const html = renderToStaticMarkup(
      createElement(HwatuArtwork, { side: "front", id: bonus.id, label: bonus.name }),
    );
    expect(html).toContain(`aria-label="${bonus.name}"`);
    expect(html).toContain(`>${bonus.piValue}<small>Pi</small>`);
  }
});
