import { randomUUID, randomBytes, randomInt } from "node:crypto";
import { decodeClientMessage, PROTOCOL_VERSION } from "../../../packages/protocol/src/index.ts";
import type {
  ClientMessage,
  DecisionClock,
  ForfeitOutcome,
  ErrorCode,
  RoomPhase,
  RoomSettings,
  RoomSnapshot,
  ServerMessage,
  StartManifest,
} from "../../../packages/protocol/src/index.ts";
import { createFairMatch, fingerprintStartManifest } from "./fairness.ts";
import { positiveLimit, TokenBucket } from "./limits.ts";
import { chooseBotAction } from "../../../packages/bots/src/index.ts";
import { Deadlines } from "./deadlines.ts";
import { allocateRoomCode } from "./room-codes.ts";
import type { MatchResultRow } from "./accounts.ts";

type FairMatch = ReturnType<typeof createFairMatch>;
type Receipt = { fingerprint: string; response: Extract<ServerMessage, { type: "ack" | "error" }> };
interface Session {
  readonly player: string;
  roomId: string | null;
  accountId: string | null;
  connected: boolean;
  idleSince: number;
  readonly proofBudget: TokenBucket;
  readonly receipts: Map<string, Receipt>;
}
interface QueueEntry {
  readonly mode: RoomSettings["mode"];
  readonly accountId: string | null;
  readonly deadline: number;
}
interface Clock {
  readonly kind: DecisionClock["kind"];
  readonly key: string;
  remainingMs: number;
  deadline: number | null;
}
export interface RoomControllerOptions {
  readonly turnMs?: number;
  readonly handshakeMs?: number;
  readonly readyMs?: number;
  readonly now?: () => number;
  readonly lobbyIdleMs?: number;
  readonly terminalRetentionMs?: number;
  readonly sessionIdleMs?: number;
  readonly queueWaitMs?: number;
  readonly recordResults?: (rows: readonly MatchResultRow[]) => void;
}
interface Room {
  readonly id: string;
  readonly code: string;
  readonly settings: RoomSettings;
  readonly matchmade: boolean;
  host: string;
  readonly members: string[];
  bots: string[];
  revision: number;
  retentionDeadline: number | null;
  phase: RoomPhase;
  failureReason: RoomSnapshot["failureReason"];
  clock: Clock | null;
  forfeit: ForfeitOutcome | null;
  resultRecorded: boolean;
  fair: FairMatch | null;
  manifest: StartManifest | null;
  manifestHash: string | null;
  readonly contributed: Set<string>;
  readonly acknowledged: Set<string>;
  readonly readyNext: Set<string>;
}
export interface Delivery {
  readonly sessionId: string;
  readonly message: ServerMessage;
}
const v = PROTOCOL_VERSION;
const MAX_RECEIPTS = 256;
const BOT_DECISION_MS = 1_550;
class RoomError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
}
function fail(code: ErrorCode): never {
  throw new RoomError(code);
}

