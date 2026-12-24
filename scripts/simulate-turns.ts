import { parseArgs } from "node:util";
import { performance } from "node:perf_hooks";
import {
  createDeck,
  deal,
  startRound,
  getLegalActions,
  applyTurnAction,
  advanceUnscored,
} from "../packages/engine/src/index.ts";
import { seededRandomInt } from "./random.ts";

const { values } = parseArgs({ options: { games: { type: "string", default: "10000" } } });
const games = Number(values.games);
if (!Number.isSafeInteger(games) || games < 1 || games > 0xffffffff)
  throw new Error("Invalid games");
const specialCounts: Record<string, number> = {};
let exhausted = 0,
  openingExceptions = 0,
  actions = 0;
const start = performance.now();
for (let seed = 0; seed < games; seed++) {
  const rng = seededRandomInt(seed);
  const mode = seed % 2 === 0 ? "matgo" : "gostop";
  const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
  let state = startRound(
    deal({ mode, players, dealer: players[seed % players.length]!, deck: createDeck(rng) }),
  );
  if (state.phase !== "play_card") {
    openingExceptions++;
    continue;
  }
  try {
    for (let step = 0; step < 100 && state.phase !== "exhausted"; step++) {
      if (state.phase === "turn_complete") {
        for (const event of state.lastTurn!.specials)
          specialCounts[event.kind] = (specialCounts[event.kind] ?? 0) + 1;
        state = advanceUnscored(state);
      } else {
        const legal = getLegalActions(state, state.currentPlayer);
        if (!legal.length) throw new Error("No legal actions");
        state = applyTurnAction(state, state.currentPlayer, legal[rng(legal.length)]!);
        actions++;
      }
    }
    if (state.phase !== "exhausted" || state.players.flatMap((p) => p.captured).length !== 48)
      throw new Error("Incomplete simulation");
    exhausted++;
  } catch (error) {
    console.error(JSON.stringify({ seed, mode, state }, null, 2));
    throw error;
  }
}
console.log(
  JSON.stringify(
    {
      deals: games,
      unscoredRoundsExhausted: exhausted,
      openingExceptions,
      actions,
      failedInvariants: 0,
      specialCounts,
      elapsedMs: Number((performance.now() - start).toFixed(2)),
      note: "Unscored capture simulations only; no payout or Go/Stop.",
    },
    null,
    2,
  ),
);
