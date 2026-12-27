import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { setTimeout as pause } from "node:timers/promises";
import { availableParallelism, platform, arch } from "node:os";
import { connectClient, prepareMatch } from "./network-load-client.ts";
import type { ActionSample } from "./network-load-client.ts";

const { values } = parseArgs({
  options: {
    rooms: { type: "string", default: "32" },
    rounds: { type: "string", default: "3" },
    warmup: { type: "string", default: "4" },
    mode: { type: "string", default: "mixed" },
    bonuses: { type: "boolean", default: false },
    "think-ms": { type: "string", default: "0" },
  },
});
function bounded(value: string | undefined, min: number, max: number, name: string) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw new Error(`Invalid --${name} (expected ${min}–${max})`);
  return n;
}
const rooms = bounded(values.rooms, 1, 200, "rooms");
const rounds = bounded(values.rounds, 1, 20, "rounds");
const warmup = bounded(values.warmup, 0, 16, "warmup");
const thinkMs = bounded(values["think-ms"], 0, 1000, "think-ms");
const inputMode = values.mode;
if (inputMode !== "mixed" && inputMode !== "matgo" && inputMode !== "gostop")
  throw new Error("Invalid --mode");
const mode = inputMode;

interface Resources {
  rooms: number;
  sessions: number;
  connectedSessions: number;
  activeRooms: number;
  retainedReceipts: number;
  sockets: number;
  leases: number;
  peerRecords: number;
  pendingPongs: number;
}
interface ServerMetrics {
  elapsedMs: number;
  cpuMs: number;
  eventLoopUtilization: number;
  eventLoopDelayMs: unknown;
  memoryBytes: unknown;
  resources: Resources;
}
interface Reply {
  type: string;
  id?: number;
  port?: number;
  data?: unknown;
}

