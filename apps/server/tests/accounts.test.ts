import { describe, expect, it, vi } from "vitest";
import { createAccountServices, accountServicesFromEnv } from "../src/accounts.ts";
import type { MatchResultRow } from "../src/accounts.ts";
import { createRoomController } from "../src/rooms.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";

const player = "11111111-1111-4111-8111-111111111111";
const row: MatchResultRow = {
  match_id: "22222222-2222-4222-8222-222222222222",
  player_id: player,
  mode: "matgo",
  outcome: "win",
  points: 10,
  rounds_completed: 1,
  termination: "finished",
  ended_at: "2026-12-27T00:00:00Z",
};
const config = {
  url: "http://127.0.0.1:54321",
  publicKey: "sb_publishable_test",
  serviceKey: "sb_secret_test",
};

describe("server account service", () => {
  it("requires complete opt-in configuration", () => {
    expect(accountServicesFromEnv({})).toBeUndefined();
    expect(() => accountServicesFromEnv({ SUPABASE_URL: config.url })).toThrow();
    expect(() => createAccountServices({ ...config, url: "http://example.com" })).toThrow();
    expect(() => createAccountServices({ ...config, serviceKey: config.publicKey })).toThrow();
    expect(() => createAccountServices({ ...config, publicKey: config.serviceKey })).toThrow();
  });
  it("uses Auth as identity authority and rejects invalid or anonymous responses", async () => {
    const fetcher = vi.fn<typeof fetch>(async (_input, init) => {
      expect(init?.redirect).toBe("error");
      expect(new Headers(init?.headers).get("apikey")).toBe(config.publicKey);
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer header.payload.signature",
      );
      return Response.json({ id: player });
    });
    const service = createAccountServices(config, fetcher);
    await expect(service.verify("header.payload.signature")).resolves.toBe(player);
    expect(String(fetcher.mock.calls[0]![0])).toBe(config.url + "/auth/v1/user");
    for (const response of [
      Response.json({ id: player, is_anonymous: true }),
      Response.json({ id: "spoof" }),
      new Response(null, { status: 401 }),
    ]) {
      await expect(
        createAccountServices(config, async () => response).verify("bad"),
      ).resolves.toBeNull();
    }
  });
  it("batches all seats of each match in one request and isolates unrelated matches", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 201 }));
    const service = createAccountServices(config, fetcher);
    const second = { ...row, player_id: "33333333-3333-4333-8333-333333333333" };
    const next = { ...row, match_id: "44444444-4444-4444-8444-444444444444" };
    service.record([row, second]);
    service.record([next]);
    await service.flush();
    expect(fetcher.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      [row, second],
      [next],
    ]);
  });
  it("writes immutable server rows with server-only key and retries transient failures", async () => {
    let attempts = 0;
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe("/rest/v1/match_results");
      expect(url.searchParams.get("on_conflict")).toBe("match_id,player_id");
      expect(new Headers(init?.headers).get("apikey")).toBe(config.serviceKey);
      expect(new Headers(init?.headers).get("prefer")).toContain("ignore-duplicates");
      expect(JSON.parse(String(init?.body))).toEqual([row]);
      return new Response(null, { status: ++attempts === 1 ? 503 : 201 });
    });
    const error = vi.fn();
    const service = createAccountServices(config, fetcher, error);
    service.record([row]);
    await service.flush();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(error).not.toHaveBeenCalled();
  });
});

describe("account results at the room boundary", () => {
  it.each(["finished", "forfeited"] as const)(
    "records only the verified account once on %s",
    (termination) => {
      const recorded: MatchResultRow[][] = [];
      const c = createRoomController({ recordResults: (rows) => recorded.push([...rows]) });
      const a = c.openSession(),
        b = c.openSession(),
        outsider = c.openSession();
      let serial = 0;
      const send = (id: string, type: string, fields: object = {}, account: string | null = null) =>
        c.dispatch(
          id,
          JSON.stringify({ v: 1, requestId: `r${++serial}`, type, ...fields }),
          account,
        );
      const state = (id: string, roomId: string): RoomSnapshot => {
        const m = send(id, "sync", { roomId }).find(
          (d) => d.message.type === "room_state",
        )?.message;
        if (m?.type !== "room_state") throw new Error("Missing state");
        return m.room;
      };
      const output = send(
        a,
        "create_room",
        { settings: { mode: "matgo", roundLimit: 1, bonusCards: false } },
        player,
      );
      const first = output.find((d) => d.message.type === "room_state")?.message;
      if (first?.type !== "room_state") throw new Error("Missing state");
      const { roomId, roomCode } = first.room;
      expect(JSON.stringify(output)).not.toContain(player);
      expect(send(outsider, "join_room", { roomCode }, player)[0]?.message).toMatchObject({
        type: "error",
        code: "ACCOUNT_ALREADY_SEATED",
      });
      expect(
        send(outsider, "join_room", { roomCode, accessToken: "a.b.c" })[0]?.message,
      ).toMatchObject({ type: "error", code: "ACCOUNT_INVALID" });
      expect(send(b, "join_room", { roomCode })[0]?.message.type).toBe("ack");
      send(a, "start_match", { roomId });
      send(a, "contribute_nonce", { roomId, nonce: "a".repeat(64) });
      send(b, "contribute_nonce", { roomId, nonce: "b".repeat(64) });
      const manifestHash = state(a, roomId).manifestHash;
      send(a, "ack_start", { roomId, manifestHash });
      send(b, "ack_start", { roomId, manifestHash });
      let current = state(a, roomId);
      if (termination === "forfeited" && current.phase === "playing") {
        const msg = { roomId, revision: current.view!.revision };
        send(a, "forfeit_match", msg);
        expect(send(a, "forfeit_match", msg)[0]?.message).toMatchObject({ type: "error" });
        current = state(a, roomId);
      } else {
        for (let i = 0; i < 100 && current.phase === "playing"; i++) {
          const views = [state(a, roomId), state(b, roomId)];
          const actor = views.find((v) => v.view!.legalActions.length)!;
          const actions = actor.view!.legalActions;
          send(actor.self === views[0]!.self ? a : b, "play_action", {
            roomId,
            revision: actor.view!.revision,
            action: actions.find((x) => x.type === "stop") ?? actions[0],
          });
          current = state(a, roomId);
        }
      }
      expect(["finished", "forfeited"]).toContain(current.phase);
      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toHaveLength(1);
      expect(recorded[0]![0]).toMatchObject({
        match_id: roomId,
        player_id: player,
        termination: current.phase,
      });
      if (current.phase === "finished") {
        expect(recorded[0]![0]!.points).toBe(
          current.view!.standings.find((x) => x.id === current.self)!.points,
        );
        expect(recorded[0]![0]!.rounds_completed).toBe(1);
      } else expect(recorded[0]![0]!.outcome).toBe("loss");
      state(b, roomId);
      send(a, "leave_room", { roomId });
      expect(recorded).toHaveLength(1);
    },
  );
});
