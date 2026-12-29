import { expect, it } from "vitest";
import { mat, readSeason, seasons, environments } from "../lib/seasons.ts";

it("restores local scenery only from the known presets", () => {
  for (const key of [...seasons, "classic"]) expect(readSeason(key)).toBe(key);
  for (const value of [null, "", "constructor", "__proto__", "../../", "url()"])
    expect(readSeason(value)).toBe("spring");
});
it("keeps each crop within the original artwork and outside the gutters", () => {
  let previous = -1;
  for (const name of seasons) {
    const { x } = environments[name];
    const { portrait } = environments[name];
    expect(portrait.x - portrait.size / 2).toBeGreaterThanOrEqual(x);
    expect(portrait.x + portrait.size / 2).toBeLessThanOrEqual(x + mat.panel);
    expect(x).toBeGreaterThan(previous);
    previous = x + mat.panel;
    expect(previous).toBeLessThanOrEqual(mat.width);
  }
});