const child = fork(fileURLToPath(new URL("./network-load-server.ts", import.meta.url)), [], {
  stdio: ["ignore", "ignore", "inherit", "ipc"],
});
let id = 0;
function receive(predicate: (message: Reply) => boolean): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("Server IPC timeout")), 30_000);
    function finish(error: Error | null, message?: Reply) {
      clearTimeout(timer);
      child.off("message", listener);
      child.off("exit", exited);
      child.off("error", errored);
      if (error) reject(error);
      else resolve(message!);
    }
    function listener(raw: unknown) {
      const message = raw as Reply;
      if (predicate(message)) finish(null, message);
    }
    function exited() {
      finish(new Error("Benchmark server exited"));
    }
    function errored(error: Error) {
      finish(error);
    }
    child.on("message", listener);
    child.once("exit", exited);
    child.once("error", errored);
  });
}
async function ask<T>(type: string): Promise<T> {
  const requestId = ++id;
  const response = receive((m) => m.type === type && m.id === requestId);
  child.send({ type, id: requestId });
  return (await response).data as T;
}
function stats(values: readonly number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const p = (n: number) => sorted[Math.ceil(n * sorted.length) - 1]!;
  return {
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: sorted.at(-1)!,
  };
}
async function awaitCleanup() {
  const deadline = performance.now() + 10_000;
  let state: Resources;
  do {
    state = await ask<Resources>("status");
    if (
      state.rooms === 0 &&
      state.sessions === 0 &&
      state.sockets === 0 &&
      state.leases === 0 &&
      state.retainedReceipts === 0 &&
      state.activeRooms === 0 &&
      state.connectedSessions === 0 &&
      state.pendingPongs === 0
    )
      return state;
    await pause(50);
  } while (performance.now() < deadline);
  throw new Error(`Cleanup incomplete: ${JSON.stringify(state)}`);
}
async function wave(url: string, count: number, roundLimit: number, measured: boolean) {
  const modes: ("matgo" | "gostop")[] = Array.from({ length: count }, (_, i) =>
    mode === "mixed" ? (i % 2 ? "matgo" : "gostop") : mode,
  );
  const groups = modes.map((m) =>
    Array.from({ length: m === "matgo" ? 2 : 3 }, () => connectClient(url)),
  );
  const clients = groups.flat();
  try {
    const setupStart = performance.now();
    await Promise.all(clients.map((c) => c.open()));
    const matches = await Promise.all(
      groups.map((g, i) => prepareMatch(g, modes[i]!, roundLimit, values.bonuses ?? false, i + 1)),
    );
    const setupMs = performance.now() - setupStart;
    const samples: ActionSample[] = [];
    const before = measured ? await ask<Resources>("begin") : null;
    if (before && (before.rooms !== count || before.connectedSessions !== clients.length))
      throw new Error("Concurrent room count mismatch");
    const trafficBefore = clients.map((c) => c.traffic());
    const start = performance.now();
    const actions = (
      await Promise.all(
        matches.map((m) =>
          m.play(
            (s) => {
              if (measured) samples.push(s);
            },
            measured ? thinkMs : 0,
          ),
        ),
      )
    ).reduce((a, b) => a + b, 0);
    const elapsedMs = performance.now() - start;
    const trafficAfter = clients.map((c) => c.traffic());
    const serverMetrics = measured ? await ask<ServerMetrics>("end") : null;
    const verifyStart = performance.now();
    // Verify outside the measured gameplay window to avoid competing with live play.
    await Promise.all(matches.map((m) => m.verify()));
    const proofVerificationMs = performance.now() - verifyStart;
    await Promise.all(matches.map((m) => m.leave()));
    for (const client of clients) client.close();
    const cleaned = await awaitCleanup();
    if (!measured) return null;
    if (samples.length !== actions) throw new Error("Missing action samples");
    return {
      configuration: {
        rooms: count,
        clients: clients.length,
        mode,
        rounds: roundLimit,
        bonuses: !!values.bonuses,
        warmupRooms: warmup,
        thinkMs,
      },
      environment: {
        node: process.version,
        platform: platform(),
        arch: arch(),
        availableParallelism: availableParallelism(),
        transport: "loopback WebSocket, separate server process",
      },
      setupMs,
      gameplay: {
        actions,
        completedMatches: count,
        completedRounds: count * roundLimit,
        elapsedMs,
        actionsPerSecond: actions / (elapsedMs / 1000),
        acknowledgementMs: stats(samples.map((s) => s.ackMs)),
        allViewsMs: stats(samples.map((s) => s.allViewsMs)),
        allViewsBytesPerAction: stats(samples.map((s) => s.viewBytes)),
        sentTextBytes: trafficAfter.reduce((sum, t, i) => sum + t.sent - trafficBefore[i]!.sent, 0),
        receivedTextBytes: trafficAfter.reduce(
          (sum, t, i) => sum + t.received - trafficBefore[i]!.received,
          0,
        ),
      },
      server: serverMetrics,
      verification: { verifiedProofs: count, proofVerificationMs, cleanup: cleaned },
    };
  } finally {
    for (const client of clients) client.close();
  }
}

try {
  const ready = await receive((m) => m.type === "ready");
  if (!ready.port) throw new Error("Missing server port");
  const url = `ws://127.0.0.1:${ready.port}/ws`;
  if (warmup) {
    console.error(`Warming up ${warmup} rooms...`);
    await wave(url, warmup, 1, false);
  }
  console.error(`Running ${rooms} concurrent rooms, ${rounds} rounds per match...`);
  const result = await wave(url, rooms, rounds, true);
  console.log(JSON.stringify(result, null, 2));
} finally {
  if (child.connected) child.disconnect();
  if (child.exitCode === null && child.signalCode === null) {
    const kill = setTimeout(() => child.kill("SIGKILL"), 5000);
    kill.unref();
    await new Promise<void>((resolve) => child.once("exit", () => resolve()));
    clearTimeout(kill);
  }
}
