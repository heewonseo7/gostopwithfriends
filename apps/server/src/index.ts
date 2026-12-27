import { createGameServer } from "./server.ts";
import { accountServicesFromEnv } from "./accounts.ts";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";
const allowedOrigins = process.env.WS_ALLOWED_ORIGINS?.split(",")
  .map((value) => value.trim())
  .filter(Boolean);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

const reconnectGraceMs = Number(process.env.RECONNECT_GRACE_MS ?? 120_000);
const accounts = accountServicesFromEnv(process.env);
const server = createGameServer({
  ...(accounts ? { accounts } : {}),
  ...(allowedOrigins ? { allowedOrigins } : {}),
  reconnectGraceMs,
  turnMs: Number(process.env.TURN_MS ?? 30_000),
  handshakeMs: Number(process.env.MATCH_HANDSHAKE_MS ?? 60_000),
  readyMs: Number(process.env.READY_MS ?? 60_000),
  lobbyIdleMs: Number(process.env.LOBBY_IDLE_MS ?? 900_000),
  terminalRetentionMs: Number(process.env.TERMINAL_RETENTION_MS ?? 300_000),
  sessionIdleMs: Number(process.env.SESSION_IDLE_MS ?? 900_000),
  queueWaitMs: Number(process.env.QUEUE_WAIT_MS ?? 300_000),
  messageRate: Number(process.env.MESSAGE_RATE ?? 30),
  messageBurst: Number(process.env.MESSAGE_BURST ?? 60),
  ipMessageRate: Number(process.env.IP_MESSAGE_RATE ?? 300),
  ipMessageBurst: Number(process.env.IP_MESSAGE_BURST ?? 600),
  ipUpgradeRate: Number(process.env.IP_UPGRADE_RATE ?? 20),
  ipUpgradeBurst: Number(process.env.IP_UPGRADE_BURST ?? 40),
  maxConnectionsPerIp: Number(process.env.MAX_CONNECTIONS_PER_IP ?? 128),
  cleanupIntervalMs: Number(process.env.CLEANUP_INTERVAL_MS ?? 5000),
});
server.listen(port, host, () => {
  console.log(`Game server listening at http://${host}:${port} (WebSocket /ws)`);
});

function shutdown() {
  void server
    .shutdown()
    .then(() => accounts?.flush())
    .catch((error: unknown) => {
      console.error("Server shutdown failed", error);
      process.exitCode = 1;
    });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
