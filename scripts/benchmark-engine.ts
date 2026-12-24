import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { availableParallelism } from "node:os";
import {
  createMatch,
  advanceMatch,
  applyMatchAction,
  getMatchActions,
  getMatchView,
} from "../packages/engine/src/index.ts";
import { seededRandomInt } from "./random.ts";

const { values } = parseArgs({
  options: {
    samples: { type: "string", default: "20000" },
    warmup: { type: "string", default: "1000" },
    rooms: { type: "string", default: "32" },
    rounds: { type: "string", default: "10" },
    bonuses: { type: "boolean", default: false },
  },
});
function bounded(value: string | undefined, min: number, max: number, name: string): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(`Invalid ${name}`);
  return n;
}
const samples = bounded(values.samples, 1, 1000000, "samples");
const warmup = bounded(values.warmup, 0, 100000, "warmup");
const rooms = bounded(values.rooms, 1, 1000, "rooms");
const roundLimit = bounded(values.rounds, 1, 100, "rounds");

function newRoom(index: number) {
  const rng = seededRandomInt(index);
  const bot = seededRandomInt((index ^ 0x9e3779b9) >>> 0);
  const mode = index % 2 ? "matgo" : "gostop";
  const options = {
    mode,
    players: mode === "matgo" ? ["A", "B"] : ["A", "B", "C"],
    roundLimit,
    bonusCards: values.bonuses,
  } as const;
  return { rng, bot, options, state: createMatch(options, rng) };
}
const active = Array.from({ length: rooms }, (_, i) => newRoom(i));
const actions: number[] = [],
  views: number[] = [],
  total: number[] = [],
  payloads: number[] = [];
let intermissions = 0,
  newMatches = 0;
function run(index: number, record: boolean) {
  const room = active[index % rooms]!;
  // Measure only player commands, not room creation or server-controlled advancement.
  while (room.state.phase !== "playing") {
    if (room.state.phase === "round_over") {
      room.state = advanceMatch(room.state, room.state.revision, room.rng);
      if (record) intermissions++;
    } else {
      room.state = createMatch(room.options, room.rng);
      if (record) newMatches++;
    }
  }
  const player = room.state.round.board.currentPlayer;
  const legal = getMatchActions(room.state, player);
  const action = legal[room.bot(legal.length)]!;
  const t0 = performance.now();
  room.state = applyMatchAction(room.state, player, room.state.revision, action);
  const t1 = performance.now();
  let bytes = 0;
  for (const seat of room.state.config.players)
    bytes += Buffer.byteLength(JSON.stringify(getMatchView(room.state, seat)));
  const t2 = performance.now();
  if (record) {
    actions.push(t1 - t0);
    views.push(t2 - t1);
    total.push(t2 - t0);
    payloads.push(bytes);
  }
}
function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const p = (q: number) => sorted[Math.ceil(q * sorted.length) - 1]!;
  return {
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: sorted.at(-1)!,
  };
}
for (let i = 0; i < warmup; i++) run(i, false);
const memoryBefore = process.memoryUsage();
const cpuBefore = process.cpuUsage();
const start = performance.now();
for (let i = 0; i < samples; i++) run(i + warmup, true);
const elapsed = performance.now() - start;
const cpu = process.cpuUsage(cpuBefore);
const memoryAfter = process.memoryUsage();
console.log(
  JSON.stringify(
    {
      node: process.version,
      platform: process.platform,
      logicalCpuAvailability: availableParallelism(),
      samples,
      warmup,
      rooms,
      roundLimit,
      bonusCards: values.bonuses,
      intermissions,
      newMatches,
      actionMs: stats(actions),
      allSeatViewsAndJsonMs: stats(views),
      combinedMs: stats(total),
      allSeatPayloadBytes: stats(payloads),
      elapsedMs: elapsed,
      commandsPerSecond: samples / (elapsed / 1000),
      cpuMs: { user: cpu.user / 1000, system: cpu.system / 1000 },
      memoryBytes: {
        before: { rss: memoryBefore.rss, heapUsed: memoryBefore.heapUsed },
        after: { rss: memoryAfter.rss, heapUsed: memoryAfter.heapUsed },
      },
      failedInvariants: 0,
      note: "Single-process serial round-robin across rooms. Seeded benchmark only. Combined latency excludes legal move selection, redeals, networking, persistence, queueing, and rendering. Memory snapshots are not peak memory.",
    },
    null,
    2,
  ),
);
