import { randomInt } from "node:crypto";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { runTerminalGame } from "./terminal-game.ts";
import { seededRandomInt } from "./random.ts";

const { values } = parseArgs({
  options: {
    mode: { type: "string", default: "matgo" },
    rounds: { type: "string", default: "1" },
    bonuses: { type: "boolean", default: false },
    bot: { type: "string", default: "greedy" },
    seed: { type: "string" },
    auto: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (values.help) {
  console.log(
    "pnpm engine:play --mode matgo|gostop --rounds 1 --bonuses --bot greedy|random --seed 42 --auto\nAll flags optional. Seed is for reproducible local debugging only. --auto plays every seat.",
  );
} else {
  if (values.mode !== "matgo" && values.mode !== "gostop")
    throw new Error("Mode must be matgo or gostop");
  if (values.bot !== "greedy" && values.bot !== "random")
    throw new Error("Bot must be greedy or random");
  const rounds = Number(values.rounds);
  const seed = values.seed === undefined ? undefined : Number(values.seed);
  if (
    seed !== undefined &&
    (!/^\d+$/.test(values.seed!) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
  )
    throw new Error("Seed must be a uint32");
  const dealRng = seed === undefined ? randomInt : seededRandomInt(seed);
  const botRng = seed === undefined ? randomInt : seededRandomInt((seed ^ 0x9e3779b9) >>> 0);
  if (seed !== undefined) console.log(`[DEBUG] Seed ${seed}; deterministic local game only.`);
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: process.stdin.isTTY === true,
  });
  rl.on("SIGINT", () => rl.close());
  const lines = rl[Symbol.asyncIterator]();
  try {
    await runTerminalGame(
      {
        mode: values.mode,
        players: values.mode === "matgo" ? ["You", "Bot 1"] : ["You", "Bot 1", "Bot 2"],
        roundLimit: rounds,
        bonusCards: values.bonuses,
        human: "You",
        strategy: values.bot,
        auto: values.auto,
      },
      dealRng,
      botRng,
      {
        write: (message) => console.log(message),
        read: async (prompt) => {
          process.stdout.write(prompt);
          const line = await lines.next();
          return line.done ? null : line.value;
        },
      },
    );
  } finally {
    rl.close();
  }
}
