import { expect, it } from "vitest";
import { CARDS } from "../../../packages/engine/src/cards.ts";
import { fanPosition, layOutField } from "../lib/table-layout.ts";

it("keeps a pair and a ppeok together without losing the order of the visible cards", () => {
  const ids = ["hwatu-01-3", "hwatu-06-4", "hwatu-01-1", "hwatu-06-1", "hwatu-06-3"];
  expect(layOutField(ids)).toEqual([
    { month: 1, cards: [ids[0], ids[2]], slot: 0 },
    { month: 6, cards: [ids[1], ids[3], ids[4]], slot: 1 },
  ]);
});
it("keeps untouched months fixed, even if an earlier pile disappears", () => {
  const opening = layOutField(["hwatu-03-2", "hwatu-01-4", "hwatu-04-1"]);
  const next = layOutField(["hwatu-04-1", "hwatu-02-3", "hwatu-01-4", "hwatu-04-3"], opening);
  expect(next.map(({ month, slot }) => [month, slot])).toEqual([
    [2, 0],
    [1, 1],
    [4, 2],
  ]);
  expect(layOutField([], next)).toEqual([]);
});
it("reserves distinct places for all twelve months and fills any open slots first", () => {
  const oneEach = CARDS.filter((card) => card.id.endsWith("-1")).map((card) => card.id);
  const field = layOutField(oneEach);
  expect(field.map((p) => p.slot)).toEqual(Array.from({ length: 12 }, (_, i) => i));
  const remaining = layOutField(oneEach.slice(1), field);
  expect(remaining[0]?.slot).toBe(1);
  expect(layOutField(oneEach.slice().reverse(), remaining)).toEqual(field);
});
it.each([1, 2, 7, 10])("centers a %i-card fan symmetrically", (count) => {
  const start = fanPosition(0, count);
  const end = fanPosition(count - 1, count);
  expect(start["--spread"] + end["--spread"]).toBe(0);
  expect(start["--drop"]).toBe(end["--drop"]);
});
