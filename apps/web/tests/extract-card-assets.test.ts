import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractCards, sourceCardIds } from "../../../scripts/extract-card-assets.ts";
import { CARDS } from "../../../packages/engine/src/cards.ts";

const source = new URL("../../../assets/cards/source/Hwatu_overview.svg", import.meta.url);

describe("reviewed Hwatu master extraction", () => {
  it("maps every engine face once, including Korean winter and double pi", () => {
    expect(sourceCardIds).toHaveLength(48);
    expect([...sourceCardIds].sort()).toEqual(CARDS.map((card) => card.id).sort());
    expect(sourceCardIds.slice(40)).toEqual([
      "hwatu-12-1",
      "hwatu-12-2",
      "hwatu-12-3",
      "hwatu-12-4",
      "hwatu-11-1",
      "hwatu-11-2",
      "hwatu-11-4",
      "hwatu-11-3",
    ]);
  });

  it("rejects an unreviewed SVG", () => {
    expect(() => extractCards('<svg xmlns="http://www.w3.org/2000/svg"/>')).toThrow(
      "Source differs",
    );
  });

  it.skipIf(!existsSync(source))(
    "extracts all standard faces deterministically with white backgrounds",
    () => {
      const input = readFileSync(source, "utf8");
      const cards = extractCards(input);
      expect(cards.size).toBe(48);
      expect(extractCards(input)).toEqual(cards);
      for (const svg of cards.values()) {
        expect(svg).toContain('width="360" height="600"');
        expect(svg).toMatch(/<rect[^>]+fill="white"/);
        expect(svg).toContain("<path ");
        expect(svg).not.toMatch(/<script|<image|<use|<foreignObject/);
      }
    },
  );
});
