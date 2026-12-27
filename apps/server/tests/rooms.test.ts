import { describe, expect, it } from "vitest";
import type { RoomSnapshot, ServerMessage } from "../../../packages/protocol/src/index.ts";
import { observeView, verifyFairMatch } from "../src/fairness.ts";
import type { ViewObservation } from "../src/fairness.ts";
import { createRoomController } from "../src/rooms.ts";
import type { Delivery, RoomControllerOptions } from "../src/rooms.ts";

function fixture(mode: "matgo" | "gostop" = "matgo", options: RoomControllerOptions = {}) {
  const controller = createRoomController(options);
  const sessions = Array.from({ length: mode === "matgo" ? 2 : 3 }, () => controller.openSession());
  const outsider = controller.openSession();
  let request = 0;
  function send(id: string, type: string, fields: object = {}, requestId = `r${++request}`) {
    return controller.dispatch(id, JSON.stringify({ v: 1, requestId, type, ...fields }));
  }
  const host = sessions[0]!;
  const initial = snap(
    send(host, "create_room", { settings: { mode, roundLimit: 3, bonusCards: true } }),
    host,
  );
  const roomId = initial.roomId;
  function command(id: string, type: string, fields: object = {}, requestId?: string) {
    return send(
      id,
      type,
      { ...(type === "join_room" ? { roomCode: initial.roomCode } : { roomId }), ...fields },
      requestId,
    );
  }
  function sync(id: string) {
    return snap(command(id, "sync"), id);
  }
  function join() {
    for (const id of sessions.slice(1)) ok(command(id, "join_room"));
  }
  function seal() {
    join();
    ok(command(host, "start_match"));
    for (const [index, id] of sessions.entries()) {
      ok(command(id, "contribute_nonce", { nonce: String(index + 1).repeat(64) }));
    }
    return sync(host);
  }
  function start() {
    const sealed = seal();
    for (const id of sessions) ok(command(id, "ack_start", { manifestHash: sealed.manifestHash }));
    return sealed;
  }
  return {
    controller,
    sessions,
    outsider,
    host,
    initial,
    roomId,
    send,
    command,
    sync,
    join,
    seal,
    start,
  };
}
function snap(deliveries: Delivery[], id: string): RoomSnapshot {
  const delivery = deliveries.find((d) => d.sessionId === id && d.message.type === "room_state");
  if (!delivery || delivery.message.type !== "room_state") throw new Error("Missing snapshot");
  return delivery.message.room;
}
function ok(deliveries: Delivery[]) {
  expect(deliveries[0]?.message.type).toBe("ack");
}
function rejected(deliveries: Delivery[], code: string) {
  expect(deliveries[0]?.message).toMatchObject({ type: "error", code });
  expect(deliveries).toHaveLength(1);
}

