import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { createGameServer } from "../apps/server/src/server.ts";

if (!process.send) throw new Error("Run via multiplayer:benchmark");
const server = createGameServer({
  // Only this isolated benchmark server uses relaxed limits.
  messageRate: 10_000,
  messageBurst: 10_000,
  ipMessageRate: 100_000,
  ipMessageBurst: 100_000,
  ipUpgradeRate: 10_000,
  ipUpgradeBurst: 10_000,
  maxConnectionsPerIp: 1000,
  turnMs: 120_000,
  handshakeMs: 120_000,
  readyMs: 120_000,
  reconnectGraceMs: 100,
  cleanupIntervalMs: 100,
  terminalRetentionMs: 600_000,
});
const delay = monitorEventLoopDelay({ resolution: 10 });
delay.enable();
let memoryBefore = process.memoryUsage();
let memoryPeak = { rss: memoryBefore.rss, heapUsed: memoryBefore.heapUsed };
let loopStart = performance.eventLoopUtilization();
let cpuStart = process.cpuUsage();
let start = performance.now();
function sample() {
  const m = process.memoryUsage();
  memoryPeak.rss = Math.max(memoryPeak.rss, m.rss);
  memoryPeak.heapUsed = Math.max(memoryPeak.heapUsed, m.heapUsed);
  return m;
}
const sampler = setInterval(sample, 50);
sampler.unref();

server.listen(0, "127.0.0.1");
await once(server, "listening");
process.send({ type: "ready", port: (server.address() as AddressInfo).port });
process.on("message", (message: { type: string; id: number }) => {
  const { type, id } = message;
  if (type === "begin") {
    memoryBefore = process.memoryUsage();
    memoryPeak = { rss: memoryBefore.rss, heapUsed: memoryBefore.heapUsed };
    delay.reset();
    loopStart = performance.eventLoopUtilization();
    cpuStart = process.cpuUsage();
    start = performance.now();
    process.send?.({ type, id, data: server.diagnostics() });
  } else if (type === "end") {
    const memoryAfter = sample();
    const cpu = process.cpuUsage(cpuStart);
    const elapsedMs = performance.now() - start;
    const loop = performance.eventLoopUtilization(loopStart);
    process.send?.({
      type,
      id,
      data: {
        elapsedMs,
        cpuMs: (cpu.user + cpu.system) / 1000,
        eventLoopUtilization: loop.utilization,
        eventLoopDelayMs: delay.count
          ? {
              samples: delay.count,
              mean: delay.mean / 1e6,
              p50: delay.percentile(50) / 1e6,
              p95: delay.percentile(95) / 1e6,
              p99: delay.percentile(99) / 1e6,
              max: delay.max / 1e6,
            }
          : null,
        memoryBytes: {
          before: { rss: memoryBefore.rss, heapUsed: memoryBefore.heapUsed },
          sampledPeak: memoryPeak,
          after: { rss: memoryAfter.rss, heapUsed: memoryAfter.heapUsed },
        },
        resources: server.diagnostics(),
      },
    });
  } else if (type === "status") {
    process.send?.({ type, id, data: server.diagnostics() });
  }
});
async function shutdown() {
  clearInterval(sampler);
  delay.disable();
  await server.shutdown();
  process.exit(0);
}
process.on("disconnect", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
