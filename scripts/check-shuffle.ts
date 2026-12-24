import { randomInt } from "node:crypto";
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { measureShuffle } from "./shuffle-diagnostics.ts";

const { values } = parseArgs({
  options: {
    games: { type: "string", default: "100000" },
    bonuses: { type: "boolean", default: false },
  },
});
const start = performance.now();
const result = measureShuffle(Number(values.games), randomInt, values.bonuses);
const elapsed = performance.now() - start;
console.log(
  JSON.stringify(
    {
      ...result,
      source: "node:crypto.randomInt",
      elapsedMs: Number(elapsed.toFixed(2)),
      meanMsPerDeal: elapsed / result.deals,
      note: "Descriptive statistics only. Position tests are dependent; no p-value or fairness certification. Ordered pair counts use the first two cards only. Duplicate count uses SHA-256 deck fingerprints.",
    },
    null,
    2,
  ),
);
