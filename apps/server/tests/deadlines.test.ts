import { expect, test } from "vitest";
import { Deadlines } from "../src/deadlines.ts";
import { seededRandomInt } from "../../../scripts/random.ts";

test("rescheduling, ties, pauses and removals agree with a full scan", () => {
  const index = new Deadlines<number>();
  const reference = new Map<number, number>();
  const rng = seededRandomInt(123);
  for (let i = 0; i < 6000; i++) {
    const key = rng(300);
    const at = rng(4) === 0 ? null : rng(50);
    if (at === null) reference.delete(key);
    else reference.set(key, at);
    index.set(key, at);
    expect(index.first()?.at).toBe(reference.size ? Math.min(...reference.values()) : undefined);
  }
  while (reference.size) {
    const { key, at } = index.first()!;
    expect(reference.get(key)).toBe(at);
    expect(at).toBe(Math.min(...reference.values()));
    reference.delete(key);
    index.set(key, null);
  }
  expect(index.first()).toBeUndefined();
});
