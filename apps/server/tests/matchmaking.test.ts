import { verifyFairMatch } from "../src/fairness.ts";
import { describe, expect, it } from "vitest";
import { createRoomController } from "../src/rooms.ts";
import type { Delivery, RoomControllerOptions } from "../src/rooms.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";

function fixture(options: RoomControllerOptions = {}) {
  const c = createRoomController(options);
  let serial = 0;
  function send(
    id: string,
    type: string,
    fields: object = {},
    accountId: string | null = null,
    requestId = `q${++serial}`,
  ) {
    return c.dispatch(id, JSON.stringify({ v: 1, requestId, type, ...fields }), accountId);
  }
  return { c, send, open: () => c.openSession() };
}
function snapshot(deliveries: Delivery[], id: string): RoomSnapshot {
  const message = deliveries.find(
    (d) => d.sessionId === id && d.message.type === "room_state",
  )?.message;
  if (message?.type !== "room_state") throw new Error("Missing room snapshot");
  return message.room;
}
const settings = { mode: "matgo", roundLimit: 3, bonusCards: true };

describe("public matchmaking", () => {
  it("matches each mode independently and keeps private rooms isolated", () => {
    const { c, send, open } = fixture();
    const [a, b, g1, g2, g3, privateHost, outsider] = Array.from({ length: 7 }, open);
    const privateRoom = snapshot(send(privateHost!, "create_room", { settings }), privateHost!);
    expect(privateRoom.matchmade).toBe(false);
    expect(send(a!, "join_queue", { mode: "matgo" })[1]?.message).toMatchObject({
      type: "queue_state",
      mode: "matgo",
    });
    expect(send(g1!, "join_queue", { mode: "gostop" })[1]?.message).toMatchObject({
      type: "queue_state",
      mode: "gostop",
    });
    expect(send(g2!, "join_queue", { mode: "gostop" })[1]?.message).toMatchObject({
      type: "queue_state",
      mode: "gostop",
    });
    expect(c.diagnostics().queuedSessions).toBe(3);
    const matgo = send(b!, "join_queue", { mode: "matgo" });
    const aRoom = snapshot(matgo, a!),
      bRoom = snapshot(matgo, b!);
    expect(aRoom.roomId).toBe(bRoom.roomId);
    expect(aRoom.settings).toEqual({ mode: "matgo", roundLimit: 1, bonusCards: false });
    expect(aRoom).toMatchObject({ matchmade: true, phase: "contributing", view: null });
    expect(aRoom.players).toHaveLength(2);
    expect(aRoom.commitment).not.toBeNull();
    expect(matgo.every((d) => [a, b].includes(d.sessionId))).toBe(true);
    expect(c.diagnostics().queuedSessions).toBe(2);
    const go = send(g3!, "join_queue", { mode: "gostop" });
    const goRoom = snapshot(go, g1!);
    expect(goRoom.players).toHaveLength(3);
    expect(goRoom.roomId).not.toBe(aRoom.roomId);
    expect(goRoom.roomId).not.toBe(privateRoom.roomId);
    expect(go.every((d) => [g1, g2, g3].includes(d.sessionId))).toBe(true);
    expect(c.diagnostics().queuedSessions).toBe(0);
    expect(send(outsider!, "join_room", { roomCode: aRoom.roomCode })[0]?.message).toMatchObject({
      type: "error",
      code: "WRONG_PHASE",
    });
    const privateJoin = send(outsider!, "join_room", { roomCode: privateRoom.roomCode });
    expect(snapshot(privateJoin, outsider!).settings).toEqual(settings);
    expect(snapshot(privateJoin, privateHost!).phase).toBe("lobby");
  });
  it("cancels, rejects conflicting room entries, and safely handles duplicate or late cancellation", () => {
    const { c, send, open } = fixture();
    const a = open(),
      b = open();
    const first = send(a, "join_queue", { mode: "matgo" }, null, "once");
    expect(first[1]?.message).toMatchObject({ type: "queue_state", mode: "matgo" });
    expect(send(a, "join_queue", { mode: "matgo" }, null, "once")).toEqual(first);
    expect(send(a, "join_queue", { mode: "gostop" }, null, "once")[0]?.message).toMatchObject({
      type: "error",
      code: "REQUEST_ID_REUSED",
    });
    expect(send(a, "join_queue", { mode: "gostop" })[0]?.message).toMatchObject({
      type: "error",
      code: "ALREADY_QUEUED",
    });
    expect(send(a, "create_room", { settings })[0]?.message).toMatchObject({
      type: "error",
      code: "ALREADY_QUEUED",
    });
    expect(send(a, "join_room", { roomCode: "ABCDEF" })[0]?.message).toMatchObject({
      type: "error",
      code: "ALREADY_QUEUED",
    });
    expect(send(a, "leave_queue")[1]?.message).toMatchObject({
      type: "queue_state",
      mode: null,
      reason: "cancelled",
    });
    expect(c.diagnostics().queuedSessions).toBe(0);
    expect(send(a, "leave_queue")[1]?.message).toMatchObject({ type: "queue_state", mode: null });
    send(b, "join_queue", { mode: "matgo" });
    const matched = send(a, "join_queue", { mode: "matgo" });
    const room = snapshot(matched, a);
    const late = send(b, "leave_queue");
    expect(late[0]?.message.type).toBe("ack");
    expect(snapshot(late, b).roomId).toBe(room.roomId);
    expect(c.sessionRoom(b)).toBe(room.roomId);
    expect(send(a, "join_queue", { mode: "gostop" })[0]?.message).toMatchObject({
      type: "error",
      code: "ALREADY_IN_ROOM",
    });
  });
  it("removes queue entries on disconnect and expires searches without consuming the session", () => {
    let time = 0;
    const { c, send, open } = fixture({ now: () => time, queueWaitMs: 500, sessionIdleMs: 100 });
    const a = open(),
      b = open();
    send(a, "join_queue", { mode: "matgo" });
    expect(c.nextDeadline()).toBe(500);
    time = 200;
    expect(c.expireIdleSessions()).toEqual([b]);
    c.disconnectSession(a);
    expect(c.diagnostics().queuedSessions).toBe(0);
    c.resumeSession(a);
    const d = open();
    send(d, "join_queue", { mode: "matgo" });
    expect(c.sessionRoom(a)).toBeNull();
    expect(c.diagnostics().queuedSessions).toBe(1);
    time = 700;
    const expired = c.expireDeadlines();
    expect(expired).toEqual([
      { sessionId: d, message: { v: 1, type: "queue_state", mode: null, reason: "timeout" } },
    ]);
    expect(c.diagnostics().queuedSessions).toBe(0);
    expect(c.expireIdleSessions()).not.toContain(d);
    expect(c.nextDeadline()).toBeNull();
    expect(send(d, "create_room", { settings })[0]?.message.type).toBe("ack");
  });
  it("rejects duplicate accounts and retains the verified identity only for the resulting seat", () => {
    const rows: unknown[] = [];
    const { c, send, open } = fixture({ recordResults: (result) => rows.push(...result) });
    const a = open(),
      b = open(),
      d = open();
    const account = "11111111-1111-4111-8111-111111111111";
    expect(
      send(a, "join_queue", { mode: "matgo", accessToken: "a.b.c" })[0]?.message,
    ).toMatchObject({ type: "error", code: "ACCOUNT_INVALID" });
    send(a, "join_queue", { mode: "matgo" }, account);
    expect(send(b, "join_queue", { mode: "gostop" }, account)[0]?.message).toMatchObject({
      type: "error",
      code: "ACCOUNT_ALREADY_QUEUED",
    });
    const paired = send(d, "join_queue", { mode: "matgo" });
    const room = snapshot(paired, a);
    expect(JSON.stringify(paired)).not.toContain(account);
    const { roomId } = room;
    send(a, "contribute_nonce", { roomId, nonce: "a".repeat(64) });
    const sealed = snapshot(send(d, "contribute_nonce", { roomId, nonce: "b".repeat(64) }), a);
    send(a, "ack_start", { roomId, manifestHash: sealed.manifestHash });
    const playing = snapshot(
      send(d, "ack_start", { roomId, manifestHash: sealed.manifestHash }),
      a,
    );
    if (playing.phase === "playing")
      send(a, "forfeit_match", { roomId, revision: playing.view!.revision });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ match_id: roomId, player_id: account });
    expect(c.diagnostics().queuedSessions).toBe(0);
  });
  it("does not deliver a stale timeout over a new search started at the same deadline", () => {
    let time = 0;
    const { c, send, open } = fixture({ now: () => time, queueWaitMs: 100 });
    const a = open();
    send(a, "join_queue", { mode: "matgo" });
    time = 100;
    const response = send(a, "join_queue", { mode: "gostop" });
    expect(response).toHaveLength(2);
    expect(response[1]?.message).toMatchObject({
      type: "queue_state",
      mode: "gostop",
      reason: "waiting",
    });
    expect(c.nextDeadline()).toBe(200);
  });
});

