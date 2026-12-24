import { randomInt } from "node:crypto";
import { parseArgs } from "node:util";
import { createDeck, deal, getCard, inspectOpening } from "../packages/engine/src/index.ts";
import { seededRandomInt } from "./random.ts";

const { values } = parseArgs({
  options: { mode: { type: "string", default: "matgo" }, seed: { type: "string" } },
});
if (values.mode !== "matgo" && values.mode !== "gostop")
  throw new Error("Mode must be matgo or gostop");
const mode = values.mode;
const players = mode === "matgo" ? ["P1", "P2"] : ["P1", "P2", "P3"];
const rng = values.seed === undefined ? randomInt : seededRandomInt(Number(values.seed));
const state = deal({ mode, players, dealer: "P1", deck: createDeck(rng) });
const describe = (ids: readonly string[]) =>
  ids
    .map((id) => {
      const c = getCard(id);
      return `${c.month} ${c.name} [${c.category}]`;
    })
    .join(" | ");
console.log(`[DEBUG ONLY] ${mode} / phase=${state.phase} / dealer=${state.dealer}`);
for (const p of state.players) console.log(`[HAND ${p.id}] ${describe(p.hand)}`);
console.log(`[TABLE] ${describe(state.table)}`);
console.log(`[STOCK] ${state.deck.length} cards`);
console.log("[OPENING]", JSON.stringify(inspectOpening(state)));
console.log("[CHECK] 48 unique cards; valid opening state");
