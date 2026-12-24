import { parseArgs } from "node:util";
import { performance } from "node:perf_hooks";
import {
  createDeck,
  deal,
  startScoredRound,
  getRoundActions,
  applyRoundAction,
} from "../packages/engine/src/index.ts";
import { seededRandomInt } from "./random.ts";

const { values } = parseArgs({
  allowNegative: true,
  options: {
    games: { type: "string", default: "10000" },
    bonuses: { type: "boolean", default: false },
    exceptions: { type: "boolean", default: true },
  },
});
const games = Number(values.games);
if (!Number.isSafeInteger(games) || games < 1 || games > 0xffffffff)
  throw new Error("Invalid games");
let bonusClaims = 0,
  redeals = 0,
  go = 0,
  stop = 0,
  actions = 0,
  transfers = 0,
  openingQuads = 0,
  draws = 0,
  shakes = 0,
  bombs = 0,
  drawOnlyTurns = 0,
  threePpeok = 0,
  heodang = 0,
  sideAwards = 0,
  firstThreePpeokSeed: number | null = null,
  firstHeodangSeed: number | null = null,
  firstAwardedDrawSeed: number | null = null;
const start = performance.now();
for (let seed = 0; seed < games; seed++) {
  const rng = seededRandomInt(seed);
  const mode = seed % 2 ? "matgo" : "gostop";
  const players = mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
  let state = startScoredRound(
    deal({
      mode,
      players,
      dealer: players[seed % players.length]!,
      deck: createDeck(rng, values.bonuses),
      bonusCards: values.bonuses,
    }),
    false,
    values.exceptions ? undefined : "none",
  );
  if (state.phase === "redeal_required") {
    redeals++;
    continue;
  }
  try {
    for (let step = 0; step < 100 && state.phase !== "finished"; step++) {
      const legal = getRoundActions(state, state.board.currentPlayer);
      if (!legal.length) throw new Error("No legal actions");
      const action = legal[rng(legal.length)]!;
      if (action.type === "claim_bonus") bonusClaims++;
      if (action.type === "go") go++;
      if (action.type === "stop") stop++;
      if (action.type === "shake") shakes++;
      if (action.type === "bomb") bombs++;
      if (action.type === "draw_only") drawOnlyTurns++;
      state = applyRoundAction(state, state.board.currentPlayer, action);
      if (action.type !== "go" && action.type !== "stop") transfers += state.lastTransfers.length;
      actions++;
    }
    if (state.phase !== "finished" || !state.result) throw new Error("Unfinished round");
    if (state.result.reason === "opening_quads") openingQuads++;
    if (state.result.reason === "nagari") {
      draws++;
      if (state.result.sideAwards?.length) firstAwardedDrawSeed ??= seed;
    }
    if (state.result.reason === "three_ppeok") {
      threePpeok++;
      firstThreePpeokSeed ??= seed;
    }
    if (state.result.reason === "heodang") {
      heodang++;
      firstHeodangSeed ??= seed;
    }
    sideAwards += state.result.sideAwards?.length ?? 0;
  } catch (error) {
    console.error(JSON.stringify({ seed, mode, state }, null, 2));
    throw error;
  }
}
console.log(
  JSON.stringify(
    {
      deals: games,
      bonusCards: values.bonuses,
      bonusClaims,
      completed: games - redeals,
      redeals,
      openingQuads,
      draws,
      exceptionalRules: values.exceptions,
      threePpeok,
      heodang,
      sideAwards,
      firstThreePpeokSeed,
      firstHeodangSeed,
      firstAwardedDrawSeed,
      go,
      stop,
      actions,
      piTransfers: transfers,
      shakes,
      bombs,
      drawOnlyTurns,
      failedInvariants: 0,
      elapsedMs: Number((performance.now() - start).toFixed(2)),
      note: "Provisional points-only scoring; shake and bomb enabled; optional bonus cards; mode-specific exception presets.",
    },
    null,
    2,
  ),
);
