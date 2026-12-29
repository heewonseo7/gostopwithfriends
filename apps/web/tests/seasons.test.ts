import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { companions, artworkName, expressions, type Companion } from "../lib/companions.ts";
import { lineup, readSeason, seasons, environments } from "../lib/seasons.ts";

it("restores local scenery only from the known presets", () => {
  for (const key of [...seasons, "classic"]) expect(readSeason(key)).toBe(key);
  for (const value of [null, "", "constructor", "__proto__", "../../", "url()"])
    expect(readSeason(value)).toBe("spring");
});
const cast = Object.keys(companions) as Companion[];
it("keeps the chosen friend in the center without duplicating a visitor", () => {
  expect(lineup("spring")).toEqual(["summer", "spring", "autumn"]);
  expect(seasons).toHaveLength(7);
  for (const scene of seasons) {
    expect(lineup(scene, "deer")).toEqual(environments[scene].friends);
    for (const id of cast) {
      const friends = lineup(scene, id);
      expect(friends[1]).toBe(id);
      expect(new Set(friends).size).toBe(3);
    }
  }
});
it("ships the full set of backdrops, square portraits and transparent nine-frame sheets", () => {
  const file = (name: string) =>
    readFileSync(new URL("../public/assets/mochi/" + name + ".png", import.meta.url));
  expect(expressions).toHaveLength(9);
  expect(cast).toHaveLength(8);
  for (const scene of seasons) {
    const bg = file("environments/" + scene);
    expect(bg.readUInt32BE(16)).toBeGreaterThan(bg.readUInt32BE(20));
  }
  for (const id of cast)
    for (const variant of ["idle", "expressions"]) {
      const png = file("characters/" + artworkName(id) + "-" + variant);
      expect(png.readUInt32BE(16)).toBe(png.readUInt32BE(20));
      expect(png[25]).toBe(6);
    }
});
