import { normalizeRoomCode } from "../../../packages/protocol/src/index.ts";
import type {
  ClientMessage,
  MatchProof,
  RoomSnapshot,
  RoomSettings,
  ServerMessage,
  StartManifest,
} from "../../../packages/protocol/src/index.ts";
import { canonical, createContribution, validateManifest } from "./fairness.ts";
import { isCupRule } from "../../../packages/engine/src/rules.ts";
import { isCardId } from "../../../packages/engine/src/cards.ts";
import type { FairnessRecord } from "./fairness.ts";

type StripEnvelope<T> = T extends unknown ? Omit<T, "v" | "requestId"> : never;
export type RoomCommand = StripEnvelope<ClientMessage>;
export type ConnectionStatus = "connecting" | "recovering" | "connected" | "offline";
export interface ClientState {
  readonly connection: ConnectionStatus;
  readonly room: RoomSnapshot | null;
  readonly queue: RoomSettings["mode"] | null;
  readonly pending: string | null;
  readonly notice: string | null;
  readonly handshakeError: string | null;
  readonly proof: MatchProof | null;
  readonly retainedManifest: StartManifest | null;
}
interface SavedSession {
  token: string;
  fairness: FairnessRecord | null;
}
interface Options {
  url: string;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  onChange(state: ClientState): void;
  socket?: (url: string) => WebSocket;
  retryMs?: number;
  getAccessToken?: () => Promise<string | null>;
}
export const initialClientState: ClientState = {
  connection: "connecting",
  room: null,
  queue: null,
  pending: null,
  notice: null,
  handshakeError: null,
  proof: null,
  retainedManifest: null,
};

export function socketUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol === "http:") url.protocol = "ws:";
  else if (url.protocol === "https:") url.protocol = "wss:";
  else if (url.protocol !== "ws:" && url.protocol !== "wss:")
    throw new Error("Invalid game server URL");
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["/", "/ws"].includes(url.pathname)
  )
    throw new Error("Expected a game server origin or /ws endpoint");
  url.pathname = "/ws";
  return url.toString();
}

function resultShape(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  return (
    typeof result.reason === "string" &&
    Array.isArray(result.winners) &&
    Array.isArray(result.points) &&
    Array.isArray(result.liabilities) &&
    result.liabilities.every((entry) => entry && Array.isArray(entry.multipliers)) &&
    (result.sideAwards === undefined || Array.isArray(result.sideAwards))
  );
}

