import { parseRoundAction, isCupRule, type CupRule } from "../../engine/src/index.ts";
import type { GameMode, RoundAction, getMatchView } from "../../engine/src/index.ts";
import type { Commitment, StartManifest, MatchProof } from "./fairness.ts";
export * from "./fairness.ts";

export const PROTOCOL_VERSION = 1;
export const MAX_CLIENT_MESSAGE_BYTES = 4096;
export const ROOM_CODE_LENGTH = 6;

export function normalizeRoomCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim();
  return code.length === ROOM_CODE_LENGTH && /^[A-Za-z]+$/.test(code) ? code.toUpperCase() : null;
}

export interface RoomSettings {
  readonly mode: GameMode;
  readonly roundLimit: number;
  readonly bonusCards: boolean;
  readonly cupRule?: CupRule;
}
type Envelope = { readonly v: typeof PROTOCOL_VERSION; readonly requestId: string };
type RoomCommand = Envelope & { readonly roomId: string };
export type ClientMessage =
  | (Envelope & {
      readonly type: "create_room";
      readonly settings: RoomSettings;
      readonly accessToken?: string;
    })
  | (Envelope & {
      readonly type: "join_room";
      readonly roomCode: string;
      readonly accessToken?: string;
    })
  | (Envelope & {
      readonly type: "join_queue";
      readonly mode: GameMode;
      readonly accessToken?: string;
    })
  | (Envelope & { readonly type: "start_practice"; readonly settings: RoomSettings })
  | (Envelope & { readonly type: "leave_queue" })
  | (RoomCommand & {
      readonly type: "leave_room" | "start_match" | "start_with_bot" | "sync" | "get_proof";
    })
  | (RoomCommand & { readonly type: "contribute_nonce"; readonly nonce: string })
  | (RoomCommand & { readonly type: "ack_start"; readonly manifestHash: string })
  | (RoomCommand & {
      readonly type: "play_action";
      readonly revision: number;
      readonly action: RoundAction;
    })
  | (RoomCommand & { readonly type: "ready_next" | "forfeit_match"; readonly revision: number });

export type RoomPhase =
  | "lobby"
  | "contributing"
  | "awaiting_start_ack"
  | "playing"
  | "round_over"
  | "finished"
  | "forfeited"
  | "failed";
export type PlayerMatchView = ReturnType<typeof getMatchView>;
export interface DecisionClock {
  readonly kind: "contributing" | "awaiting_start_ack" | "playing" | "round_over";
  readonly pendingPlayers: readonly string[];
  readonly remainingMs: number;
  readonly running: boolean;
}
export interface ForfeitOutcome {
  readonly reason: "turn_timeout" | "ready_timeout" | "disconnect_timeout" | "resignation";
  readonly forfeited: readonly string[];
  readonly winners: readonly string[];
  readonly matchRevision: number;
}
export interface RoomSnapshot {
  readonly roomId: string;
  readonly roomCode: string;
  readonly roomRevision: number;
  readonly settings: RoomSettings;
  readonly matchmade?: boolean;
  readonly phase: RoomPhase;
  readonly failureReason: "engine_error" | "disconnect_timeout" | "handshake_timeout" | null;
  readonly clock: DecisionClock | null;
  readonly forfeit: ForfeitOutcome | null;
  readonly host: string;
  readonly players: readonly string[];
  readonly botPlayers?: readonly string[];
  readonly disconnected: readonly string[];
  readonly self: string;
  readonly contributed: readonly string[];
  readonly acknowledged: readonly string[];
  readonly readyNext: readonly string[];
  readonly commitment: Commitment | null;
  readonly manifest: StartManifest | null;
  readonly manifestHash: string | null;
  readonly view: PlayerMatchView | null;
}
export type ErrorCode =
  | "BAD_MESSAGE"
  | "UNKNOWN_SESSION"
  | "SESSION_REQUIRED"
  | "INVALID_RESUME_TOKEN"
  | "SESSION_ACTIVE"
  | "PLAYER_DISCONNECTED"
  | "ROOM_NOT_FOUND"
  | "ROOM_FULL"
  | "ALREADY_IN_ROOM"
  | "ALREADY_QUEUED"
  | "ACCOUNT_ALREADY_QUEUED"
  | "ACCOUNT_UNAVAILABLE"
  | "ACCOUNT_INVALID"
  | "ACCOUNT_ALREADY_SEATED"
  | "NOT_IN_ROOM"
  | "NOT_HOST"
  | "WRONG_PHASE"
  | "DUPLICATE_CONTRIBUTION"
  | "MANIFEST_MISMATCH"
  | "STALE_REVISION"
  | "ILLEGAL_ACTION"
  | "REQUEST_ID_REUSED"
  | "RATE_LIMITED"
  | "LIMIT_REACHED"
  | "INTERNAL_ERROR";
export type SessionCommand =
  | (Envelope & { readonly type: "open_session" })
  | (Envelope & { readonly type: "resume_session"; readonly resumeToken: string });

export type ServerMessage =
  | {
      readonly v: typeof PROTOCOL_VERSION;
      readonly type: "queue_state";
      readonly mode: GameMode | null;
      readonly reason: "waiting" | "cancelled" | "timeout";
    }
  | {
      readonly v: typeof PROTOCOL_VERSION;
      readonly type: "room_closed";
      readonly roomId: string;
      readonly reason: "lobby_idle" | "terminal_retention";
    }
  | {
      readonly v: typeof PROTOCOL_VERSION;
      readonly type: "session_ready";
      readonly requestId: string;
      readonly resumeToken: string;
      readonly resumed: boolean;
      readonly reconnectGraceMs: number;
      readonly roomId: string | null;
    }
  | { readonly v: typeof PROTOCOL_VERSION; readonly type: "ack"; readonly requestId: string }
  | {
      readonly v: typeof PROTOCOL_VERSION;
      readonly type: "error";
      readonly requestId: string | null;
      readonly code: ErrorCode;
    }
  | {
      readonly v: typeof PROTOCOL_VERSION;
      readonly type: "room_state";
      readonly room: RoomSnapshot;
    }
  | {
      readonly v: typeof PROTOCOL_VERSION;
      readonly type: "match_proof";
      readonly requestId: string;
      readonly roomId: string;
      readonly proof: MatchProof;
    };