describe("authoritative rooms", () => {
  it("enforces membership, capacity and lobby permissions", () => {
    const f = fixture();
    rejected(f.controller.dispatch("unknown", "{}"), "UNKNOWN_SESSION");
    rejected(f.controller.dispatch(f.host, "{}"), "BAD_MESSAGE");
    rejected(f.command(f.outsider, "sync"), "NOT_IN_ROOM");
    rejected(f.command(f.host, "start_match"), "WRONG_PHASE");
    f.join();
    rejected(f.command(f.outsider, "join_room"), "ROOM_FULL");
    rejected(f.command(f.sessions[1]!, "start_match"), "NOT_HOST");
    const left = f.command(f.host, "leave_room");
    ok(left);
    expect(snap(left, f.sessions[1]!).host).toBe(f.sync(f.sessions[1]!).self);
    ok(f.command(f.sessions[1]!, "leave_room"));
    rejected(f.command(f.outsider, "join_room"), "ROOM_NOT_FOUND");
  });
  it("isolates concurrent rooms and their deliveries", () => {
    const f = fixture();
    const separate = snap(
      f.send(f.outsider, "create_room", {
        settings: { mode: "gostop", roundLimit: 1, bonusCards: false },
      }),
      f.outsider,
    );
    expect(f.initial.roomCode).toMatch(/^[A-Z]{6}$/);
    expect(separate.roomCode).not.toBe(f.initial.roomCode);
    expect(f.initial.roomId).not.toBe(f.initial.roomCode);
    const joined = f.command(f.sessions[1]!, "join_room", {
      roomCode: f.initial.roomCode.toLowerCase(),
    });
    ok(joined);
    expect(joined.every((d) => d.sessionId !== f.outsider)).toBe(true);
    rejected(f.command(f.outsider, "sync"), "NOT_IN_ROOM");
    rejected(f.send(f.host, "sync", { roomId: separate.roomId }), "NOT_IN_ROOM");
    expect(snap(f.send(f.outsider, "sync", { roomId: separate.roomId }), f.outsider)).toEqual(
      separate,
    );
  });
  it("makes request retries idempotent and rejects conflicting IDs", () => {
    const f = fixture();
    const first = f.command(f.sessions[1]!, "join_room", {}, "join-once");
    ok(first);
    const revision = snap(first, f.host).roomRevision;
    const duplicate = f.command(f.sessions[1]!, "join_room", {}, "join-once");
    ok(duplicate);
    expect(duplicate.every((d) => d.sessionId === f.sessions[1])).toBe(true);
    expect(snap(duplicate, f.sessions[1]!).roomRevision).toBe(revision);
    rejected(f.command(f.sessions[1]!, "leave_room", {}, "join-once"), "REQUEST_ID_REUSED");
    expect(f.sync(f.host).players).toHaveLength(2);
  });
  it("requires all nonce contributions and manifest acknowledgements before dealing", () => {
    const f = fixture();
    f.join();
    ok(f.command(f.host, "start_match"));
    const committed = f.sync(f.host);
    expect(committed.phase).toBe("contributing");
    expect(committed.commitment?.serverCommitment).toMatch(/^[a-f0-9]{64}$/);
    expect(committed.view).toBeNull();
    rejected(f.command(f.host, "get_proof"), "WRONG_PHASE");
    ok(f.command(f.host, "contribute_nonce", { nonce: "a".repeat(64) }));
    rejected(
      f.command(f.host, "contribute_nonce", { nonce: "b".repeat(64) }),
      "DUPLICATE_CONTRIBUTION",
    );
    rejected(f.command(f.host, "ack_start", { manifestHash: "a".repeat(64) }), "WRONG_PHASE");
    ok(f.command(f.sessions[1]!, "contribute_nonce", { nonce: "b".repeat(64) }));
    const sealed = f.sync(f.host);
    expect(sealed.phase).toBe("awaiting_start_ack");
    expect(sealed.manifest?.contributions).toHaveLength(2);
    expect(sealed.manifest?.serverCommitment).toBe(committed.commitment?.serverCommitment);
    expect(JSON.stringify(sealed)).not.toContain("serverSeed");
    rejected(f.command(f.host, "ack_start", { manifestHash: "0".repeat(64) }), "MANIFEST_MISMATCH");
    ok(f.command(f.host, "ack_start", { manifestHash: sealed.manifestHash }));
    expect(f.sync(f.host).view).toBeNull();
    ok(f.command(f.sessions[1]!, "ack_start", { manifestHash: sealed.manifestHash }));
    expect(f.sync(f.host).view).not.toBeNull();
  });
  it.each(["matgo", "gostop"] as const)("completes and audits a three-round %s match", (mode) => {
    let time = 0;
    const f = fixture(mode, { now: () => time, terminalRetentionMs: 3000 });
    const sealed = f.start();
    const observations: ViewObservation[] = [];
    const seen = new Set<string>();
    let checkedAction = false;
    let completed = false;
    for (let step = 0; step < 1000; step++) {
      const views = f.sessions.map(f.sync);
      const current = views[0]!;
      const match = current.view!;
      for (const [i, own] of views.entries()) {
        const view = own.view!;
        const key = `${own.self}:${view.revision}`;
        if (!seen.has(key)) {
          observations.push(observeView(own.self, view));
          seen.add(key);
        }
        const wire = JSON.stringify(own);
        expect(wire).not.toContain('"serverSeed"');
        expect(wire).not.toContain('"deck"');
        for (const id of f.sessions) expect(wire).not.toContain(id);
        expect(view.round.players.every((p) => !("hand" in p))).toBe(true);
        const revealed = new Set(view.round.abilities.flatMap((ability) => ability.revealed));
        for (const other of views.filter((_, j) => i !== j)) {
          for (const card of other.view!.round.hand) {
            if (!revealed.has(card)) expect(wire).not.toContain(JSON.stringify(card));
          }
        }
      }
      if (current.phase === "finished") {
        expect(match.roundNumber).toBe(3);
        const result = f.command(f.host, "get_proof");
        ok(result);
        expect(result.every((d) => d.sessionId === f.host)).toBe(true);
        const proof = result.find((d) => d.message.type === "match_proof")!.message as Extract<
          ServerMessage,
          { type: "match_proof" }
        >;
        expect(verifyFairMatch(proof.proof, sealed.manifest, observations)).toMatchObject({
          verified: true,
          anchored: true,
          observationsVerified: observations.length,
        });
        rejected(f.command(f.outsider, "get_proof"), "NOT_IN_ROOM");
        ok(f.command(f.host, "get_proof"));
        rejected(f.command(f.host, "get_proof"), "RATE_LIMITED");
        time += 1000;
        ok(f.command(f.host, "get_proof"));
        time += 2000;
        expect(f.controller.expireDeadlines().map((d) => d.message)).toEqual(
          f.sessions.map(() => ({
            v: 1,
            type: "room_closed",
            roomId: f.roomId,
            reason: "terminal_retention",
          })),
        );
        rejected(f.command(f.host, "get_proof"), "ROOM_NOT_FOUND");
        completed = true;
        break;
      }
      if (current.phase === "round_over") {
        for (const [i, id] of f.sessions.entries()) {
          ok(f.command(id, "ready_next", { revision: match.revision }));
          if (i < f.sessions.length - 1) expect(f.sync(id).view!.revision).toBe(match.revision);
        }
        continue;
      }
      expect(current.phase).toBe("playing");
      const actorIndex = views.findIndex((s) => s.view!.legalActions.length > 0);
      expect(actorIndex).toBeGreaterThanOrEqual(0);
      const actor = f.sessions[actorIndex]!;
      const action =
        views[actorIndex]!.view!.legalActions[step % views[actorIndex]!.view!.legalActions.length]!;
      const payload = { revision: match.revision, action };
      rejected(
        f.command(f.sessions[(actorIndex + 1) % f.sessions.length]!, "play_action", payload),
        "ILLEGAL_ACTION",
      );
      rejected(
        f.command(actor, "play_action", { ...payload, revision: match.revision + 1 }),
        "STALE_REVISION",
      );
      const requestId = `play-${step}`;
      const result = f.command(actor, "play_action", payload, requestId);
      ok(result);
      expect(result.filter((d) => d.message.type === "room_state")).toHaveLength(f.sessions.length);
      const next = snap(result, actor);
      expect(next.view!.revision).toBeGreaterThan(match.revision);
      const duplicate = f.command(actor, "play_action", payload, requestId);
      ok(duplicate);
      expect(duplicate.every((d) => d.sessionId === actor)).toBe(true);
      expect(snap(duplicate, actor).view!.revision).toBe(next.view!.revision);
      checkedAction = true;
    }
    expect(completed).toBe(true);
    expect(checkedAction).toBe(true);
  });
});