function decode(text: unknown): ServerMessage {
  if (typeof text !== "string") throw new Error("Expected a text message");
  const m = JSON.parse(text);
  if (!m || m.v !== 1 || typeof m.type !== "string") throw new Error("Invalid server message");
  switch (m.type) {
    case "session_ready":
      if (
        typeof m.requestId === "string" &&
        typeof m.resumeToken === "string" &&
        /^[a-f0-9]{64}$/.test(m.resumeToken) &&
        typeof m.resumed === "boolean" &&
        (m.roomId === null || typeof m.roomId === "string")
      )
        return m;
      break;
    case "ack":
      if (typeof m.requestId === "string") return m;
      break;
    case "error":
      if ((m.requestId === null || typeof m.requestId === "string") && typeof m.code === "string")
        return m;
      break;
    case "queue_state":
      if ((m.mode === "matgo" || m.mode === "gostop") && m.reason === "waiting") return m;
      if (m.mode === null && ["cancelled", "timeout"].includes(m.reason)) return m;
      break;
    case "room_closed":
      if (typeof m.roomId === "string" && ["lobby_idle", "terminal_retention"].includes(m.reason))
        return m;
      break;
    case "room_state": {
      const r = m.room;
      if (
        r &&
        typeof r.roomId === "string" &&
        typeof r.roomCode === "string" &&
        normalizeRoomCode(r.roomCode) === r.roomCode &&
        Number.isSafeInteger(r.roomRevision) &&
        (r.matchmade === undefined || typeof r.matchmade === "boolean") &&
        typeof r.self === "string" &&
        typeof r.host === "string" &&
        Array.isArray(r.players) &&
        r.players.includes(r.self) &&
        (r.botPlayers === undefined ||
          (Array.isArray(r.botPlayers) &&
            !r.matchmade &&
            !r.botPlayers.includes(r.self) &&
            r.botPlayers.every(
              (id: unknown) => typeof id === "string" && r.players.includes(id),
            ))) &&
        [
          "lobby",
          "contributing",
          "awaiting_start_ack",
          "playing",
          "round_over",
          "finished",
          "forfeited",
          "failed",
        ].includes(r.phase) &&
        Array.isArray(r.disconnected) &&
        Array.isArray(r.contributed) &&
        Array.isArray(r.acknowledged) &&
        Array.isArray(r.readyNext) &&
        r.settings &&
        ["matgo", "gostop"].includes(r.settings.mode) &&
        Number.isSafeInteger(r.settings.roundLimit) &&
        typeof r.settings.bonusCards === "boolean" &&
        (r.settings.cupRule === undefined || isCupRule(r.settings.cupRule)) &&
        (r.view === null ||
          (r.view &&
            Number.isSafeInteger(r.view.revision) &&
            Array.isArray(r.view.legalActions) &&
            Number.isSafeInteger(r.view.roundNumber) &&
            Array.isArray(r.view.standings) &&
            Array.isArray(r.view.winners) &&
            Array.isArray(r.view.config?.players) &&
            (r.view.config.cupRule ?? "auto") === (r.settings.cupRule ?? "auto") &&
            Array.isArray(r.view.history) &&
            r.view.history.every(
              (entry: { result?: unknown }) => entry && resultShape(entry.result),
            ) &&
            r.view.round &&
            Array.isArray(r.view.round.preplayBonuses) &&
            Array.isArray(r.view.round.lastTransfers) &&
            (r.view.round.lastTurn === null ||
              (r.view.round.lastTurn &&
                typeof r.view.round.lastTurn.playerId === "string" &&
                typeof r.view.round.lastTurn.drawn === "string" &&
                ["play_card", "shake", "bomb", "draw_only"].includes(r.view.round.lastTurn.move) &&
                Array.isArray(r.view.round.lastTurn.playedCards) &&
                Array.isArray(r.view.round.lastTurn.revealed) &&
                Array.isArray(r.view.round.lastTurn.specials) &&
                (r.view.round.lastTurn.stockBonuses === undefined ||
                  Array.isArray(r.view.round.lastTurn.stockBonuses)))) &&
            Array.isArray(r.view.round.scores) &&
            r.view.round.scores.every(
              (entry: { score?: { counts?: unknown }; declaration?: unknown }) =>
                entry && entry.score?.counts && entry.declaration,
            ) &&
            (r.view.round.result === null || resultShape(r.view.round.result)) &&
            Array.isArray(r.view.round.hand) &&
            Array.isArray(r.view.round.table) &&
            Array.isArray(r.view.round.players) &&
            r.view.round.players.every(
              (p: { captured?: unknown }) =>
                p &&
                Array.isArray(p.captured) &&
                p.captured.every((id) => typeof id === "string" && isCardId(id)),
            ) &&
            Number.isSafeInteger(r.view.round.deckCount)))
      )
        return m;
      break;
    }
    case "match_proof":
      if (
        typeof m.requestId === "string" &&
        typeof m.roomId === "string" &&
        m.proof &&
        m.proof.start &&
        m.proof.replay
      )
        return m;
      break;
  }
  throw new Error("Unsupported server message");
}

