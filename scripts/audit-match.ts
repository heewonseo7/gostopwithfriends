import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createFairMatch, verifyFairMatch } from "../apps/server/src/fairness.ts";
import { chooseBotAction } from "../packages/bots/src/index.ts";

const { values } = parseArgs({
  options: {
    demo: { type: "boolean", default: false },
    verify: { type: "string" },
    manifest: { type: "string" },
    out: { type: "string" },
    mode: { type: "string", default: "matgo" },
    rounds: { type: "string", default: "3" },
    bonuses: { type: "boolean", default: false },
  },
});
function readJson(path: string): unknown {
  if (statSync(path).size > 8 * 1024 * 1024) throw new Error("Audit file exceeds 8 MiB");
  return JSON.parse(readFileSync(path, "utf8"));
}
function writeNew(path: string, data: unknown): void {
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
}
if (values.demo && values.verify) throw new Error("Choose demo or verify");
if (values.verify) {
  const proof = readJson(values.verify);
  const manifest = values.manifest ? readJson(values.manifest) : undefined;
  const result = verifyFairMatch(proof, manifest);
  console.log(
    JSON.stringify(
      {
        ...result,
        note: result.anchored
          ? "Supplied start manifest matches. Its timing and authenticity must be established independently."
          : "Self-consistency only: no separately retained start manifest supplied.",
      },
      null,
      2,
    ),
  );
} else if (values.demo) {
  if (!values.out || !values.manifest) throw new Error("Demo requires --out and --manifest paths");
  if (values.mode !== "matgo" && values.mode !== "gostop") throw new Error("Invalid mode");
  const players = values.mode === "matgo" ? ["A", "B"] : ["A", "B", "C"];
  const fair = createFairMatch(randomUUID(), {
    mode: values.mode,
    players,
    roundLimit: Number(values.rounds),
    bonusCards: values.bonuses,
  });
  console.log("Commitment before contributions:", fair.getCommitment().serverCommitment);
  // All demo seats are local bots; real clients must supply their own entropy.
  for (const player of players) fair.contribute(player, randomBytes(32).toString("hex"));
  const manifest = fair.seal();
  writeNew(values.manifest, manifest);
  fair.start();
  for (let step = 0; step < manifest.options.roundLimit * 100; step++) {
    const view = fair.view(players[0]!);
    if (view.phase === "finished") {
      const proof = fair.reveal();
      writeNew(values.out, proof);
      console.log(JSON.stringify(verifyFairMatch(proof, manifest), null, 2));
      break;
    }
    if (view.phase === "round_over") fair.advance(view.revision);
    else {
      const actor = view.round.currentPlayer;
      fair.apply(
        actor,
        view.revision,
        chooseBotAction(fair.view(actor).round, randomInt, "random"),
      );
    }
    if (step === manifest.options.roundLimit * 100 - 1)
      throw new Error("Demo action limit exceeded");
  }
} else {
  console.log(
    "Demo: pnpm engine:audit --demo --rounds 3 --bonuses --out proof.json --manifest start.json\nVerify: pnpm engine:audit --verify proof.json --manifest start.json",
  );
}