describe("opt-in bot tables", () => {
  it("discards solo practice and frees its seat and deadline immediately", () => {
    const history: unknown[] = [];
    const { c, send, open } = fixture({ recordResults: (rows) => history.push(rows) });
    const a = open();
    const { roomId } = snapshot(send(a, "start_practice", { settings }), a);
    const sealed = snapshot(send(a, "contribute_nonce", { roomId, nonce: "01".repeat(32) }), a);
    const started = snapshot(
      send(a, "ack_start", { roomId, manifestHash: sealed.manifestHash }),
      a,
    );
    if (started.phase === "round_over") {
      expect(started.view?.round.result?.reason).toBe("opening_quads");
    } else {
      expect(started.phase).toBe("playing");
    }
    expect(c.nextDeadline()).not.toBeNull();
    expect(send(a, "leave_room", { roomId })[0]?.message.type).toBe("ack");
    expect(c.diagnostics().rooms).toBe(0);
    expect(c.nextDeadline()).toBeNull();
    expect(history).toEqual([]);
    expect(snapshot(send(a, "start_practice", { settings }), a).roomId).not.toBe(roomId);
  });
  it.each(["matgo", "gostop"] as const)(
    "plays %s through two rounds with private hands, pauses and a replayable proof",
    (mode) => {
      let time = 0;
      const history: unknown[] = [];
      const { c, send, open } = fixture({
        now: () => time,
        recordResults: (rows) => history.push(rows),
      });
      const a = open(),
        outsider = open();
      const cupRule = mode === "matgo" ? "animal" : "double_pi";
      const start = { settings: { mode, roundLimit: 2, bonusCards: true, cupRule } };
      const first = snapshot(send(a, "start_practice", start, null, "once"), a);
      const { roomId } = first;
      expect(first.botPlayers).toHaveLength(mode === "matgo" ? 1 : 2);
      expect(first.players).toEqual([first.self, ...first.botPlayers!]);
      expect(first.contributed).toEqual(first.botPlayers);
      expect(snapshot(send(a, "start_practice", start, null, "once"), a)).toEqual(first);
      expect(send(outsider, "join_room", { roomCode: first.roomCode })[0]?.message).toMatchObject({
        code: "WRONG_PHASE",
      });
      expect(send(outsider, "sync", { roomId })[0]?.message).toMatchObject({ code: "NOT_IN_ROOM" });
      const sealed = snapshot(send(a, "contribute_nonce", { roomId, nonce: "01".repeat(32) }), a);
      expect(sealed.acknowledged).toEqual(first.botPlayers);
      expect(sealed.manifest?.options.cupRule).toBe(cupRule);
      let room = snapshot(send(a, "ack_start", { roomId, manifestHash: sealed.manifestHash }), a);
      let paused = false;
      for (let i = 0; i < 150 && room.phase !== "finished"; i++) {
        const { revision, round, legalActions } = room.view!;
        expect(round.cupRule).toBe(cupRule);
        expect(round).not.toHaveProperty("deck");
        expect(round.players.every((p) => !("hand" in p))).toBe(true);
        if (room.phase === "round_over") {
          expect(room.readyNext).toEqual(room.botPlayers);
          room = snapshot(send(a, "ready_next", { roomId, revision }), a);
        } else if (round.currentPlayer === room.self) {
          room = snapshot(
            send(a, "play_action", {
              roomId,
              revision,
              action: legalActions.find((x) => x.type === "stop") ?? legalActions[0],
            }),
            a,
          );
        } else {
          expect(legalActions).toEqual([]);
          expect(c.nextDeadline()).toBe(time + 1_550);
          expect(
            send(a, "play_action", { roomId, revision, action: { type: "stop" } })[0]?.message,
          ).toMatchObject({ code: "ILLEGAL_ACTION" });
          if (!paused) {
            time += 50;
            c.disconnectSession(a);
            expect(c.nextDeadline()).toBeNull();
            time += 10000;
            expect(c.expireDeadlines()).toEqual([]);
            expect(snapshot(c.resumeSession(a), a).view?.revision).toBe(revision);
            paused = true;
          }
          time = c.nextDeadline()! - 1;
          expect(c.expireDeadlines()).toEqual([]);
          time++;
          const events = c.expireDeadlines();
          expect(events.map((e) => e.sessionId)).toEqual([a]);
          room = snapshot(events, a);
          expect(room.view!.revision).toBe(revision + 1);
        }
      }
      expect(room.phase).toBe("finished");
      const proof = send(a, "get_proof", { roomId })[1]!.message;
      if (proof.type !== "match_proof") throw new Error("Missing practice proof");
      expect(verifyFairMatch(proof.proof, sealed.manifest)).toMatchObject({
        verified: true,
        anchored: true,
        rounds: 2,
      });
      expect(history).toEqual([]);
      send(a, "leave_room", { roomId });
      expect(c.nextDeadline()).toBeNull();
      expect(c.diagnostics().rooms).toBe(0);
    },
  );
  it("only the host can fill the third seat, and bot results stay out of account history", () => {
    const history: unknown[] = [];
    const { send, open } = fixture({ recordResults: (rows) => history.push(rows) });
    const a = open(),
      b = open();
    const { roomCode, roomId } = snapshot(
      send(a, "create_room", { settings: { ...settings, mode: "gostop" } }, "acct-a"),
      a,
    );
    expect(send(a, "start_with_bot", { roomId })[0]?.message).toMatchObject({
      code: "WRONG_PHASE",
    });
    send(b, "join_room", { roomCode }, "acct-b");
    expect(send(b, "start_with_bot", { roomId })[0]?.message).toMatchObject({ code: "NOT_HOST" });
    const deals = send(a, "start_with_bot", { roomId });
    expect(snapshot(deals, b).botPlayers).toHaveLength(1);
    send(a, "contribute_nonce", { roomId, nonce: "01".repeat(32) });
    const { manifestHash } = snapshot(
      send(b, "contribute_nonce", { roomId, nonce: "02".repeat(32) }),
      a,
    );
    send(a, "ack_start", { roomId, manifestHash });
    const started = send(b, "ack_start", { roomId, manifestHash });
    const room = snapshot(started, a);
    expect(snapshot(started, b).view!.round.hand).not.toEqual(room.view!.round.hand);
    expect(send(a, "leave_room", { roomId })[0]?.message).toMatchObject({ code: "WRONG_PHASE" });
    expect(
      snapshot(send(a, "forfeit_match", { roomId, revision: room.view!.revision }), b).phase,
    ).toBe("forfeited");
    expect(history).toEqual([]);
  });
  it("rejects queue conflicts, forged seats and tokens on practice requests", () => {
    const { open, send } = fixture();
    const a = open();
    for (const extra of [{ botPlayers: ["a"] }, { accessToken: "a.b.c" }, { player: "b" }]) {
      expect(send(a, "start_practice", { settings, ...extra })[0]?.message).toMatchObject({
        type: "error",
      });
    }
    send(a, "join_queue", { mode: "matgo" });
    expect(send(a, "start_practice", { settings })[0]?.message).toMatchObject({
      code: "ALREADY_QUEUED",
    });
  });
});
