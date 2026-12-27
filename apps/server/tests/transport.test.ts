import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { setTimeout as pause } from "node:timers/promises";
import { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ServerMessage } from "../../../packages/protocol/src/index.ts";
import { verifyFairMatch } from "../src/fairness.ts";
import { createGameServer } from "../src/server.ts";
import type { TransportOptions } from "../src/transport.ts";

type Snapshot = Extract<ServerMessage, { type: "room_state" }>["room"];
let server: ReturnType<typeof createGameServer>;
let url: string;
let request = 0;
const clients: WebSocket[] = [];

beforeEach(async () => {
  server = createGameServer({ reconnectGraceMs: 1000 });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`;
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.terminate();
  await server.shutdown();
});

async function restart(options: TransportOptions) {
  await server.shutdown();
  server = createGameServer(options);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`;
}

async function rejectedUpgrade(status: number) {
  const socket = new WebSocket(url);
  clients.push(socket);
  socket.on("error", () => {});
  const [, response] = await once(socket, "unexpected-response");
  expect(response.statusCode).toBe(status);
  response.resume();
}

async function connect(origin?: string, resumeToken?: string, raw = false) {
  const socket = new WebSocket(url, origin ? { origin } : {});
  clients.push(socket);
  const messages: ServerMessage[] = [];
  socket.on("message", (data) => messages.push(JSON.parse(data.toString()) as ServerMessage));
  socket.on("error", () => {});
  await once(socket, "open");
  async function next(): Promise<ServerMessage> {
    const deadline = Date.now() + 3000;
    while (!messages.length && Date.now() < deadline) await pause(2);
    const message = messages.shift();
    if (!message) throw new Error("Timed out waiting for server message");
    return message;
  }
  let token = "";
  if (!raw) {
    const requestId = `session-${++request}`;
    socket.send(
      JSON.stringify({
        v: 1,
        requestId,
        ...(resumeToken ? { type: "resume_session", resumeToken } : { type: "open_session" }),
      }),
    );
    const ready = await next();
    if (ready.type !== "session_ready") throw new Error("Expected session_ready");
    expect(ready.requestId).toBe(requestId);
    expect(ready.resumed).toBe(!!resumeToken);
    token = ready.resumeToken;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    if (resumeToken) expect(token).toBe(resumeToken);
  }
  return {
    socket,
    token,
    next,
    async command(type: string, fields: object = {}, expectedError?: string) {
      const requestId = `wire-${++request}`;
      socket.send(JSON.stringify({ v: 1, requestId, type, ...fields }));
      if (expectedError)
        expect(await next()).toMatchObject({ type: "error", requestId, code: expectedError });
      else expect(await next()).toEqual({ v: 1, type: "ack", requestId });
    },
    async state(): Promise<Snapshot> {
      const message = await next();
      if (message.type !== "room_state") throw new Error(`Expected snapshot, got ${message.type}`);
      return message.room;
    },
  };
}

describe("WebSocket transport", () => {
  it.each(["matgo", "gostop"] as const)(
    "plays and verifies a real %s match",
    async (mode) => {
      const peers = await Promise.all(
        Array.from({ length: mode === "matgo" ? 2 : 3 }, () => connect("http://localhost:3000")),
      );
      const host = peers[0]!;
      const outsider = await connect();
      await host.command("create_room", { settings: { mode, roundLimit: 2, bonusCards: true } });
      let views = [await host.state()];
      const { roomId, roomCode } = views[0]!;
      for (const [index, peer] of peers.slice(1).entries()) {
        await peer.command("join_room", { roomCode });
        views = await Promise.all(peers.slice(0, index + 2).map((p) => p.state()));
      }
      await outsider.command("sync", { roomId }, "NOT_IN_ROOM");
      await host.command("start_match", { roomId });
      views = await Promise.all(peers.map((p) => p.state()));
      expect(views.every((s) => s.phase === "contributing" && s.view === null)).toBe(true);
      for (const [index, peer] of peers.entries()) {
        await peer.command("contribute_nonce", { roomId, nonce: String(index + 1).repeat(64) });
        views = await Promise.all(peers.map((p) => p.state()));
      }
      const manifest = views[0]!.manifest!;
      const manifestHash = views[0]!.manifestHash;
      for (const peer of peers) {
        await peer.command("ack_start", { roomId, manifestHash });
        views = await Promise.all(peers.map((p) => p.state()));
      }
      for (let step = 0; step < 500; step++) {
        const state = views[0]!;
        const view = state.view!;
        expect(views.every((s) => s.view?.revision === view.revision)).toBe(true);
        for (const [i, snapshot] of views.entries()) {
          expect(snapshot.view!.round.players.every((p) => !("hand" in p))).toBe(true);
          const publiclyRevealed = new Set(
            snapshot.view!.round.abilities.flatMap((ability) => ability.revealed),
          );
          for (const other of views.filter((_, j) => i !== j)) {
            for (const card of other.view!.round.hand) {
              if (!publiclyRevealed.has(card))
                expect(JSON.stringify(snapshot)).not.toContain(JSON.stringify(card));
            }
          }
        }
        if (state.phase === "finished") {
          await host.command("get_proof", { roomId });
          const message = await host.next();
          expect(message.type).toBe("match_proof");
          if (message.type !== "match_proof") throw new Error("Missing proof");
          expect(verifyFairMatch(message.proof, manifest)).toMatchObject({
            verified: true,
            anchored: true,
          });
          await outsider.command("get_proof", { roomId }, "NOT_IN_ROOM");
          return;
        }
        if (state.phase === "round_over") {
          for (const peer of peers) {
            await peer.command("ready_next", { roomId, revision: view.revision });
            views = await Promise.all(peers.map((p) => p.state()));
          }
          continue;
        }
        const actor = views.findIndex((s) => s.view!.legalActions.length > 0);
        expect(actor).toBeGreaterThanOrEqual(0);
        const actions = views[actor]!.view!.legalActions;
        const action = actions[step % actions.length]!;
        const fields = { roomId, revision: view.revision, action };
        await peers[(actor + 1) % peers.length]!.command("play_action", fields, "ILLEGAL_ACTION");
        await peers[actor]!.command("play_action", fields);
        views = await Promise.all(peers.map((p) => p.state()));
      }
      throw new Error("Match did not finish");
    },
    20_000,
  );

  it("keeps routing scoped to connections and transfers a disconnected lobby host", async () => {
    const first = await connect();
    const second = await connect();
    const stranger = await connect();
    await first.command("create_room", {
      settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
    });
    const initial = await first.state();
    await second.command("join_room", { roomCode: initial.roomCode });
    await first.state();
    const joined = await second.state();
    first.socket.close();
    const reserved = await second.state();
    expect(reserved.disconnected).toEqual([initial.self]);
    expect(reserved.host).toBe(initial.self);
    const after = await second.state();
    expect(after.host).toBe(joined.self);
    expect(after.players).toEqual([joined.self]);
    await stranger.command("sync", { roomId: initial.roomId }, "NOT_IN_ROOM");
    second.socket.close();
    await once(second.socket, "close");
    await pause(1100);
    await stranger.command("join_room", { roomCode: initial.roomCode }, "ROOM_NOT_FOUND");
  });

  it("broadcasts deadline expiry without requiring another client message", async () => {
    await server.shutdown();
    server = createGameServer({ handshakeMs: 250 });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`;
    const host = await connect();
    const peer = await connect();
    await host.command("create_room", {
      settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
    });
    const { roomId, roomCode } = await host.state();
    await peer.command("join_room", { roomCode });
    await host.state();
    await peer.state();
    await host.command("start_match", { roomId });
    expect((await host.state()).clock?.running).toBe(true);
    await peer.state();
    expect(await host.state()).toMatchObject({
      phase: "failed",
      failureReason: "handshake_timeout",
      clock: null,
    });
    expect(await peer.state()).toMatchObject({
      phase: "failed",
      failureReason: "handshake_timeout",
    });
  });

  it("requires a session handshake and rejects invalid or already-active tokens", async () => {
    const owner = await connect();
    const peer = await connect(undefined, undefined, true);
    peer.socket.send(
      JSON.stringify({
        v: 1,
        requestId: "no-session",
        type: "create_room",
        settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
      }),
    );
    expect(await peer.next()).toMatchObject({ type: "error", code: "SESSION_REQUIRED" });
    await peer.command("resume_session", { resumeToken: "0".repeat(64) }, "INVALID_RESUME_TOKEN");
    await peer.command("resume_session", { resumeToken: owner.token }, "SESSION_ACTIVE");
    expect(owner.socket.readyState).toBe(WebSocket.OPEN);
  });

  it("restores the same seat, private view, revision and request receipts", async () => {
    const host = await connect();
    const peer = await connect();
    await host.command("create_room", {
      settings: { mode: "matgo", roundLimit: 3, bonusCards: true },
    });
    const { roomId, roomCode } = await host.state();
    await peer.command("join_room", { roomCode });
    await host.state();
    await peer.state();
    await host.command("start_match", { roomId });
    await host.state();
    await peer.state();
    const contribution = JSON.stringify({
      v: 1,
      requestId: "nonce-once",
      type: "contribute_nonce",
      roomId,
      nonce: "1".repeat(64),
    });
    host.socket.send(contribution);
    expect(await host.next()).toMatchObject({ type: "ack", requestId: "nonce-once" });
    await host.state();
    await peer.state();
    await peer.command("contribute_nonce", { roomId, nonce: "2".repeat(64) });
    const sealed = await host.state();
    await peer.state();
    await host.command("ack_start", { roomId, manifestHash: sealed.manifestHash });
    await host.state();
    await peer.state();
    await peer.command("ack_start", { roomId, manifestHash: sealed.manifestHash });
    const previous = await host.state();
    const beforePeer = await peer.state();
    host.socket.close();
    const disconnected = await peer.state();
    expect(disconnected.disconnected).toEqual([previous.self]);
    expect(disconnected.view).toEqual(beforePeer.view);
    await peer.command(
      "ready_next",
      { roomId, revision: previous.view!.revision },
      "PLAYER_DISCONNECTED",
    );
    const resumed = await connect(undefined, host.token);
    const restored = await resumed.state();
    const afterPeer = await peer.state();
    expect(restored.self).toBe(previous.self);
    expect(restored.view).toEqual(previous.view);
    expect(restored.roomRevision).toBeGreaterThan(previous.roomRevision);
    expect(afterPeer.disconnected).toEqual([]);
    expect(afterPeer.view).toEqual(beforePeer.view);
    resumed.socket.send(contribution);
    expect(await resumed.next()).toMatchObject({ type: "ack", requestId: "nonce-once" });
    expect((await resumed.state()).view).toEqual(previous.view);
    expect(JSON.stringify(restored)).not.toContain(host.token);
    await resumed.command("sync", { roomId });
    expect((await resumed.state()).view).toEqual(previous.view);
  });

  it("expires a reserved seat, rejects the old token, and aborts an unfinished match", async () => {
    const host = await connect();
    const peer = await connect();
    await host.command("create_room", {
      settings: { mode: "matgo", roundLimit: 2, bonusCards: false },
    });
    const { roomId, roomCode } = await host.state();
    await peer.command("join_room", { roomCode });
    await host.state();
    await peer.state();
    await host.command("start_match", { roomId });
    await host.state();
    await peer.state();
    host.socket.close();
    expect((await peer.state()).disconnected).toHaveLength(1);
    const failed = await peer.state();
    expect(failed.phase).toBe("failed");
    expect(failed.failureReason).toBe("disconnect_timeout");
    expect(failed.view).toBeNull();
    const stranger = await connect(undefined, undefined, true);
    await stranger.command("resume_session", { resumeToken: host.token }, "INVALID_RESUME_TOKEN");
    await peer.command("get_proof", { roomId }, "WRONG_PHASE");
    await peer.command("leave_room", { roomId });
    await stranger.command("resume_session", { resumeToken: peer.token }, "SESSION_ACTIVE");
  });

  it.each([
    ["/wrong", "http://localhost:3000", 404],
    ["/ws", "https://untrusted.example", 403],
  ] as const)("rejects forbidden upgrades %s %s", async (path, origin, status) => {
    const socket = new WebSocket(url.replace(/\/ws$/, path), { origin });
    clients.push(socket);
    socket.on("error", () => {});
    const [, response] = await once(socket, "unexpected-response");
    expect(response.statusCode).toBe(status);
    response.resume();
  });

  it("rejects malformed text without dropping the connection", async () => {
    const peer = await connect();
    peer.socket.send("{");
    expect(await peer.next()).toMatchObject({
      type: "error",
      code: "BAD_MESSAGE",
      requestId: null,
    });
    await peer.command("create_room", {
      settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
    });
    expect((await peer.state()).phase).toBe("lobby");
  });

  it.each([
    [Buffer.from("binary"), 1003],
    ["a".repeat(4097), 1009],
  ] as const)("closes unsupported payloads with code %s", async (payload, expected) => {
    const peer = await connect();
    const closed = once(peer.socket, "close");
    peer.socket.send(payload);
    const [code] = await closed;
    expect(code).toBe(expected);
  });

  it("terminates a connection that stops responding to heartbeat pings", async () => {
    await restart({ heartbeatMs: 100 });
    const socket = new WebSocket(url, { autoPong: false });
    clients.push(socket);
    socket.on("error", () => {});
    const closed = once(socket, "close");
    await once(socket, "open");
    const [code] = await closed;
    expect(code).toBe(1006);
  });

  it("shuts down even with live upgraded connections", async () => {
    const peer = await connect();
    const closed = once(peer.socket, "close");
    await server.shutdown();
    await closed;
    expect(peer.socket.readyState).toBe(WebSocket.CLOSED);
  });

  it("keeps a responsive client connected across heartbeat cycles", async () => {
    await restart({ heartbeatMs: 250 });
    const peer = await connect();
    await pause(800);
    expect(peer.socket.readyState).toBe(WebSocket.OPEN);
    await peer.command("create_room", {
      settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
    });
    expect((await peer.state()).phase).toBe("lobby");
  });
});

describe("WebSocket limits and cleanup", () => {
  it("throttles one session before mutation but lets another session proceed", async () => {
    await restart({ messageRate: 1, messageBurst: 3 });
    const peer = await connect();
    const other = await connect();
    await peer.command("create_room", {
      settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
    });
    const room = await peer.state();
    await peer.command("sync", { roomId: room.roomId });
    await peer.state();
    peer.socket.send(
      JSON.stringify({ v: 1, requestId: "limited-leave", type: "leave_room", roomId: room.roomId }),
    );
    expect(await peer.next()).toMatchObject({
      type: "error",
      code: "RATE_LIMITED",
      requestId: null,
    });
    await other.command("join_room", { roomCode: room.roomCode });
    expect((await other.state()).players).toHaveLength(2);
    expect((await peer.state()).players).toHaveLength(2);
    await pause(1100);
    await peer.command("leave_room", { roomId: room.roomId });
    expect((await other.state()).players).toHaveLength(1);
  });

  it("preserves depleted quota across reconnects", async () => {
    await restart({ messageRate: 1, messageBurst: 2 });
    const peer = await connect();
    await peer.command("create_room", {
      settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
    });
    const room = await peer.state();
    const closed = once(peer.socket, "close");
    peer.socket.close();
    await closed;
    const resumed = await connect(undefined, peer.token);
    expect((await resumed.state()).self).toBe(room.self);
    resumed.socket.send(
      JSON.stringify({ v: 1, requestId: "limited-sync", type: "sync", roomId: room.roomId }),
    );
    expect(await resumed.next()).toMatchObject({ type: "error", code: "RATE_LIMITED" });
  });

  it("closes sustained floods with 1008", async () => {
    await restart({ messageRate: 1, messageBurst: 1 });
    const peer = await connect();
    const closed = once(peer.socket, "close");
    for (let i = 0; i < 8; i++) peer.socket.send("{");
    expect((await closed)[0]).toBe(1008);
  });

  it("limits messages across sessions sharing the same peer IP", async () => {
    await restart({ ipMessageRate: 1, ipMessageBurst: 3 });
    const first = await connect();
    const second = await connect();
    await first.command("create_room", {
      settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
    });
    const room = await first.state();
    second.socket.send(
      JSON.stringify({
        v: 1,
        requestId: "limited-join",
        type: "join_room",
        roomCode: room.roomCode,
      }),
    );
    expect(await second.next()).toMatchObject({ type: "error", code: "RATE_LIMITED" });
    await pause(1100);
    await second.command("join_room", { roomCode: room.roomCode });
    expect((await second.state()).players).toHaveLength(2);
  });

  it("caps simultaneous connections per IP and releases the slot on close", async () => {
    await restart({ maxConnectionsPerIp: 1 });
    const first = await connect();
    await rejectedUpgrade(429);
    const closed = once(first.socket, "close");
    first.socket.close();
    await closed;
    const second = await connect();
    expect(second.token).not.toBe(first.token);
  });

  it("limits repeated upgrades even after the preceding socket has closed", async () => {
    await restart({ ipUpgradeRate: 1, ipUpgradeBurst: 1 });
    const first = await connect();
    const closed = once(first.socket, "close");
    first.socket.close();
    await closed;
    await rejectedUpgrade(429);
    await pause(1100);
    expect((await connect()).token).toMatch(/^[a-f0-9]{64}$/);
  });

  it("broadcasts room expiry and revokes idle guest credentials", async () => {
    await restart({ lobbyIdleMs: 250, sessionIdleMs: 400, cleanupIntervalMs: 100 });
    const peer = await connect();
    await peer.command("create_room", {
      settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
    });
    const room = await peer.state();
    expect(await peer.next()).toEqual({
      v: 1,
      type: "room_closed",
      roomId: room.roomId,
      reason: "lobby_idle",
    });
    const closed = once(peer.socket, "close");
    expect((await closed)[0]).toBe(1008);
    const stranger = await connect(undefined, undefined, true);
    await stranger.command("resume_session", { resumeToken: peer.token }, "INVALID_RESUME_TOKEN");
  });
});

it("verifies entry tokens on the transport without exposing account identifiers", async () => {
  const identity = "11111111-1111-4111-8111-111111111111";
  let calls = 0;
  await restart({
    accounts: {
      async verify(token) {
        calls++;
        return token === "valid.account.token" ? identity : null;
      },
      record() {},
    },
  });
  const a = await connect();
  const b = await connect();
  const settings = { mode: "matgo", roundLimit: 1, bonusCards: false };
  await a.command(
    "create_room",
    { settings, accessToken: "fake.account.token" },
    "ACCOUNT_INVALID",
  );
  await a.command("create_room", { settings, accessToken: "valid.account.token" });
  const first = await a.state();
  expect(JSON.stringify(first)).not.toContain(identity);
  await b.command(
    "join_room",
    { roomCode: first.roomCode, accessToken: "valid.account.token" },
    "ACCOUNT_ALREADY_SEATED",
  );
  await b.command("join_room", { roomCode: first.roomCode });
  const joined = await b.state();
  expect(joined.players).toHaveLength(2);
  expect(JSON.stringify(joined)).not.toContain(identity);
  expect(calls).toBe(3);
});

it("automatically expires a queued search and disconnect cleanup does not reserve queue slots", async () => {
  await restart({ reconnectGraceMs: 3000, queueWaitMs: 700 });
  const a = await connect();
  await a.command("join_queue", { mode: "matgo" });
  expect(await a.next()).toMatchObject({ type: "queue_state", mode: "matgo", reason: "waiting" });
  expect(await a.next()).toMatchObject({ type: "queue_state", mode: null, reason: "timeout" });
  expect(server.diagnostics().queuedSessions).toBe(0);
  await a.command("join_queue", { mode: "gostop" });
  await a.next();
  a.socket.close();
  await once(a.socket, "close");
  const deadline = Date.now() + 1000;
  while (server.diagnostics().queuedSessions && Date.now() < deadline) await pause(5);
  expect(server.diagnostics().queuedSessions).toBe(0);
  const resumed = await connect(undefined, a.token);
  await resumed.command("join_queue", { mode: "matgo" });
  expect(await resumed.next()).toMatchObject({ type: "queue_state", mode: "matgo" });
  const b = await connect();
  await b.command("join_queue", { mode: "matgo" });
  const x = await resumed.state(),
    y = await b.state();
  expect(x.roomId).toBe(y.roomId);
  expect(x.phase).toBe("contributing");
});
