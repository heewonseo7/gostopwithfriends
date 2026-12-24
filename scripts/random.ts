import type { RandomInt } from "../packages/engine/src/index.ts";

export function seededRandomInt(seed: number): RandomInt {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new Error("Seed must be a uint32");
  let state = seed >>> 0;
  function nextUint32(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  return (max) => {
    if (!Number.isInteger(max) || max < 1 || max > 0x100000000)
      throw new Error("Invalid random bound");
    const limit = Math.floor(0x100000000 / max) * max;
    let value = nextUint32();
    while (value >= limit) value = nextUint32();
    return value % max;
  };
}
