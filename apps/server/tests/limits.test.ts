import { describe, expect, it } from "vitest";
import { TokenBucket } from "../src/limits.ts";

describe("token bucket", () => {
  it("admits a bounded burst and fractionally replenishes without accumulating excess", () => {
    let time = 0;
    const bucket = new TokenBucket(2, 3, () => time);
    expect([bucket.take(), bucket.take(), bucket.take(), bucket.take()]).toEqual([
      true,
      true,
      true,
      false,
    ]);
    time = 499;
    expect(bucket.take()).toBe(false);
    time = 500;
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
    time = 10_000;
    expect([bucket.take(), bucket.take(), bucket.take(), bucket.take()]).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it.each([
    [0, 1],
    [1, 0],
    [NaN, 1],
    [1, 1.5],
  ])("rejects invalid configuration %s %s", (rate, burst) => {
    expect(() => new TokenBucket(rate, burst)).toThrow();
  });
});