export function createRoomController(options: RoomControllerOptions = {}) {
  const now = options.now ?? (() => performance.now());
  const turnMs = options.turnMs ?? 30_000;
  const handshakeMs = options.handshakeMs ?? 60_000;
  const readyMs = options.readyMs ?? 60_000;
  const lobbyIdleMs = positiveLimit(
    options.lobbyIdleMs ?? 900_000,
    "lobby retention",
    86_400_000,
    100,
  );
  const terminalRetentionMs = positiveLimit(
    options.terminalRetentionMs ?? 300_000,
    "terminal retention",
    86_400_000,
    100,
  );
  const sessionIdleMs = positiveLimit(
    options.sessionIdleMs ?? 900_000,
    "session retention",
    86_400_000,
    100,
  );
  const queueWaitMs = positiveLimit(options.queueWaitMs ?? 300_000, "queue wait", 600_000, 100);
  for (const duration of [turnMs, handshakeMs, readyMs]) {
    if (!Number.isSafeInteger(duration) || duration < 100 || duration > 600_000)
      throw new Error("Invalid game deadline duration");
  }
  const sessions = new Map<string, Session>();
  const rooms = new Map<string, Room>();
  const roomIdsByCode = new Map<string, string>();
  const queue = new Map<string, QueueEntry>();
  const deadlines = new Deadlines<Room | string>();
  function removeRoom(room: Room) {
    deadlines.set(room, null);
    rooms.delete(room.id);
    roomIdsByCode.delete(room.code);
  }
  const seat = (id: string) => sessions.get(id)!.player;
  const playersOf = (room: Room) => [...room.members.map(seat), ...room.bots];
  function roomById(id: string): Room {
    const room = rooms.get(id);
    if (!room) return fail("ROOM_NOT_FOUND");
    return room;
  }
  function requireMember(sessionId: string, roomId: string): Room {
    const room = roomById(roomId);
    if (!room.members.includes(sessionId)) return fail("NOT_IN_ROOM");
    return room;
  }
  function terminal(room: Room) {
    return room.phase === "finished" || room.phase === "failed" || room.phase === "forfeited";
  }
  function refreshRetention(room: Room) {
    if (room.phase === "lobby") room.retentionDeadline = now() + lobbyIdleMs;
    else if (terminal(room)) room.retentionDeadline ??= now() + terminalRetentionMs;
    else room.retentionDeadline = null;
    deadlines.set(room, room.retentionDeadline ?? room.clock?.deadline ?? null);
  }
  function expireRoom(room: Room): Delivery[] {
    if (room.retentionDeadline === null || now() < room.retentionDeadline) return [];
    const reason = room.phase === "lobby" ? "lobby_idle" : "terminal_retention";
    removeRoom(room);
    const deliveries: Delivery[] = [];
    for (const id of room.members) {
      const session = sessions.get(id)!;
      session.roomId = null;
      session.accountId = null;
      session.idleSince = now();
      if (session.connected)
        deliveries.push({
          sessionId: id,
          message: { v, type: "room_closed", roomId: room.id, reason },
        });
    }
    return deliveries;
  }
  function pendingPlayers(room: Room): string[] {
    const players = playersOf(room);
    switch (room.phase) {
      case "contributing":
        return players.filter((p) => !room.contributed.has(p));
      case "awaiting_start_ack":
        return players.filter((p) => !room.acknowledged.has(p));
      case "round_over":
        return players.filter((p) => !room.readyNext.has(p));
      case "playing":
        return [room.fair!.status().currentPlayer];
      default:
        return [];
    }
  }
  function refreshClock(room: Room) {
    if (room.phase === "lobby" || terminal(room)) {
      room.clock = null;
      refreshRetention(room);
      return;
    }
    const kind = room.phase as DecisionClock["kind"];
    const revision = kind === "playing" || kind === "round_over" ? room.fair!.status().revision : 0;
    const key = `${kind}:${revision}`;
    const paused = room.members.some((id) => !sessions.get(id)?.connected);
    const time = now();
    if (room.clock?.key !== key) {
      const botTurn = kind === "playing" && room.bots.includes(room.fair!.status().currentPlayer);
      const duration = botTurn
        ? BOT_DECISION_MS
        : kind === "playing"
          ? turnMs
          : kind === "round_over"
            ? readyMs
            : handshakeMs;
      room.clock = { kind, key, remainingMs: duration, deadline: paused ? null : time + duration };
    } else if (paused && room.clock.deadline !== null) {
      room.clock.remainingMs = Math.max(0, room.clock.deadline - time);
      room.clock.deadline = null;
    } else if (!paused && room.clock.deadline === null) {
      room.clock.deadline = time + room.clock.remainingMs;
    }
    refreshRetention(room);
  }
  function clockView(room: Room): DecisionClock | null {
    const clock = room.clock;
    if (!clock) return null;
    return {
      kind: clock.kind,
      pendingPlayers: pendingPlayers(room),
      remainingMs: Math.max(
        0,
        Math.ceil(clock.deadline === null ? clock.remainingMs : clock.deadline - now()),
      ),
      running: clock.deadline !== null,
    };
  }
  function recordTerminal(room: Room) {
    if (
      room.bots.length > 0 ||
      room.resultRecorded ||
      !options.recordResults ||
      (room.phase !== "finished" && room.phase !== "forfeited")
    )
      return;
    room.resultRecorded = true;
    const members = room.members.map((id) => sessions.get(id)!);
    if (!members.some((s) => s.accountId)) return;
    const view = room.fair!.view(members[0]!.player);
    const winners = room.forfeit?.winners ?? view.winners;
    const endedAt = new Date().toISOString();
    const rows = members.flatMap((member): MatchResultRow[] =>
      member.accountId
        ? [
            {
              match_id: room.id,
              player_id: member.accountId,
              mode: room.settings.mode,
              outcome: winners.includes(member.player)
                ? winners.length > 1 && room.phase === "finished"
                  ? "tie"
                  : "win"
                : "loss",
              points: view.standings.find((s) => s.id === member.player)!.points,
              rounds_completed: view.history.length,
              termination: room.phase === "finished" ? "finished" : "forfeited",
              ended_at: endedAt,
            },
          ]
        : [],
    );
    try {
      options.recordResults(rows);
    } catch {
      console.error("Match history persistence failed.");
    }
  }
  function endForfeit(room: Room, forfeited: string[], reason: ForfeitOutcome["reason"]) {
    const players = playersOf(room);
    const revision = room.fair!.status().revision;
    room.forfeit = {
      reason,
      forfeited,
      winners: players.filter((p) => !forfeited.includes(p)),
      matchRevision: revision,
    };
    room.phase = "forfeited";
    recordTerminal(room);
    room.clock = null;
    refreshRetention(room);
  }
  function settleDeadline(room: Room): boolean {
    if (!room.clock || room.clock.deadline === null || now() < room.clock.deadline) return false;
    if (room.phase === "playing" && room.bots.includes(room.fair!.status().currentPlayer)) {
      try {
        engineTransition(room, () => {
          const fair = room.fair!;
          const { currentPlayer, revision } = fair.status();
          const action = chooseBotAction(fair.view(currentPlayer).round, randomInt);
          fair.apply(currentPlayer, revision, action);
          updatePhase(room);
        });
        refreshClock(room);
        room.revision++;
      } catch (error) {
        // engineTransition already closed this room. Other tables must keep ticking.
        if (!(error instanceof RoomError)) throw error;
      }
      return true;
    }
    if (room.phase === "contributing" || room.phase === "awaiting_start_ack") {
      room.phase = "failed";
      room.failureReason = "handshake_timeout";
      room.clock = null;
    } else if (room.phase === "playing" || room.phase === "round_over") {
      endForfeit(
        room,
        pendingPlayers(room),
        room.phase === "playing" ? "turn_timeout" : "ready_timeout",
      );
    } else return false;
    refreshRetention(room);
    room.revision++;
    return true;
  }
  function snapshot(room: Room, sessionId: string): RoomSnapshot {
    const player = seat(sessionId);
    return {
      roomId: room.id,
      roomCode: room.code,
      roomRevision: room.revision,
      settings: { ...room.settings },
      matchmade: room.matchmade,
      phase: room.phase,
      failureReason: room.failureReason,
      clock: clockView(room),
      forfeit: room.forfeit ? structuredClone(room.forfeit) : null,
      host: seat(room.host),
      players: playersOf(room),
      ...(room.bots.length ? { botPlayers: [...room.bots] } : {}),
      disconnected: room.members.filter((id) => !sessions.get(id)?.connected).map(seat),
      self: player,
      contributed: [...room.contributed],
      acknowledged: [...room.acknowledged],
      readyNext: [...room.readyNext],
      commitment: room.fair?.getCommitment() ?? null,
      manifest: room.manifest ? structuredClone(room.manifest) : null,
      manifestHash: room.manifestHash,
      view:
        room.phase === "playing" || room.phase === "round_over" || room.phase === "finished"
          ? room.fair!.view(player)
          : null,
    };
  }
  function stateDelivery(room: Room, id: string): Delivery {
    return { sessionId: id, message: { v, type: "room_state", room: snapshot(room, id) } };
  }
  function broadcast(room: Room): Delivery[] {
    return room.members
      .filter((id) => sessions.get(id)?.connected)
      .map((id) => stateDelivery(room, id));
  }
  function currentState(sessionId: string): Delivery[] {
    const roomId = sessions.get(sessionId)?.roomId;
    if (!roomId) return [];
    const room = rooms.get(roomId);
    return room ? [stateDelivery(room, sessionId)] : [];
  }
  function queueState(id: string, reason: "waiting" | "cancelled" | "timeout"): Delivery {
    return {
      sessionId: id,
      message: { v, type: "queue_state", mode: queue.get(id)?.mode ?? null, reason },
    };
  }
  function removeFromQueue(id: string) {
    if (queue.delete(id)) {
      deadlines.set(id, null);
      const session = sessions.get(id);
      if (session) session.idleSince = now();
    }
  }
  function makeRoom(settings: RoomSettings, members: string[], matchmade: boolean): Room {
    if (rooms.size >= 1000) fail("LIMIT_REACHED");
    const code = allocateRoomCode((candidate) => roomIdsByCode.has(candidate));
    if (!code) fail("LIMIT_REACHED");
    return {
      id: randomUUID(),
      code,
      settings,
      matchmade,
      host: members[0]!,
      members,
      bots: [],
      revision: 1,
      retentionDeadline: now() + lobbyIdleMs,
      phase: "lobby",
      failureReason: null,
      clock: null,
      forfeit: null,
      resultRecorded: false,
      fair: null,
      manifest: null,
      manifestHash: null,
      contributed: new Set(),
      acknowledged: new Set(),
      readyNext: new Set(),
    };
  }
  function beginMatch(room: Room, botCount = 0) {
    const bots = Array.from({ length: botCount }, () => "bot-" + randomUUID());
    const fair = createFairMatch(room.id, {
      ...room.settings,
      players: [...room.members.map(seat), ...bots],
    });
    for (const bot of bots) fair.contribute(bot, randomBytes(32).toString("hex"));
    room.fair = fair;
    room.bots = bots;
    for (const bot of bots) room.contributed.add(bot);
    room.phase = "contributing";
    refreshClock(room);
  }
  function registerRoom(room: Room, accounts: (string | null)[]) {
    rooms.set(room.id, room);
    refreshRetention(room);
    roomIdsByCode.set(room.code, room.id);
    room.members.forEach((id, i) => {
      removeFromQueue(id);
      const session = sessions.get(id)!;
      session.roomId = room.id;
      session.accountId = accounts[i] ?? null;
    });
  }
  function joinQueue(
    sessionId: string,
    mode: RoomSettings["mode"],
    accountId: string | null,
  ): Delivery[] {
    const session = sessions.get(sessionId)!;
    if (session.roomId) fail("ALREADY_IN_ROOM");
    if (queue.has(sessionId)) fail("ALREADY_QUEUED");
    if (accountId && [...queue.values()].some((entry) => entry.accountId === accountId))
      fail("ACCOUNT_ALREADY_QUEUED");
    if (rooms.size >= 1000) fail("LIMIT_REACHED");
    const needed = mode === "matgo" ? 1 : 2;
    const waiting = [...queue.entries()]
      .filter(
        ([id, entry]) =>
          entry.mode === mode && sessions.get(id)?.connected && !sessions.get(id)?.roomId,
      )
      .slice(0, needed);
    if (waiting.length < needed) {
      const deadline = now() + queueWaitMs;
      queue.set(sessionId, { mode, accountId, deadline });
      deadlines.set(sessionId, deadline);
      session.idleSince = now();
      return [queueState(sessionId, "waiting")];
    }
    const members = [...waiting.map(([id]) => id), sessionId];
    const accounts = [...waiting.map(([, entry]) => entry.accountId), accountId];
    const room = makeRoom({ mode, roundLimit: 1, bonusCards: false }, members, true);
    // Initialize fairness before mutating any queue membership; a failure leaves existing entries intact.
    beginMatch(room);
    registerRoom(room, accounts);
    return broadcast(room);
  }
  function ack(sessionId: string, requestId: string): Delivery {
    return { sessionId, message: { v, type: "ack", requestId } };
  }
  function error(sessionId: string, requestId: string | null, code: ErrorCode): Delivery {
    return { sessionId, message: { v, type: "error", requestId, code } };
  }
  function requirePhase(room: Room, phase: RoomPhase) {
    if (room.phase !== phase) fail("WRONG_PHASE");
  }
  function requireHost(room: Room, sessionId: string) {
    if (room.host !== sessionId) fail("NOT_HOST");
  }
  function updatePhase(room: Room) {
    room.phase = room.fair!.status().phase;
    if (room.phase === "round_over") for (const bot of room.bots) room.readyNext.add(bot);
    recordTerminal(room);
  }
  function engineTransition(room: Room, run: () => void) {
    try {
      run();
    } catch {
      room.phase = "failed";
      room.failureReason = "engine_error";
      room.clock = null;
      refreshRetention(room);
      room.revision++;
      throw new RoomError("INTERNAL_ERROR");
    }
  }
  function mutate(sessionId: string, message: ClientMessage, accountId: string | null): Delivery[] {
    const session = sessions.get(sessionId)!;
    if (message.type === "join_queue") return joinQueue(sessionId, message.mode, accountId);
    if (message.type === "leave_queue") {
      if (session.roomId) return currentState(sessionId); // Match assignment won the cancellation race.
      removeFromQueue(sessionId);
      return [queueState(sessionId, "cancelled")];
    }
    if (message.type === "create_room" || message.type === "start_practice") {
      if (session.roomId) fail("ALREADY_IN_ROOM");
      if (queue.has(sessionId)) fail("ALREADY_QUEUED");
      const room = makeRoom(message.settings, [sessionId], false);
      if (message.type === "start_practice")
        beginMatch(room, message.settings.mode === "matgo" ? 1 : 2);
      registerRoom(room, [message.type === "start_practice" ? null : accountId]);
      return broadcast(room);
    }
    if (message.type === "join_room") {
      if (session.roomId) fail("ALREADY_IN_ROOM");
      if (queue.has(sessionId)) fail("ALREADY_QUEUED");
      const id = roomIdsByCode.get(message.roomCode);
      if (!id) fail("ROOM_NOT_FOUND");
      const room = roomById(id);
      requirePhase(room, "lobby");
      if (room.members.length >= (room.settings.mode === "matgo" ? 2 : 3)) fail("ROOM_FULL");
      if (accountId && room.members.some((id) => sessions.get(id)?.accountId === accountId))
        fail("ACCOUNT_ALREADY_SEATED");
      room.members.push(sessionId);
      session.roomId = room.id;
      session.accountId = accountId;
      refreshRetention(room);
      room.revision++;
      return broadcast(room);
    }
    const room = requireMember(sessionId, message.roomId);
    const player = session.player;
    if (
      message.type !== "leave_room" &&
      message.type !== "forfeit_match" &&
      !terminal(room) &&
      room.members.some((id) => !sessions.get(id)?.connected)
    )
      fail("PLAYER_DISCONNECTED");
    switch (message.type) {
      case "leave_room": {
        // Only a single human can end practice without affecting another player.
        const solo = room.members.length === 1 && room.bots.length > 0;
        if (!solo && room.phase !== "lobby" && !terminal(room)) fail("WRONG_PHASE");
        room.members.splice(room.members.indexOf(sessionId), 1);
        session.roomId = null;
        session.accountId = null;
        session.idleSince = now();
        if (!room.members.length) {
          removeRoom(room);
          return [];
        }
        if (room.host === sessionId) room.host = room.members[0]!;
        break;
      }
      case "start_with_bot":
        requireHost(room, sessionId);
        requirePhase(room, "lobby");
        if (room.settings.mode !== "gostop" || room.members.length !== 2) fail("WRONG_PHASE");
        beginMatch(room, 1);
        break;
      case "start_match":
        requireHost(room, sessionId);
        requirePhase(room, "lobby");
        if (room.members.length !== (room.settings.mode === "matgo" ? 2 : 3)) fail("WRONG_PHASE");
        beginMatch(room);
        break;
      case "contribute_nonce":
        requirePhase(room, "contributing");
        if (room.contributed.has(player)) fail("DUPLICATE_CONTRIBUTION");
        room.fair!.contribute(player, message.nonce);
        room.contributed.add(player);
        if (room.contributed.size === room.members.length + room.bots.length) {
          room.manifest = room.fair!.seal();
          room.manifestHash = fingerprintStartManifest(room.manifest);
          for (const bot of room.bots) room.acknowledged.add(bot);
          room.phase = "awaiting_start_ack";
        }
        break;
      case "ack_start":
        requirePhase(room, "awaiting_start_ack");
        if (message.manifestHash !== room.manifestHash) fail("MANIFEST_MISMATCH");
        if (room.acknowledged.has(player)) return [stateDelivery(room, sessionId)];
        room.acknowledged.add(player);
        if (room.acknowledged.size === room.members.length + room.bots.length)
          engineTransition(room, () => {
            room.fair!.start();
            updatePhase(room);
          });
        break;
      case "play_action": {
        requirePhase(room, "playing");
        if (message.revision !== room.fair!.status().revision) fail("STALE_REVISION");
        if (
          !room
            .fair!.legalActions(player)
            .some((action) => JSON.stringify(action) === JSON.stringify(message.action))
        )
          fail("ILLEGAL_ACTION");
        engineTransition(room, () => {
          room.fair!.apply(player, message.revision, message.action);
          updatePhase(room);
        });
        break;
      }
      case "forfeit_match": {
        if (room.phase !== "playing" && room.phase !== "round_over") fail("WRONG_PHASE");
        if (message.revision !== room.fair!.status().revision) fail("STALE_REVISION");
        endForfeit(room, [player], "resignation");
        break;
      }
      case "ready_next": {
        requirePhase(room, "round_over");
        if (message.revision !== room.fair!.status().revision) fail("STALE_REVISION");
        if (room.readyNext.has(player)) return [stateDelivery(room, sessionId)];
        room.readyNext.add(player);
        if (room.readyNext.size === room.members.length + room.bots.length)
          engineTransition(room, () => {
            room.fair!.advance(message.revision);
            room.readyNext.clear();
            updatePhase(room);
          });
        break;
      }
      case "sync":
      case "get_proof":
        return fail("WRONG_PHASE");
    }
    refreshClock(room);
    room.revision++;
    return broadcast(room);
  }
  const api = {
    // Opaque server-side connection handle. Never send the session ID to a peer.
    openSession(): string {
      if (sessions.size >= 10000) fail("LIMIT_REACHED");
      const id = randomUUID();
      sessions.set(id, {
        player: `p-${randomUUID()}`,
        roomId: null,
        accountId: null,
        connected: true,
        idleSince: now(),
        proofBudget: new TokenBucket(1, 2, now),
        receipts: new Map(),
      });
      return id;
    },
    disconnectSession(sessionId: string): Delivery[] {
      const session = sessions.get(sessionId);
      if (!session?.connected) return [];
      const room = session.roomId ? rooms.get(session.roomId) : undefined;
      const expired = room ? expireRoom(room) : [];
      if (room && rooms.has(room.id)) settleDeadline(room);
      session.connected = false;
      removeFromQueue(sessionId);
      if (!room || !rooms.has(room.id)) return expired.filter((d) => d.sessionId !== sessionId);
      refreshClock(room);
      room.revision++;
      return broadcast(room);
    },
    resumeSession(sessionId: string): Delivery[] {
      const session = sessions.get(sessionId);
      if (!session || session.connected) fail("UNKNOWN_SESSION");
      session.connected = true;
      const room = session.roomId ? rooms.get(session.roomId) : undefined;
      if (!room) return [];
      const expired = expireRoom(room);
      if (!rooms.has(room.id)) return expired;
      refreshClock(room);
      room.revision++;
      return broadcast(room);
    },
    expireSession(sessionId: string): Delivery[] {
      const session = sessions.get(sessionId);
      if (!session || session.connected) return [];
      removeFromQueue(sessionId);
      const room = session.roomId ? rooms.get(session.roomId) : undefined;
      const expired = room ? expireRoom(room) : [];
      if (room && !rooms.has(room.id)) {
        sessions.delete(sessionId);
        return expired;
      }
      if (
        room &&
        (room.phase === "playing" || room.phase === "round_over") &&
        room.members.filter((id) => !sessions.get(id)?.connected).length === 1
      ) {
        endForfeit(room, [session.player], "disconnect_timeout");
      }
      sessions.delete(sessionId);
      if (!room) return [];
      room.members.splice(room.members.indexOf(sessionId), 1);
      room.contributed.delete(session.player);
      room.acknowledged.delete(session.player);
      room.readyNext.delete(session.player);
      if (!room.members.length) {
        removeRoom(room);
        return [];
      }
      if (room.host === sessionId) room.host = room.members[0]!;
      if (room.phase !== "lobby" && !terminal(room)) {
        room.phase = "failed";
        room.failureReason = "disconnect_timeout";
        room.clock = null;
      }
      refreshRetention(room);
      room.revision++;
      return broadcast(room);
    },
    diagnostics() {
      return {
        rooms: rooms.size,
        queuedSessions: queue.size,
        sessions: sessions.size,
        connectedSessions: [...sessions.values()].filter((s) => s.connected).length,
        activeRooms: [...rooms.values()].filter((r) => r.phase !== "lobby" && !terminal(r)).length,
        retainedReceipts: [...sessions.values()].reduce((sum, s) => sum + s.receipts.size, 0),
      };
    },
    sessionRoom(sessionId: string): string | null {
      return sessions.get(sessionId)?.roomId ?? null;
    },
    expireIdleSessions(): string[] {
      const expired: string[] = [];
      for (const [id, session] of sessions) {
        if (
          session.connected &&
          session.roomId === null &&
          !queue.has(id) &&
          now() - session.idleSince >= sessionIdleMs
        ) {
          sessions.delete(id);
          expired.push(id);
        }
      }
      return expired;
    },
    nextDeadline(): number | null {
      return deadlines.first()?.at ?? null;
    },
    expireDeadlines(): Delivery[] {
      const deliveries: Delivery[] = [];
      const time = now();
      for (let due = deadlines.first(); due && due.at <= time; due = deadlines.first()) {
        const key = due.key;
        deadlines.set(key, null);
        if (typeof key === "string") {
          removeFromQueue(key);
          if (sessions.get(key)?.connected) deliveries.push(queueState(key, "timeout"));
        } else if (settleDeadline(key)) deliveries.push(...broadcast(key));
        else deliveries.push(...expireRoom(key));
      }
      return deliveries;
    },
    dispatch(sessionId: string, text: string, accountId: string | null = null): Delivery[] {
      const timedOut = api.expireDeadlines();
      const response = dispatchCommand(sessionId, text, accountId);
      const delivered = new Set(
        response
          .filter((d) => d.message.type === "room_state" || d.message.type === "queue_state")
          .map((d) => d.sessionId),
      );
      return [
        ...response,
        ...timedOut.filter((d) => d.message.type === "room_closed" || !delivered.has(d.sessionId)),
      ];
    },
  };
  function dispatchCommand(sessionId: string, text: string, accountId: string | null): Delivery[] {
    const session = sessions.get(sessionId);
    if (!session?.connected) return [error(sessionId, null, "UNKNOWN_SESSION")];
    let message: ClientMessage;
    try {
      message = decodeClientMessage(text);
    } catch {
      return [error(sessionId, null, "BAD_MESSAGE")];
    }
    if ("accessToken" in message) return [error(sessionId, message.requestId, "ACCOUNT_INVALID")];
    if (message.type === "sync" || message.type === "get_proof") {
      try {
        const room = requireMember(sessionId, message.roomId);
        if (message.type === "sync")
          return [ack(sessionId, message.requestId), stateDelivery(room, sessionId)];
        requirePhase(room, "finished");
        if (!session.proofBudget.take()) fail("RATE_LIMITED");
        return [
          ack(sessionId, message.requestId),
          {
            sessionId,
            message: {
              v,
              type: "match_proof",
              requestId: message.requestId,
              roomId: room.id,
              proof: room.fair!.reveal(),
            },
          },
        ];
      } catch (e) {
        return [
          error(sessionId, message.requestId, e instanceof RoomError ? e.code : "INTERNAL_ERROR"),
        ];
      }
    }
    const fingerprint = JSON.stringify([message, accountId]);
    const receipt = session.receipts.get(message.requestId);
    if (receipt) {
      if (receipt.fingerprint !== fingerprint)
        return [error(sessionId, message.requestId, "REQUEST_ID_REUSED")];
      return [
        { sessionId, message: structuredClone(receipt.response) },
        ...currentState(sessionId),
        ...(!session.roomId && (message.type === "join_queue" || message.type === "leave_queue")
          ? [queueState(sessionId, queue.has(sessionId) ? "waiting" : "cancelled")]
          : []),
      ];
    }
    let response: Delivery;
    let updates: Delivery[];
    try {
      updates = mutate(sessionId, message, accountId);
      response = ack(sessionId, message.requestId);
    } catch (e) {
      response = error(
        sessionId,
        message.requestId,
        e instanceof RoomError ? e.code : "INTERNAL_ERROR",
      );
      const room = session.roomId ? rooms.get(session.roomId) : undefined;
      updates = room?.phase === "failed" ? broadcast(room) : [];
    }
    session.receipts.set(message.requestId, {
      fingerprint,
      response: structuredClone(response.message) as Receipt["response"],
    });
    if (session.receipts.size > MAX_RECEIPTS)
      session.receipts.delete(session.receipts.keys().next().value!);
    return [response, ...updates];
  }
  return api;
}
