import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CARDS } from "../packages/engine/src/cards.ts";

// This extractor is intentionally specific to the reviewed, flattened Figma export.
// Other editions and re-exports must be reviewed before changing this fingerprint.
const sourceHash = "ebf60261b41bf9d5473dc0218c6c6f53733767d01003668604259554538c9443";
const source = fileURLToPath(new URL("../assets/cards/source/Hwatu_overview.svg", import.meta.url));
const output = fileURLToPath(new URL("../apps/web/public/assets/cards/", import.meta.url));

type Box = { x: number; y: number; width: number; height: number; rect: string };

// Visual order, left to right, top to bottom. Pi 1 and 2 are interchangeable
// single-unit cards; double pi must retain its specific registry identity.
export const sourceCardIds = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((month) =>
    [1, 3, 2, 4].map((n) => `hwatu-${String(month).padStart(2, "0")}-${n}`),
  ),
  "hwatu-12-1",
  "hwatu-12-2",
  "hwatu-12-3",
  "hwatu-12-4",
  "hwatu-11-1",
  "hwatu-11-2",
  "hwatu-11-4",
  "hwatu-11-3",
];

function attributes(tag: string): Record<string, string> {
  return Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
}

export function extractCards(svg: string): Map<string, string> {
  if (createHash("sha256").update(svg).digest("hex") !== sourceHash) {
    throw new Error("Source differs from the reviewed Hwatu_overview 1.svg; extraction stopped.");
  }

  const group = svg.match(/<g clip-path="[^"]+">([\s\S]*?)<\/g>/)?.[1];
  if (!group) throw new Error("Missing source artwork group.");
  const boxes: Box[] = [...group.matchAll(/<rect\b[^>]*\/>/g)]
    .map(([rect]) => {
      const { x, y, width, height } = attributes(rect);
      return { x: Number(x), y: Number(y), width: Number(width), height: Number(height), rect };
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const ids = new Set(CARDS.map((card) => card.id));
  if (
    boxes.length !== 48 ||
    new Set(sourceCardIds).size !== 48 ||
    sourceCardIds.some((id) => !ids.has(id))
  ) {
    throw new Error("Source map must contain every standard engine card exactly once.");
  }

  const layers = boxes.map(() => [] as string[]);
  let count = 0;
  for (const [path] of group.matchAll(/<path\b[^>]*\/>/g)) {
    const { d } = attributes(path);
    if (!d) throw new Error("Missing path data.");
    const subpaths = d.match(/M[^M]+/g) ?? [];
    if (subpaths.join("") !== d) throw new Error("Unexpected path syntax.");
    const byCard = boxes.map(() => [] as string[]);
    for (const subpath of subpaths) {
      const start = /^M\s*([-\d.]+)[ ,]+([-\d.]+)/.exec(subpath);
      if (!start) throw new Error("Unexpected absolute move command.");
      const x = Number(start[1]);
      const y = Number(start[2]);
      // The original red border extends slightly beyond the white body.
      const matches = boxes.flatMap((b, i) =>
        x >= b.x - 3 && x <= b.x + b.width + 3 && y >= b.y - 3 && y <= b.y + b.height + 3
          ? [i]
          : [],
      );
      if (matches.length !== 1) throw new Error(`Ambiguous subpath at ${x}, ${y}`);
      byCard[matches[0]!]!.push(subpath);
      count++;
    }
    // Preserve the source path's attributes, order and compound-fill behavior.
    byCard.forEach((parts, i) => {
      if (parts.length) layers[i]!.push(path.replace(/\bd="[^"]*"/, () => `d="${parts.join("")}"`));
    });
  }
  if (count !== 3548 || layers.some((parts) => !parts.length)) {
    throw new Error("Unexpected number of source subpaths or empty card.");
  }

  return new Map(
    boxes.map((box, i) => {
      // Keep the original proportions; center within a 3:5 viewport with a small
      // transparent margin outside the red border. White rectangles are retained.
      const width = box.width + 4;
      const height = (width * 5) / 3;
      const x = box.x - 2;
      const y = box.y - (height - box.height) / 2;
      const body = [box.rect, ...layers[i]!].join("\n");
      return [
        sourceCardIds[i]!,
        `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="600" viewBox="${x} ${y} ${width} ${height}" fill="none">\n${body}\n</svg>\n`,
      ];
    }),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cards = extractCards(readFileSync(source, "utf8"));
  mkdirSync(output, { recursive: true });
  for (const [id, svg] of cards) writeFileSync(join(output, `${id}.svg`), svg);
  console.log(`Generated ${cards.size} standard cards in apps/web/public/assets/cards/.`);
  console.log("Bonus cards and shared back were left untouched.");
}
