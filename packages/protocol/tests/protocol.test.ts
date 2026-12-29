import { describe, expect, it } from "vitest";
import { decodeClientMessage, decodeSessionCommand } from "../src/index.ts";

const base = { v: 1, requestId: "r-1", roomId: "room-1" };
describe("client protocol", () => {
  it("checks the optional cup rule for rooms and solo practice", () => {
    for (const type of ["create_room", "start_practice"]) {
      const message = (cupRule: unknown) =>
        JSON.stringify({
          v: 1,
          requestId: "cup",
          type,
          settings: { mode: "matgo", roundLimit: 2, bonusCards: false, cupRule },
        });
      for (const rule of ["auto", "animal", "double_pi"])
        expect(decodeClientMessage(message(rule))).toMatchObject({ settings: { cupRule: rule } });
      for (const invalid of ["both", "pi", false, null, 1])
        expect(() => decodeClientMessage(message(invalid))).toThrow();
    }
  });
  it("normalizes a legal action and parses settings", () => {
    expect(
      decodeClientMessage(
        JSON.stringify({ ...base, type: "play_action", revision: 4, action: { type: "stop" } }),
      ),
    ).toEqual({ ...base, type: "play_action", revision: 4, action: { type: "stop" } });
    const create = {
      v: 1,
      requestId: "r",
      type: "create_room",
      settings: { mode: "matgo", roundLimit: 3, bonusCards: false },
    };
    expect(decodeClientMessage(JSON.stringify(create))).toEqual(create);
  });
  it("accepts six ASCII letters for join codes and normalizes case and whitespace", () => {
    const join = { v: 1, requestId: "j", type: "join_room", roomCode: "  abCdEf  " };
    expect(decodeClientMessage(JSON.stringify(join))).toEqual({ ...join, roomCode: "ABCDEF" });
    for (const roomCode of [
      "ABCDE",
      "ABCDEFG",
      "ABC12F",
      "AB-CDf",
      "ＡBCDEF",
      "ABCßEF",
      "",
      null,
    ]) {
      expect(() => decodeClientMessage(JSON.stringify({ ...join, roomCode }))).toThrow();
    }
    expect(() => decodeClientMessage(JSON.stringify({ ...base, type: "join_room" }))).toThrow();
    expect(() => decodeClientMessage(JSON.stringify({ ...join, roomId: "room-1" }))).toThrow();
  });
  it.each([
    { ...base, v: 2, type: "sync" },
    { ...base, type: "sync", player: "other" },
    { ...base, type: "sync", serverSeed: "x" },
    { ...base, type: "advance" },
    { ...base, type: "forfeit_match", revision: 0 },
    { ...base, type: "forfeit_match", revision: 2, player: "other" },
    { ...base, type: "play_action", revision: 0, action: { type: "stop" } },
    { ...base, type: "play_action", revision: 2, action: { type: "stop", score: 100 } },
    { ...base, type: "contribute_nonce", nonce: "a" },
    { ...base, type: "ack_start", manifestHash: "g".repeat(64) },
    {
      v: 1,
      requestId: "r",
      type: "create_room",
      settings: { mode: "gostop", roundLimit: 101, bonusCards: true },
    },
  ])("rejects invalid envelopes %#", (message) => {
    expect(() => decodeClientMessage(JSON.stringify(message))).toThrow();
  });
  it("rejects malformed or oversized JSON", () => {
    for (const raw of [
      "{",
      "null",
      "[]",
      JSON.stringify({ ...base, type: "sync", junk: "한".repeat(1500) }),
    ]) {
      expect(() => decodeClientMessage(raw)).toThrow();
    }
  });
});

describe("session handshake", () => {
  const open = { v: 1, requestId: "open", type: "open_session" };
  const resume = { v: 1, requestId: "resume", type: "resume_session", resumeToken: "a".repeat(64) };
  it("accepts only canonical session envelopes, not room commands", () => {
    expect(decodeSessionCommand(JSON.stringify(open))).toEqual(open);
    expect(decodeSessionCommand(JSON.stringify(resume))).toEqual(resume);
    expect(() => decodeClientMessage(JSON.stringify(resume))).toThrow();
    expect(() => decodeSessionCommand(JSON.stringify({ ...base, type: "sync" }))).toThrow();
  });
  it.each([
    { ...open, player: "p" },
    { ...resume, roomId: "room" },
    { ...resume, resumeToken: "short" },
    { ...resume, resumeToken: "A".repeat(64) },
    { ...resume, v: 2 },
  ])("rejects invalid session command %#", (message) => {
    expect(() => decodeSessionCommand(JSON.stringify(message))).toThrow();
  });
});

describe("matchmaking protocol", () => {
  it("accepts only the mode and optional verified-entry token, and a bare cancel", () => {
    const join = { v: 1, requestId: "queue", type: "join_queue", mode: "matgo" };
    const cancel = { v: 1, requestId: "cancel", type: "leave_queue" };
    expect(decodeClientMessage(JSON.stringify(join))).toEqual(join);
    expect(decodeClientMessage(JSON.stringify({ ...join, accessToken: "a.b.c" }))).toEqual({
      ...join,
      accessToken: "a.b.c",
    });
    expect(decodeClientMessage(JSON.stringify(cancel))).toEqual(cancel);
    for (const invalid of [
      { ...join, mode: "other" },
      { ...join, roundLimit: 5 },
      { ...join, accountId: "x" },
      { ...join, accessToken: "invalid" },
      { ...cancel, mode: "matgo" },
      { ...cancel, accessToken: "a.b.c" },
    ]) {
      expect(() => decodeClientMessage(JSON.stringify(invalid))).toThrow();
    }
  });
});
