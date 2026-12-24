import { parseArgs } from "node:util";
import { performance } from "node:perf_hooks";
import {
  createMatch,
  applyMatchAction,
  advanceMatch,
  getMatchActions,
  getMatchWinners,
  matchStandings,
} from "../packages/engine/src/index.ts";
import { seededRandomInt } from "./random.ts";

const { values } = parseArgs({
  options: {
    matches: { type: "string", default: "1000" },
    rounds: { type: "string", default: "10" },
    bonuses: { type: "boolean", default: false },
  },
});
const matches = Number(values.matches);
const roundLimit = Number(values.rounds);
if (!Number.isSafeInteger(matches) || matches < 1 || matches > 0xffffffff)
  throw new Error("Invalid match count");
if (!Number.isSafeInteger(roundLimit) || roundLimit < 1 || roundLimit > 100)
  throw new Error("Invalid round limit");

let completedRounds = 0,
  redeals = 0,
  draws = 0,
  carryovers = 0,
  ties = 0,
  actions = 0,
  advances = 0,
  maxNagariStreak = 0;
const start = performance.now();
for (let seed = 0; seed < matches; seed++) {
  const rng = seededRandomInt(seed);
  const botRng = seededRandomInt((seed ^ 0x9e3779b9) >>> 0);
  const mode = seed % 2 ? "matgo" : "gostop";
  const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
  let state = createMatch({ mode, players, roundLimit, bonusCards: values.bonuses }, rng);
  try {
    for (let step = 0; step < roundLimit * 100 && state.phase !== "finished"; step++) {
      if (state.phase === "round_over") {
        state = advanceMatch(state, state.revision, rng);
        advances++;
      } else {
        const player = state.round.board.currentPlayer;
        const legal = getMatchActions(state, player);
        if (!legal.length) throw new Error("No legal match actions");
        state = applyMatchAction(state, player, state.revision, legal[botRng(legal.length)]!);
        actions++;
      }
    }
    if (state.phase !== "finished" || state.history.length !== roundLimit)
      throw new Error("Incomplete match");
    if (matchStandings(state).reduce((sum, p) => sum + p.points, 0) !== 0)
      throw new Error("Non-zero-sum match");
    if (getMatchWinners(state).length > 1) ties++;
    let streak = 0;
    for (const entry of state.history) {
      completedRounds++;
      redeals += entry.dealAttempts - 1;
      if (entry.previousDraw) carryovers++;
      if (entry.result.reason === "nagari") {
        draws++;
        streak++;
      } else streak = 0;
      maxNagariStreak = Math.max(maxNagariStreak, streak);
    }
  } catch (error) {
    console.error(JSON.stringify({ seed, mode, state }, null, 2));
    throw error;
  }
}
console.log(
  JSON.stringify(
    {
      matches,
      roundLimit,
      bonusCards: values.bonuses,
      completedRounds,
      redeals,
      draws,
      carryovers,
      maxNagariStreak,
      ties,
      actions,
      advances,
      failedInvariants: 0,
      elapsedMs: Number((performance.now() - start).toFixed(2)),
    },
    null,
    2,
  ),
);
