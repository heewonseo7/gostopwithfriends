import { expect, it } from "vitest";
import { allocateRoomCode } from "../src/room-codes.ts";

it("generates six uppercase ASCII letters and skips active codes", () => {
  const codes = new Set<string>();
  for (let i = 0; i < 1000; i++) {
    const code = allocateRoomCode((candidate) => codes.has(candidate));
    expect(code).toMatch(/^[A-Z]{6}$/);
    codes.add(code!);
  }
  expect(codes.size).toBe(1000);
});

it("retries collisions and bounds attempts when no code is available", () => {
  const codes = ["ABCDEF", "ABCDEF", "UVWXYZ"];
  expect(
    allocateRoomCode(
      (code) => code === "ABCDEF",
      () => codes.shift()!,
    ),
  ).toBe("UVWXYZ");
  let attempts = 0;
  expect(
    allocateRoomCode(
      () => true,
      () => {
        attempts++;
        return "ABCDEF";
      },
    ),
  ).toBeNull();
  expect(attempts).toBe(32);
});