export function createGuestClient(options: Options) {
  const url = socketUrl(options.url);
  const key = `gostop.guest.v1:${url}`;
  let state = { ...initialClientState };
  let saved: SavedSession | null = null;
  let socket: WebSocket | null = null;
  let stopped = true;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let attempts = 0;
  let expectedRoom: string | null = null;
  let handshakeId: string | null = null;
  let pending: { id: string; command: RoomCommand; ack: boolean } | null = null;
  let verifying = false;
  function emit(patch: Partial<ClientState> = {}) {
    state = { ...state, ...patch };
    options.onChange(state);
  }
  function store() {
    try {
      if (saved) options.storage.setItem(key, JSON.stringify(saved));
      else options.storage.removeItem(key);
    } catch {
      emit({ notice: "Session storage unavailable; refresh recovery may not work." });
    }
  }
  function restore() {
    saved = null;
    try {
      const raw = options.storage.getItem(key);
      const data = raw ? JSON.parse(raw) : null;
      if (data && /^[a-f0-9]{64}$/.test(data.token))
        saved = { token: data.token, fairness: data.fairness ?? null };
    } catch {
      saved = null;
    }
  }
  function cancelTimeout() {
    if (timeout) clearTimeout(timeout);
    timeout = null;
  }
  function clearPending() {
    pending = null;
    cancelTimeout();
    emit({ pending: null });
  }
  function closeSocket() {
    const previous = socket;
    socket = null;
    if (previous && previous.readyState < 2) previous.close();
    cancelTimeout();
    handshakeId = null;
  }
  function schedule() {
    if (stopped || retry) return;
    if (attempts >= 30) {
      emit({ connection: "offline", notice: "Unable to reconnect. Retry manually." });
      return;
    }
    const delay = Math.min(4000, (options.retryMs ?? 250) * 2 ** Math.min(attempts++, 4));
    emit({ connection: "recovering", pending: null, queue: null });
    retry = setTimeout(() => {
      retry = null;
      connect();
    }, delay);
  }
  function lose(message?: string) {
    closeSocket();
    clearPending();
    emit({ connection: "recovering", queue: null, ...(message ? { notice: message } : {}) });
    schedule();
  }
  function armTimeout() {
    cancelTimeout();
    timeout = setTimeout(() => lose("No response. Recovering authoritative state…"), 10_000);
  }
  function transmit(message: object) {
    if (!socket || socket.readyState !== 1) throw new Error("Connection is not open");
    socket.send(JSON.stringify(message));
  }
  function command(value: RoomCommand): boolean {
    if (state.connection !== "connected" || pending || !socket || socket.readyState !== 1)
      return false;
    const id = crypto.randomUUID();
    pending = { id, command: value, ack: false };
    emit({ pending: value.type, notice: null });
    const currentSocket = socket;
    function send(accessToken?: string | null) {
      if (pending?.id !== id || socket !== currentSocket || stopped) return;
      if (accessToken) {
        const endpoint = new URL(url);
        if (
          endpoint.protocol !== "wss:" &&
          !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
        ) {
          clearPending();
          emit({ notice: "Accounts require a secure game-server connection." });
          return;
        }
      }
      try {
        transmit({ v: 1, requestId: id, ...value, ...(accessToken ? { accessToken } : {}) });
        armTimeout();
      } catch {
        lose("Command delivery uncertain. Resynchronizing…");
      }
    }
    if (
      (value.type === "create_room" || value.type === "join_room" || value.type === "join_queue") &&
      options.getAccessToken
    ) {
      armTimeout();
      void options.getAccessToken().then(send, () => {
        if (pending?.id !== id || socket !== currentSocket) return;
        clearPending();
        emit({
          notice: "Could not read your account session. Retry or sign out to play as a guest.",
        });
      });
    } else send();
    return true;
  }
  async function advanceHandshake() {
    const room = state.room;
    if (
      !room ||
      !saved ||
      verifying ||
      pending ||
      state.connection !== "connected" ||
      room.disconnected.length
    )
      return;
    if (room.phase !== "contributing" && room.phase !== "awaiting_start_ack") return;
    const identity = saved.token;
    try {
      let record = saved.fairness;
      if (!record || record.roomId !== room.roomId) {
        if (room.contributed.includes(room.self) || room.phase !== "contributing")
          throw new Error(
            "Original shuffle contribution is unavailable; cannot safely acknowledge.",
          );
        record = createContribution(room);
        saved = { ...saved, fairness: record };
        store();
      }
      if (canonical(record.commitment) !== canonical(room.commitment))
        throw new Error("Shuffle commitment changed.");
      if (room.phase === "contributing" && !room.contributed.includes(room.self)) {
        command({ type: "contribute_nonce", roomId: room.roomId, nonce: record.nonce });
      } else if (room.phase === "awaiting_start_ack") {
        verifying = true;
        const manifest = await validateManifest(room, record);
        if (stopped || saved?.token !== identity || state.room?.roomId !== room.roomId) return;
        saved = { ...saved, fairness: { ...record, manifest } };
        store();
        emit({ retainedManifest: manifest, handshakeError: null });
        if (
          state.room.phase === "awaiting_start_ack" &&
          !state.room.acknowledged.includes(room.self) &&
          !state.room.disconnected.length &&
          state.room.manifestHash === room.manifestHash
        )
          command({ type: "ack_start", roomId: room.roomId, manifestHash: room.manifestHash! });
      }
    } catch (error) {
      if (!stopped && saved?.token === identity)
        emit({
          handshakeError: error instanceof Error ? error.message : "Shuffle verification failed.",
        });
    } finally {
      verifying = false;
    }
  }

  function handle(message: ServerMessage) {
    if (handshakeId) {
      if (
        message.type === "error" &&
        (message.requestId === handshakeId || message.requestId === null)
      ) {
        if (message.code === "INVALID_RESUME_TOKEN") {
          saved = null;
          store();
          expectedRoom = null;
          emit({ room: null, proof: null, retainedManifest: null, handshakeError: null });
          lose("Previous session expired. Opening a new guest session.");
        } else
          lose(
            message.code === "SESSION_ACTIVE"
              ? "Guest session is active in another tab. Waiting, or choose New session."
              : `Session error: ${message.code}`,
          );
        return;
      }
      if (
        message.type !== "session_ready" ||
        message.requestId !== handshakeId ||
        (saved && (!message.resumed || message.resumeToken !== saved.token))
      )
        throw new Error("Unexpected session response");
      handshakeId = null;
      cancelTimeout();
      attempts = 0;
      saved = {
        token: message.resumeToken,
        fairness:
          message.roomId && saved?.fairness?.roomId === message.roomId ? saved.fairness : null,
      };
      store();
      expectedRoom = message.roomId;
      emit({
        connection: expectedRoom ? "recovering" : "connected",
        room: null,
        queue: null,
        proof: null,
        retainedManifest: saved.fairness?.manifest ?? null,
        handshakeError: null,
        notice: message.resumed && expectedRoom ? "Session recovered." : null,
      });
      if (expectedRoom) armTimeout();
      return;
    }
    switch (message.type) {
      case "queue_state": {
        if (expectedRoom || state.room) break;
        const queueCommand =
          pending?.command.type === "join_queue" || pending?.command.type === "leave_queue";
        if (pending?.ack && queueCommand) clearPending();
        emit({
          queue: message.mode,
          ...(message.reason === "timeout"
            ? { notice: "No opponent found. Try quick play again." }
            : {}),
        });
        break;
      }
      case "room_state": {
        const room = message.room;
        if (expectedRoom && room.roomId !== expectedRoom) return;
        if (
          !expectedRoom &&
          pending?.command.type !== "create_room" &&
          pending?.command.type !== "start_practice" &&
          pending?.command.type !== "join_room" &&
          pending?.command.type !== "join_queue" &&
          !state.queue
        )
          return;
        if (
          state.room?.roomId === room.roomId &&
          (room.roomRevision < state.room.roomRevision || room.self !== state.room.self)
        )
          return;
        const changedRoom = expectedRoom !== room.roomId;
        expectedRoom = room.roomId;
        if (changedRoom && saved) {
          saved = { ...saved, fairness: null };
          store();
        }
        if (
          (pending?.ack && pending.command.type !== "get_proof") ||
          state.connection === "recovering" ||
          (changedRoom &&
            (pending?.command.type === "join_queue" || pending?.command.type === "leave_queue"))
        )
          clearPending();
        emit({
          room,
          queue: null,
          connection: "connected",
          ...(changedRoom ? { retainedManifest: null, proof: null, handshakeError: null } : {}),
        });
        void advanceHandshake();
        break;
      }
      case "ack":
        if (pending?.id !== message.requestId) break;
        pending.ack = true;
        if (pending.command.type === "leave_room") {
          expectedRoom = null;
          if (saved) {
            saved = { ...saved, fairness: null };
            store();
          }
          clearPending();
          emit({ room: null, proof: null, retainedManifest: null, handshakeError: null });
        }
        break;
      case "error":
        if (pending && (message.requestId === pending.id || message.requestId === null))
          clearPending();
        const roomError = {
          ROOM_NOT_FOUND: "Room not found. Check the six-letter invite code.",
          ROOM_FULL: "This room is full.",
          ACCOUNT_INVALID:
            "Could not verify your account. Sign in again or sign out to play as a guest.",
          ACCOUNT_UNAVAILABLE:
            "Game-server accounts are unavailable. Try again or sign out to play as a guest.",
          ACCOUNT_ALREADY_SEATED: "This account already has a seat in the room.",
          ACCOUNT_ALREADY_QUEUED:
            "This account is already searching for a match in another session.",
          ALREADY_QUEUED: "Cancel your search before joining or creating another room.",
        } as const;
        emit({
          notice: Object.hasOwn(roomError, message.code)
            ? roomError[message.code as keyof typeof roomError]
            : `Server: ${message.code}`,
        });
        break;
      case "room_closed":
        if (message.roomId !== expectedRoom) break;
        expectedRoom = null;
        if (saved) {
          saved = { ...saved, fairness: null };
          store();
        }
        clearPending();
        emit({
          room: null,
          queue: null,
          connection: "connected",
          proof: null,
          retainedManifest: null,
          handshakeError: null,
          notice: "Room expired.",
        });
        break;
      case "match_proof":
        if (pending?.id === message.requestId && message.roomId === expectedRoom) {
          clearPending();
          emit({ proof: message.proof });
        }
        break;
      default:
        throw new Error("Unexpected server response");
    }
  }

  function connect() {
    if (stopped) return;
    closeSocket();
    let current: WebSocket;
    try {
      current = options.socket ? options.socket(url) : new WebSocket(url);
    } catch {
      schedule();
      return;
    }
    socket = current;
    current.onopen = () => {
      if (socket !== current || stopped) return;
      try {
        handshakeId = crypto.randomUUID();
        transmit({
          v: 1,
          requestId: handshakeId,
          ...(saved
            ? { type: "resume_session", resumeToken: saved.token }
            : { type: "open_session" }),
        });
        armTimeout();
      } catch {
        lose();
      }
    };
    current.onmessage = (event) => {
      if (socket !== current || stopped) return;
      try {
        handle(decode(event.data));
      } catch {
        lose("Invalid server response. Reconnecting…");
      }
    };
    current.onclose = () => {
      if (socket === current && !stopped) lose("Connection lost. Reconnecting…");
    };
    current.onerror = () => {
      if (socket === current && !stopped) lose("Connection unavailable. Reconnecting…");
    };
    armTimeout();
  }
  function stop() {
    stopped = true;
    if (retry) clearTimeout(retry);
    retry = null;
    closeSocket();
    pending = null;
  }
  return {
    start() {
      if (!stopped) return;
      stopped = false;
      restore();
      emit({ connection: "connecting" });
      connect();
    },
    stop,
    command,
    reconnect() {
      stop();
      stopped = false;
      attempts = 0;
      emit({ pending: null, connection: "connecting", queue: null });
      connect();
    },
    newGuest() {
      stop();
      saved = null;
      store();
      expectedRoom = null;
      attempts = 0;
      stopped = false;
      emit({ ...initialClientState });
      connect();
    },
  };
}
