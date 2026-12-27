import { createHash, randomBytes } from "node:crypto";
import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import {
  decodeSessionCommand,
  decodeClientMessage,
  MAX_CLIENT_MESSAGE_BYTES,
  PROTOCOL_VERSION,
} from "../../../packages/protocol/src/index.ts";
import type {
  ErrorCode,
  ServerMessage,
  SessionCommand,
} from "../../../packages/protocol/src/index.ts";
import { createRoomController } from "./rooms.ts";
import type { Delivery, RoomControllerOptions } from "./rooms.ts";
import { positiveLimit, TokenBucket } from "./limits.ts";
import type { AccountServices } from "./accounts.ts";

const DEFAULT_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"];
const MAX_BUFFERED_BYTES = 1024 * 1024;
const MAX_CONNECTIONS = 10000;
const MAX_PEER_RECORDS = 4096;
const PEER_IDLE_MS = 60_000;
const MAX_OVERFLOWS = 8;
const v = PROTOCOL_VERSION;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export interface TransportOptions extends Omit<RoomControllerOptions, "now"> {
  readonly allowedOrigins?: readonly string[];
  readonly heartbeatMs?: number;
  readonly reconnectGraceMs?: number;
  readonly messageRate?: number;
  readonly messageBurst?: number;
  readonly ipMessageRate?: number;
  readonly ipMessageBurst?: number;
  readonly ipUpgradeRate?: number;
  readonly ipUpgradeBurst?: number;
  readonly maxConnectionsPerIp?: number;
  readonly cleanupIntervalMs?: number;
  readonly accounts?: Pick<AccountServices, "verify" | "record">;
}
interface Lease {
  readonly id: string;
  socket: WebSocket | null;
  expiry: ReturnType<typeof setTimeout> | null;
  deadline: number | null;
  readonly budget: TokenBucket;
}
interface Peer {
  sockets: number;
  lastSeen: number;
  readonly upgrades: TokenBucket;
  readonly messages: TokenBucket;
}