function invalid(): never {
  throw new Error("Invalid client message");
}
function obj(value: unknown): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    return invalid();
  return value as Record<string, unknown>;
}
function exact(value: Record<string, unknown>, keys: readonly string[]) {
  if (Object.keys(value).length !== keys.length || keys.some((k) => !Object.hasOwn(value, k)))
    invalid();
}
function identifier(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) return invalid();
  return value;
}
function hex(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) return invalid();
  return value;
}
function revision(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) return invalid();
  return value;
}
function settings(raw: unknown): RoomSettings {
  const value = obj(raw);
  const cup = Object.hasOwn(value, "cupRule");
  exact(value, ["mode", "roundLimit", "bonusCards", ...(cup ? ["cupRule"] : [])]);
  if (cup && !isCupRule(value.cupRule)) return invalid();
  if (
    (value.mode !== "matgo" && value.mode !== "gostop") ||
    typeof value.roundLimit !== "number" ||
    !Number.isSafeInteger(value.roundLimit) ||
    value.roundLimit < 1 ||
    value.roundLimit > 100 ||
    typeof value.bonusCards !== "boolean"
  )
    return invalid();
  return {
    mode: value.mode,
    roundLimit: value.roundLimit,
    bonusCards: value.bonusCards,
    ...(isCupRule(value.cupRule) ? { cupRule: value.cupRule } : {}),
  };
}

function entryToken(value: Record<string, unknown>, common: string[], field: string) {
  if (!Object.hasOwn(value, "accessToken")) {
    exact(value, [...common, field]);
    return {};
  }
  exact(value, [...common, field, "accessToken"]);
  if (
    typeof value.accessToken !== "string" ||
    value.accessToken.length > 3500 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value.accessToken)
  )
    return invalid();
  return { accessToken: value.accessToken };
}

// Text-only JSON transport. No client-provided identity, seed, points or board.
function decodeEnvelope(text: string): Record<string, unknown> {
  if (
    typeof text !== "string" ||
    text.length > MAX_CLIENT_MESSAGE_BYTES ||
    new TextEncoder().encode(text).byteLength > MAX_CLIENT_MESSAGE_BYTES
  )
    return invalid();
  let value: Record<string, unknown>;
  try {
    value = obj(JSON.parse(text));
  } catch {
    return invalid();
  }
  if (value.v !== PROTOCOL_VERSION) return invalid();
  identifier(value.requestId);
  return value;
}

export function decodeSessionCommand(text: string): SessionCommand {
  const value = decodeEnvelope(text);
  const envelope = { v: PROTOCOL_VERSION, requestId: identifier(value.requestId) } as const;
  if (value.type === "open_session") {
    exact(value, ["v", "requestId", "type"]);
    return { ...envelope, type: value.type };
  }
  if (value.type === "resume_session") {
    exact(value, ["v", "requestId", "type", "resumeToken"]);
    return { ...envelope, type: value.type, resumeToken: hex(value.resumeToken) };
  }
  return invalid();
}

export function decodeClientMessage(text: string): ClientMessage {
  const value = decodeEnvelope(text);
  const requestId = identifier(value.requestId);
  const envelope = { v: PROTOCOL_VERSION, requestId } as const;
  const common = ["v", "requestId", "type"];
  if (value.type === "start_practice") {
    exact(value, [...common, "settings"]);
    return { ...envelope, type: "start_practice", settings: settings(value.settings) };
  }
  if (value.type === "create_room") {
    return {
      ...envelope,
      type: "create_room",
      settings: settings(value.settings),
      ...entryToken(value, common, "settings"),
    };
  }
  if (value.type === "join_room") {
    const token = entryToken(value, common, "roomCode");
    const roomCode = normalizeRoomCode(value.roomCode);
    if (!roomCode) return invalid();
    return { ...envelope, type: "join_room", roomCode, ...token };
  }
  if (value.type === "join_queue") {
    const token = entryToken(value, common, "mode");
    if (value.mode !== "matgo" && value.mode !== "gostop") return invalid();
    return { ...envelope, type: "join_queue", mode: value.mode, ...token };
  }
  if (value.type === "leave_queue") {
    exact(value, common);
    return { ...envelope, type: "leave_queue" };
  }
  const roomId = identifier(value.roomId);
  const room = { ...envelope, roomId };
  const base = [...common, "roomId"];
  switch (value.type) {
    case "leave_room":
    case "start_match":
    case "start_with_bot":
    case "sync":
    case "get_proof":
      exact(value, base);
      return { ...room, type: value.type };
    case "contribute_nonce":
      exact(value, [...base, "nonce"]);
      return { ...room, type: value.type, nonce: hex(value.nonce) };
    case "ack_start":
      exact(value, [...base, "manifestHash"]);
      return { ...room, type: value.type, manifestHash: hex(value.manifestHash) };
    case "play_action":
      exact(value, [...base, "revision", "action"]);
      return {
        ...room,
        type: value.type,
        revision: revision(value.revision),
        action: parseRoundAction(value.action),
      };
    case "forfeit_match":
    case "ready_next":
      exact(value, [...base, "revision"]);
      return { ...room, type: value.type, revision: revision(value.revision) };
    default:
      return invalid();
  }
}