function timedFixture(mode: "matgo" | "gostop" = "matgo") {
  let time = 0;
  const f = fixture(mode, { now: () => time, turnMs: 1000, handshakeMs: 2000, readyMs: 3000 });
  return {
    ...f,
    advanceTime(ms: number) {
      time += ms;
    },
  };
}
function playing(f: ReturnType<typeof timedFixture>) {
  f.start();
  for (let attempt = 0; attempt < 2 && f.sync(f.host).phase === "round_over"; attempt++) {
    const revision = f.sync(f.host).view!.revision;
    for (const id of f.sessions) ok(f.command(id, "ready_next", { revision }));
  }
  const state = f.sync(f.host);
  expect(state.phase).toBe("playing");
  const actor = f.sessions.find((id) => f.sync(id).view!.legalActions.length > 0)!;
  const action = f.sync(actor).view!.legalActions[0]!;
  return { state, actor, action };
}

describe("authoritative deadlines and forfeits", () => {
  it("uses one shared handshake deadline without resetting after partial contributions", () => {
    const f = timedFixture();
    f.join();
    ok(f.command(f.host, "start_match"));
    expect(f.sync(f.host).clock).toMatchObject({
      kind: "contributing",
      remainingMs: 2000,
      running: true,
    });
    f.advanceTime(1000);
    ok(f.command(f.host, "contribute_nonce", { nonce: "1".repeat(64) }));
    expect(f.sync(f.host).clock).toMatchObject({
      remainingMs: 1000,
      pendingPlayers: [f.sync(f.sessions[1]!).self],
    });
    f.advanceTime(1000);
    const updates = f.controller.expireDeadlines();
    expect(snap(updates, f.host)).toMatchObject({
      phase: "failed",
      failureReason: "handshake_timeout",
      forfeit: null,
      clock: null,
    });
    expect(f.controller.nextDeadline()).toBe(302000);
    expect(f.controller.expireDeadlines()).toEqual([]);
    rejected(f.command(f.host, "get_proof"), "WRONG_PHASE");
  });

  it("starts a new acknowledgement deadline, then rejects a late acknowledgement even before the timer callback", () => {
    const f = timedFixture();
    f.join();
    ok(f.command(f.host, "start_match"));
    f.advanceTime(1900);
    for (const [i, id] of f.sessions.entries())
      ok(f.command(id, "contribute_nonce", { nonce: String(i + 1).repeat(64) }));
    const sealed = f.sync(f.host);
    expect(sealed.clock).toMatchObject({ kind: "awaiting_start_ack", remainingMs: 2000 });
    f.advanceTime(2000);
    const response = f.command(f.host, "ack_start", { manifestHash: sealed.manifestHash });
    expect(response[0]?.message).toMatchObject({ type: "error", code: "WRONG_PHASE" });
    expect(snap(response, f.host)).toMatchObject({
      phase: "failed",
      failureReason: "handshake_timeout",
    });
  });

  it.each(["matgo", "gostop"] as const)(
    "forfeits only the current %s actor at the exact deadline",
    (mode) => {
      const f = timedFixture(mode);
      const { state, actor, action } = playing(f);
      const player = f.sync(actor).self;
      expect(state.clock).toMatchObject({ pendingPlayers: [player], remainingMs: 1000 });
      f.advanceTime(999);
      rejected(
        f.command(actor, "play_action", { revision: state.view!.revision + 1, action }),
        "STALE_REVISION",
      );
      expect(f.sync(actor).clock?.remainingMs).toBe(1);
      f.advanceTime(1);
      const response = f.command(actor, "play_action", { revision: state.view!.revision, action });
      expect(response[0]?.message).toMatchObject({ type: "error", code: "WRONG_PHASE" });
      expect(snap(response, actor)).toMatchObject({
        phase: "forfeited",
        clock: null,
        view: null,
        forfeit: {
          reason: "turn_timeout",
          forfeited: [player],
          winners: state.players.filter((p) => p !== player),
          matchRevision: state.view!.revision,
        },
      });
      rejected(f.command(actor, "get_proof"), "WRONG_PHASE");
      expect(f.controller.expireDeadlines()).toEqual([]);
    },
  );

  it("pauses and resumes the same deadline without granting extra time", () => {
    const f = timedFixture();
    const { state, actor, action } = playing(f);
    f.advanceTime(600);
    const other = f.sessions.find((id) => id !== actor)!;
    expect(snap(f.controller.disconnectSession(other), actor).clock).toMatchObject({
      running: false,
      remainingMs: 400,
    });
    f.advanceTime(10_000);
    expect(f.controller.expireDeadlines()).toEqual([]);
    rejected(
      f.command(actor, "play_action", { revision: state.view!.revision, action }),
      "PLAYER_DISCONNECTED",
    );
    expect(snap(f.controller.resumeSession(other), actor).clock).toMatchObject({
      running: true,
      remainingMs: 400,
    });
    f.advanceTime(399);
    const result = f.command(
      actor,
      "play_action",
      { revision: state.view!.revision, action },
      "on-time",
    );
    ok(result);
    const next = snap(result, actor);
    expect(next.view!.revision).toBeGreaterThan(state.view!.revision);
    if (next.phase === "playing") expect(next.clock?.remainingMs).toBe(1000);
    f.advanceTime(250);
    const duplicate = f.command(
      actor,
      "play_action",
      { revision: state.view!.revision, action },
      "on-time",
    );
    ok(duplicate);
    expect(snap(duplicate, actor).clock?.remainingMs).toBe(
      (next.phase === "playing" ? 1000 : 3000) - 250,
    );
  });

  it("allows explicit resignation by a member but rejects stale or outsider commands", () => {
    const f = timedFixture("gostop");
    const { state, actor } = playing(f);
    const player = f.sync(actor).self;
    const payload = { revision: state.view!.revision };
    rejected(f.command(f.outsider, "forfeit_match", payload), "NOT_IN_ROOM");
    rejected(
      f.command(actor, "forfeit_match", { revision: payload.revision + 1 }),
      "STALE_REVISION",
    );
    const result = f.command(actor, "forfeit_match", payload, "resign");
    ok(result);
    const ended = snap(result, actor);
    expect(ended.forfeit).toEqual({
      reason: "resignation",
      forfeited: [player],
      winners: state.players.filter((p) => p !== player),
      matchRevision: payload.revision,
    });
    ok(f.command(actor, "forfeit_match", payload, "resign"));
    rejected(f.command(actor, "forfeit_match", payload), "WRONG_PHASE");
    ok(f.command(actor, "leave_room"));
  });

  it("forfeits a single expired disconnect during a started match", () => {
    const f = timedFixture("gostop");
    const { state, actor } = playing(f);
    const player = f.sync(actor).self;
    const other = f.sessions.find((id) => id !== actor)!;
    f.controller.disconnectSession(actor);
    const outcome = snap(f.controller.expireSession(actor), other);
    expect(outcome).toMatchObject({
      phase: "forfeited",
      forfeit: {
        reason: "disconnect_timeout",
        forfeited: [player],
        winners: state.players.filter((p) => p !== player),
      },
    });
  });

  it("forfeits unready seats without resetting the shared inter-round clock", () => {
    const f = timedFixture();
    f.start();
    for (let step = 0; step < 200 && f.sync(f.host).phase === "playing"; step++) {
      const actor = f.sessions.find((id) => f.sync(id).view!.legalActions.length > 0)!;
      const view = f.sync(actor).view!;
      ok(
        f.command(actor, "play_action", { revision: view.revision, action: view.legalActions[0]! }),
      );
    }
    const state = f.sync(f.host);
    expect(state.phase).toBe("round_over");
    f.advanceTime(2000);
    ok(f.command(f.host, "ready_next", { revision: state.view!.revision }));
    expect(f.sync(f.host).clock?.remainingMs).toBe(1000);
    f.advanceTime(1000);
    const expired = snap(f.controller.expireDeadlines(), f.host);
    expect(expired.forfeit).toMatchObject({
      reason: "ready_timeout",
      forfeited: [f.sync(f.sessions[1]!).self],
      winners: [state.self],
    });
  });
});