export function attachTransport(server: Server, options: TransportOptions = {}) {
  const origins = new Set(options.allowedOrigins ?? DEFAULT_ORIGINS);
  const heartbeatMs = options.heartbeatMs ?? 30_000;
  const reconnectGraceMs = options.reconnectGraceMs ?? 120_000;
  if (!Number.isSafeInteger(heartbeatMs) || heartbeatMs < 100 || heartbeatMs > 300_000)
    throw new Error("Invalid heartbeat interval");
  if (
    !Number.isSafeInteger(reconnectGraceMs) ||
    reconnectGraceMs < 100 ||
    reconnectGraceMs > 600_000
  )
    throw new Error("Invalid reconnection grace interval");

  const messageRate = positiveLimit(options.messageRate ?? 30, "message rate");
  const messageBurst = positiveLimit(options.messageBurst ?? 60, "message burst");
  const ipMessageRate = positiveLimit(options.ipMessageRate ?? 300, "IP message rate");
  const ipMessageBurst = positiveLimit(options.ipMessageBurst ?? 600, "IP message burst");
  const ipUpgradeRate = positiveLimit(options.ipUpgradeRate ?? 20, "IP upgrade rate");
  const ipUpgradeBurst = positiveLimit(options.ipUpgradeBurst ?? 40, "IP upgrade burst");
  const maxConnectionsPerIp = positiveLimit(
    options.maxConnectionsPerIp ?? 128,
    "IP connection cap",
    MAX_CONNECTIONS,
  );
  const cleanupIntervalMs = positiveLimit(
    options.cleanupIntervalMs ?? 5000,
    "cleanup interval",
    60_000,
    100,
  );
  const controller = createRoomController({
    ...options,
    ...(options.accounts ? { recordResults: options.accounts.record } : {}),
  });
  let accountChecks = 0;
  const peers = new Map<string, Peer>();
  const sockets = new Map<string, WebSocket>();
  const leases = new Map<string, Lease>();
  const pendingPong = new Set<WebSocket>();
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_CLIENT_MESSAGE_BYTES,
    perMessageDeflate: false,
  });
  let closing = false;
  let gameTimer: ReturnType<typeof setTimeout> | null = null;
  let scheduledDeadline: number | null = null;
  function scheduleGameDeadline() {
    if (closing) return;
    const deadline = controller.nextDeadline();
    if (deadline === scheduledDeadline) return;
    if (gameTimer) clearTimeout(gameTimer);
    scheduledDeadline = deadline;
    gameTimer =
      deadline === null
        ? null
        : setTimeout(
            () => {
              scheduledDeadline = null;
              gameTimer = null;
              route(controller.expireDeadlines());
            },
            Math.max(1, Math.ceil(deadline - performance.now())),
          );
    gameTimer?.unref();
  }

  function send(socket: WebSocket, message: ServerMessage) {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      socket.terminate();
      return;
    }
    socket.send(JSON.stringify(message), (error) => {
      if (error) socket.terminate();
    });
  }
  function route(deliveries: Delivery[]) {
    for (const delivery of deliveries) {
      const socket = sockets.get(delivery.sessionId);
      if (socket) send(socket, delivery.message);
    }
    scheduleGameDeadline();
  }
  function reject(socket: WebSocket, requestId: string | null, code: ErrorCode) {
    send(socket, { v, type: "error", requestId, code });
  }
  function expire(key: string, lease: Lease) {
    if (lease.socket || leases.get(key) !== lease) return;
    if (lease.expiry) clearTimeout(lease.expiry);
    leases.delete(key);
    route(controller.expireSession(lease.id));
  }
  function detach(key: string, lease: Lease, client: WebSocket) {
    if (lease.socket !== client) return;
    sockets.delete(lease.id);
    lease.socket = null;
    if (closing) return;
    lease.deadline = performance.now() + reconnectGraceMs;
    lease.expiry = setTimeout(() => expire(key, lease), reconnectGraceMs);
    lease.expiry.unref();
    route(controller.disconnectSession(lease.id));
  }

  server.on("upgrade", (request, socket, head) => {
    socket.on("error", () => socket.destroy());
    const origin = request.headers.origin;
    let status =
      closing || wss.clients.size >= MAX_CONNECTIONS
        ? "503 Service Unavailable"
        : request.url !== "/ws"
          ? "404 Not Found"
          : origin !== undefined && !origins.has(origin)
            ? "403 Forbidden"
            : null;
    const ip = request.socket.remoteAddress ?? "unknown";
    let peer = peers.get(ip);
    if (!status) {
      if (!peer && peers.size >= MAX_PEER_RECORDS) status = "503 Service Unavailable";
      else {
        if (!peer) {
          peer = {
            sockets: 0,
            lastSeen: performance.now(),
            upgrades: new TokenBucket(ipUpgradeRate, ipUpgradeBurst),
            messages: new TokenBucket(ipMessageRate, ipMessageBurst),
          };
          peers.set(ip, peer);
        }
        peer.lastSeen = performance.now();
        if (!peer.upgrades.take() || peer.sockets >= maxConnectionsPerIp)
          status = "429 Too Many Requests";
      }
    }
    if (status) {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    const admittedPeer = peer!;
    wss.handleUpgrade(request, socket, head, (client) => {
      admittedPeer.sockets++;
      const connectionBudget = new TokenBucket(messageRate, messageBurst);
      let overflows = 0;
      client.on("error", () => client.terminate());
      let bound: { key: string; lease: Lease } | null = null;
      let verifyingAccount = false;
      const handshake = setTimeout(() => client.close(1008, "Session required"), 10_000);
      handshake.unref();
      client.on("pong", () => pendingPong.delete(client));
      client.on("close", () => {
        clearTimeout(handshake);
        admittedPeer.sockets--;
        admittedPeer.lastSeen = performance.now();
        pendingPong.delete(client);
        if (bound) detach(bound.key, bound.lease, client);
      });

      function establish(command: SessionCommand) {
        let token: string;
        let key: string;
        let lease: Lease;
        const resumed = command.type === "resume_session";
        if (command.type === "open_session") {
          token = randomBytes(32).toString("hex");
          key = tokenHash(token);
          try {
            lease = {
              id: controller.openSession(),
              socket: client,
              expiry: null,
              deadline: null,
              budget: connectionBudget,
            };
          } catch {
            reject(client, command.requestId, "LIMIT_REACHED");
            return;
          }
          leases.set(key, lease);
        } else {
          token = command.resumeToken;
          key = tokenHash(token);
          const existing = leases.get(key);
          if (!existing) return reject(client, command.requestId, "INVALID_RESUME_TOKEN");
          if (existing.socket) return reject(client, command.requestId, "SESSION_ACTIVE");
          if (existing.deadline === null || performance.now() >= existing.deadline) {
            expire(key, existing);
            return reject(client, command.requestId, "INVALID_RESUME_TOKEN");
          }
          lease = existing;
          if (lease.expiry) clearTimeout(lease.expiry);
          lease.expiry = null;
          lease.deadline = null;
          lease.socket = client;
        }
        bound = { key, lease };
        sockets.set(lease.id, client);
        clearTimeout(handshake);
        if (resumed) route(controller.expireDeadlines());
        send(client, {
          v,
          type: "session_ready",
          requestId: command.requestId,
          resumeToken: token,
          resumed,
          reconnectGraceMs,
          roomId: controller.sessionRoom(lease.id),
        });
        if (resumed) route(controller.resumeSession(lease.id));
      }

      async function checkAccount(text: string, lease: Lease): Promise<void> {
        let command;
        try {
          command = decodeClientMessage(text);
        } catch {
          route(controller.dispatch(lease.id, text));
          return;
        }
        if (!("accessToken" in command) || command.accessToken === undefined) {
          route(controller.dispatch(lease.id, text));
          return;
        }
        if (!options.accounts) {
          reject(client, command.requestId, "ACCOUNT_UNAVAILABLE");
          return;
        }
        if (accountChecks >= 64) {
          reject(client, command.requestId, "RATE_LIMITED");
          return;
        }
        verifyingAccount = true;
        accountChecks++;
        try {
          const { accessToken, ...entry } = command;
          const accountId = await options.accounts.verify(accessToken);
          if (lease.socket !== client || client.readyState !== WebSocket.OPEN || closing) return;
          if (!accountId) reject(client, command.requestId, "ACCOUNT_INVALID");
          else route(controller.dispatch(lease.id, JSON.stringify(entry), accountId));
        } catch {
          if (lease.socket === client) reject(client, command.requestId, "ACCOUNT_UNAVAILABLE");
        } finally {
          accountChecks--;
          verifyingAccount = false;
        }
      }

      client.on("message", (data, binary) => {
        if (client.readyState !== WebSocket.OPEN) return;
        const peerAllowed = admittedPeer.messages.take();
        const sessionAllowed = (bound?.lease.budget ?? connectionBudget).take();
        if (!peerAllowed || !sessionAllowed) {
          overflows++;
          if (overflows >= MAX_OVERFLOWS) client.close(1008, "Rate limit exceeded");
          else reject(client, null, "RATE_LIMITED");
          return;
        }
        overflows = 0;
        if (binary) {
          client.close(1003, "Text messages only");
          return;
        }
        const text = Array.isArray(data)
          ? Buffer.concat(data).toString("utf8")
          : Buffer.isBuffer(data)
            ? data.toString("utf8")
            : Buffer.from(data).toString("utf8");
        if (bound) {
          if (bound.lease.socket !== client) return;
          if (verifyingAccount) {
            reject(client, null, "RATE_LIMITED");
            return;
          }
          // Normal gameplay remains synchronous; only entry commands carrying a token use Auth.
          // Only entry commands can carry an account token. The controller still
          // rejects unverified tokens, including malformed/escaped field names.
          if (text.includes("accessToken")) void checkAccount(text, bound.lease);
          else route(controller.dispatch(bound.lease.id, text));
          return;
        }
        let command: SessionCommand;
        try {
          command = decodeSessionCommand(text);
        } catch {
          reject(client, null, "SESSION_REQUIRED");
          return;
        }
        establish(command);
      });
    });
  });

  const cleanup = setInterval(() => {
    const expired = new Set(controller.expireIdleSessions());
    for (const [key, lease] of leases) {
      if (!expired.has(lease.id)) continue;
      leases.delete(key);
      sockets.delete(lease.id);
      const client = lease.socket;
      lease.socket = null;
      if (lease.expiry) clearTimeout(lease.expiry);
      client?.close(1008, "Idle session expired");
    }
    const time = performance.now();
    for (const [ip, peer] of peers)
      if (peer.sockets === 0 && time - peer.lastSeen >= PEER_IDLE_MS) peers.delete(ip);
  }, cleanupIntervalMs);
  cleanup.unref();

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (pendingPong.has(client)) {
        client.terminate();
        continue;
      }
      pendingPong.add(client);
      client.ping();
    }
  }, heartbeatMs);
  heartbeat.unref();

  function close() {
    if (closing) return;
    closing = true;
    clearInterval(heartbeat);
    clearInterval(cleanup);
    if (gameTimer) clearTimeout(gameTimer);
    for (const lease of leases.values()) if (lease.expiry) clearTimeout(lease.expiry);
    for (const client of wss.clients) client.terminate();
    leases.clear();
    peers.clear();
    wss.close();
  }
  server.once("close", close);
  return {
    close,
    diagnostics() {
      return {
        ...controller.diagnostics(),
        sockets: wss.clients.size,
        leases: leases.size,
        peerRecords: peers.size,
        pendingPongs: pendingPong.size,
      };
    },
  };
}
