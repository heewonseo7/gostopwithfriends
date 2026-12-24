import { expect, test } from "vitest";
import {
  runTerminalGame,
  parseSelection,
  formatBoard,
  formatActionEvent,
  cardLabel,
} from "../../../scripts/terminal-game.ts";
import type { TerminalOptions } from "../../../scripts/terminal-game.ts";
import { createMatch, getMatchView, applyMatchAction } from "@gostop/engine";
import { seededRandomInt } from "../../../scripts/random.ts";

const options: TerminalOptions = {
  mode: "matgo",
  players: ["You", "Bot 1"],
  initialDealer: "You",
  roundLimit: 1,
  human: "You",
  strategy: "greedy",
  bonusCards: true,
};

test("numbered selection rejects malformed or out of range values", () => {
  const actions = [{ type: "go" }, { type: "stop" }] as const;
  for (const bad of ["0", "3", "1x", "-1", "1e0", "", "1.5"])
    expect(parseSelection(bad, actions).type).toBe("invalid");
  expect(parseSelection(" 2 ", actions)).toEqual({ type: "action", action: { type: "stop" } });
  expect(parseSelection("?", actions).type).toBe("help");
  expect(parseSelection("a", actions).type).toBe("auto");
  expect(parseSelection("Q", actions).type).toBe("quit");
});

test("interactive game handles bad input, help, a bot-assisted action and quit", async () => {
  const messages: string[] = [];
  const inputs = ["not a move", "?", "a", "q"];
  const result = await runTerminalGame(options, seededRandomInt(0), seededRandomInt(1), {
    write: (message) => messages.push(message),
    read: async () => inputs.shift() ?? null,
  });
  expect(result.quit).toBe(true);
  expect(messages.join("\n")).toContain("Invalid selection");
  expect(messages.join("\n")).toContain("numbered legal move");
  expect(messages.join("\n")).toContain("Game exited");
  expect(result.state.revision).toBeGreaterThan(1);
});

test("EOF exits cleanly without applying a human action", async () => {
  const result = await runTerminalGame(options, seededRandomInt(0), seededRandomInt(1), {
    write: () => {},
    read: async () => null,
  });
  expect(result.quit).toBe(true);
  expect(result.state.revision).toBe(1);
  expect(result.state.history).toHaveLength(0);
});

test("auto mode plays full multi-round three-player game and prints settlements", async () => {
  const messages: string[] = [];
  const result = await runTerminalGame(
    { ...options, mode: "gostop", players: ["You", "Bot 1", "Bot 2"], roundLimit: 3, auto: true },
    seededRandomInt(123),
    seededRandomInt(321),
    {
      write: (message) => messages.push(message),
      read: async () => {
        throw new Error("Auto mode must not read input");
      },
    },
  );
  expect(result.quit).toBe(false);
  expect(result.state.phase).toBe("finished");
  expect(result.state.history).toHaveLength(3);
  expect(messages.filter((m) => m.includes("Round result:"))).toHaveLength(3);
  expect(messages.at(-1)).toContain("Match winner(s):");
});

test("terminal output uses human view and does not expose opponent bonus replacement", () => {
  for (let seed = 0; seed < 100; seed++) {
    const state = createMatch({ ...options, initialDealer: "Bot 1" }, seededRandomInt(seed));
    const action = getMatchView(state, "Bot 1").legalActions.find((a) => a.type === "claim_bonus");
    if (!action) continue;
    const before = getMatchView(state, "You");
    const replacement = state.round.board.deck[0]!;
    const next = applyMatchAction(state, "Bot 1", state.revision, action);
    const after = getMatchView(next, "You");
    expect(formatActionEvent("Bot 1", action, before, after)).not.toContain(cardLabel(replacement));
    expect(formatBoard(after, "You")).not.toContain(cardLabel(replacement));
    for (const hidden of next.round.board.players.find((p) => p.id === "Bot 1")!.hand)
      expect(formatBoard(after, "You")).not.toContain(cardLabel(hidden));
    return;
  }
  throw new Error("No bonus fixture");
});