describe("resource retention", () => {
  it("expires idle lobbies without treating sync or repeated requests as activity", () => {
    let time = 0;
    const f = fixture("matgo", { now: () => time, lobbyIdleMs: 1000, sessionIdleMs: 1000 });
    time = 500;
    f.sync(f.host);
    const joined = f.command(f.sessions[1]!, "join_room", {}, "join");
    ok(joined);
    expect(f.controller.nextDeadline()).toBe(1500);
    time = 1400;
    ok(f.command(f.sessions[1]!, "join_room", {}, "join"));
    f.sync(f.host);
    expect(f.controller.nextDeadline()).toBe(1500);
    time = 1500;
    expect(f.controller.expireDeadlines().map((d) => d.message)).toEqual(
      f.sessions.map(() => ({ v: 1, type: "room_closed", roomId: f.roomId, reason: "lobby_idle" })),
    );
    expect(f.controller.nextDeadline()).toBeNull();
    rejected(f.command(f.host, "sync"), "ROOM_NOT_FOUND");
    rejected(f.command(f.outsider, "join_room"), "ROOM_NOT_FOUND");
    expect(f.controller.expireIdleSessions()).toEqual([f.outsider]);
    time = 2499;
    expect(f.controller.expireIdleSessions()).toEqual([]);
    time = 2500;
    expect(f.controller.expireIdleSessions()).toEqual(f.sessions);
    rejected(f.command(f.host, "sync"), "UNKNOWN_SESSION");
  });

  it("does not expire running matches by lobby or guest retention", () => {
    let time = 0;
    const f = fixture("matgo", {
      now: () => time,
      lobbyIdleMs: 100,
      sessionIdleMs: 100,
      handshakeMs: 2000,
    });
    f.join();
    ok(f.command(f.host, "start_match"));
    time = 1000;
    expect(f.controller.expireDeadlines()).toEqual([]);
    expect(f.controller.expireIdleSessions()).toEqual([f.outsider]);
    expect(f.sync(f.host).phase).toBe("contributing");
  });

  it("does not revive expired lobbies on reconnect, and preserves disconnected idle sessions until grace expiry", () => {
    let time = 0;
    const f = fixture("matgo", { now: () => time, lobbyIdleMs: 1000, sessionIdleMs: 100 });
    f.controller.disconnectSession(f.host);
    time = 1000;
    expect(f.controller.expireDeadlines()).toEqual([]);
    expect(f.controller.expireIdleSessions()).not.toContain(f.host);
    expect(f.controller.resumeSession(f.host)).toEqual([]);
    expect(f.controller.sessionRoom(f.host)).toBeNull();
    const newRoom = f.send(f.host, "create_room", {
      settings: { mode: "matgo", roundLimit: 1, bonusCards: false },
    });
    ok(newRoom);
    expect(snap(newRoom, f.host).roomId).not.toBe(f.roomId);
  });
});
