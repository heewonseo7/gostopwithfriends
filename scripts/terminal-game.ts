import {
  advanceMatch,
  applyMatchAction,
  createMatch,
  getCard,
  getMatchView,
} from "../packages/engine/src/index.ts";
import type {
  CardId,
  MatchOptions,
  MatchState,
  RandomInt,
  RoundAction,
  RoundResult,
} from "../packages/engine/src/index.ts";
import { chooseBotAction } from "../packages/bots/src/index.ts";
import type { BotStrategy } from "../packages/bots/src/index.ts";

export type MatchView = ReturnType<typeof getMatchView>;

export interface TerminalOptions extends MatchOptions {
  readonly human: string;
  readonly strategy: BotStrategy;
  readonly auto?: boolean;
}

export interface TerminalIO {
  readonly write: (message: string) => void;
  readonly read: (prompt: string) => Promise<string | null>;
}

const categories = {
  gwang: "광 / bright",
  yeol: "열끗 / animal",
  tti: "띠 / ribbon",
  pi: "피 / junk",
};

export function cardLabel(id: CardId): string {
  const card = getCard(id);
  return card.month === 0
    ? card.name
    : `${card.month} ${card.name} (${card.category === "pi" && card.piValue > 1 ? `${card.piValue} 피` : categories[card.category]})`;
}

function cardList(ids: readonly CardId[]): string {
  return ids.length ? ids.map(cardLabel).join(" | ") : "—";
}

export function actionLabel(action: RoundAction): string {
  switch (action.type) {
    case "play_card":
      return `Play ${cardLabel(action.card)}${action.target ? ` → ${cardLabel(action.target)}` : ""}`;
    case "choose_match":
      return `Capture ${cardLabel(action.target)}`;
    case "claim_bonus":
      return `Claim ${cardLabel(action.card)} and draw replacement`;
    case "shake":
      return `Shake (흔들기) and play ${cardLabel(action.card)}`;
    case "bomb":
      return `Bomb (폭탄), month ${action.month}`;
    case "draw_only":
      return "Draw only (use bomb credit)";
    case "go":
      return "Go (고) — continue";
    case "stop":
      return "Stop (스톱) — end the round";
  }
}

export function formatBoard(view: MatchView, human: string): string {
  const round = view.round;
  const scores = round.scores.map(({ id, score, declaration }) => {
    const standing = view.standings.find((s) => s.id === id)!;
    const count = round.players.find((p) => p.id === id)!.handCount;
    return `  ${id}: ${score.total} pts [bright ${score.counts.gwang} / animal ${score.counts.yeol} / ribbon ${score.counts.tti} / pi ${score.counts.pi}] | Go ${declaration.goCount} | hand ${count} | match ${standing.points >= 0 ? "+" : ""}${standing.points}`;
  });
  const captures = round.players.map((p) => `  ${p.id}: ${cardList(p.captured)}`);
  const stacks = round.stacks.map(
    (s) =>
      `  Month ${s.month} (owner: ${s.owner ?? "opening"}${s.bonusCards?.length ? `, bonus: ${cardList(s.bonusCards)}` : ""})`,
  );
  const revealed = round.abilities
    .filter((a) => a.id !== human && a.revealed.length)
    .map((a) => `  ${a.id}: ${cardList(a.revealed)}`);
  return [
    "",
    `== Round ${view.roundNumber}/${view.config.roundLimit} | ${view.config.mode} | revision ${view.revision} ==`,
    `Dealer: ${round.dealer} | Turn: ${round.currentPlayer} | Stock: ${round.deckCount} | Phase: ${round.phase}`,
    ...(round.previousDraw ? ["Nagari carryover: next decisive settlement ×2"] : []),
    ...(view.dealAttempts > 1 ? [`Redeals: ${view.dealAttempts - 1}`] : []),
    "Scores:",
    ...scores,
    "Table:",
    `  ${cardList(round.table)}`,
    ...(stacks.length ? ["Ppeok stacks:", ...stacks] : []),
    ...(revealed.length ? ["Publicly revealed:", ...revealed] : []),
    "Captured:",
    ...captures,
    `Your hand (${human}):`,
    `  ${cardList(round.hand)}`,
    ...(round.pending
      ? [`Stock card awaiting capture choice: ${cardLabel(round.pending.card)}`]
      : []),
  ].join("\n");
}

function signed(points: number): string {
  return points >= 0 ? `+${points}` : String(points);
}

export function formatResult(result: RoundResult): string {
  return [
    `Round result: ${result.reason.replaceAll("_", " ")}${result.winners.length ? ` — winner: ${result.winners.join(", ")}` : " — draw"}`,
    ...result.liabilities.map(
      (l) =>
        `  ${l.payer} owes ${l.points} pts [base ${l.base}, go +${l.goBonus}${l.multipliers.map((m) => `, ${m.reason} ×${m.factor}`).join("")}]`,
    ),
    ...(result.sideAwards ?? []).map(
      (a) => `  Side award: ${a.recipient} ${a.reason} +${a.pointsPerOpponent} per opponent`,
    ),
    `  Round points: ${result.points.map((p) => `${p.id} ${signed(p.delta)}`).join(" | ")}`,
  ].join("\n");
}

// Log only the selected action and information already public after it resolves.
export function formatActionEvent(
  actor: string,
  action: RoundAction,
  before: MatchView,
  after: MatchView,
): string {
  const lines = [`${actor}: ${actionLabel(action)}`];
  const record = after.round.lastTurn;
  if (action.type === "claim_bonus") lines.push("  Replacement drawn privately.");
  else if (action.type === "choose_match" && record) {
    const old = new Set(before.round.lastTurn?.captured ?? []);
    const added = record.captured.filter((id) => !old.has(id));
    if (added.length) lines.push(`  Captured: ${cardList(added)}`);
  } else if (action.type !== "go" && action.type !== "stop" && record) {
    if (action.type === "bomb") lines.push(`  Played: ${cardList(record.playedCards)}`);
    if (record.revealed.length) lines.push(`  Revealed: ${cardList(record.revealed)}`);
    lines.push(`  Drew: ${cardLabel(record.drawn)}`);
    if (record.stockBonuses?.length)
      lines.push(`  Stock bonuses: ${cardList(record.stockBonuses)}`);
    if (record.captured.length) lines.push(`  Captured: ${cardList(record.captured)}`);
    if (record.specials.length)
      lines.push(`  Special: ${record.specials.map((s) => s.kind).join(", ")}`);
    if (after.round.pending) lines.push("  Waiting for stock match selection.");
  }
  if (action.type !== "go" && action.type !== "stop" && action.type !== "claim_bonus") {
    for (const transfer of after.round.lastTransfers)
      lines.push(`  Pi transfer: ${transfer.from} → ${transfer.to}: ${cardList(transfer.cards)}`);
  }
  const prior = before.round.exceptions.awards.length;
  for (const award of after.round.exceptions.awards.slice(prior))
    lines.push(
      `  Side award: ${award.recipient} +${award.pointsPerOpponent} per opponent (${award.reason})`,
    );
  lines.push(`  Scores: ${after.round.scores.map((p) => `${p.id} ${p.score.total}`).join(" | ")}`);
  return lines.join("\n");
}

export function parseSelection(
  input: string,
  legal: readonly RoundAction[],
): { type: "action"; action: RoundAction } | { type: "auto" | "quit" | "help" | "invalid" } {
  const value = input.trim().toLowerCase();
  if (value === "q" || value === "quit") return { type: "quit" };
  if (value === "a" || value === "auto") return { type: "auto" };
  if (value === "?" || value === "help") return { type: "help" };
  if (/^\d+$/.test(value)) {
    const index = Number(value) - 1;
    if (Number.isSafeInteger(index) && index >= 0 && index < legal.length)
      return { type: "action", action: legal[index]! };
  }
  return { type: "invalid" };
}

export async function runTerminalGame(
  options: TerminalOptions,
  dealRng: RandomInt,
  botRng: RandomInt,
  io: TerminalIO,
): Promise<{ state: MatchState; quit: boolean }> {
  if (!options.players.includes(options.human)) throw new Error("Human seat must be in match");
  let state = createMatch(options, dealRng);
  const view = () => getMatchView(state, options.human);
  const quit = () => {
    io.write("Game exited. No unfinished round was settled.");
    return { state, quit: true };
  };
  let steps = 0;
  io.write(`Go-Stop terminal | ${options.strategy} bots | points only`);
  if (
    options.auto ||
    state.round.board.currentPlayer !== options.human ||
    state.phase !== "playing"
  )
    io.write(formatBoard(view(), options.human));
  while (true) {
    if (state.phase !== "playing") {
      io.write(formatResult(state.round.result!));
      io.write(
        `Match standings: ${view()
          .standings.map((p) => `${p.id} ${signed(p.points)}`)
          .join(" | ")}`,
      );
      if (state.phase === "finished") {
        io.write(`Match winner(s): ${view().winners.join(", ")}`);
        return { state, quit: false };
      }
      if (!options.auto) {
        while (true) {
          const answer = await io.read("Enter for next round, q to quit: ");
          if (answer === null || ["q", "quit"].includes(answer.trim().toLowerCase())) return quit();
          if (!answer.trim()) break;
          io.write("Press Enter or q.");
        }
      }
      state = advanceMatch(state, state.revision, dealRng);
      if (
        options.auto ||
        state.round.board.currentPlayer !== options.human ||
        state.phase !== "playing"
      )
        io.write(formatBoard(view(), options.human));
      continue;
    }

    const actor = state.round.board.currentPlayer;
    const actorView = getMatchView(state, actor);
    const before = view();
    const legal = actorView.legalActions;
    if (!legal.length) throw new Error("No legal terminal actions");
    let action: RoundAction;
    if (options.auto || actor !== options.human)
      action = chooseBotAction(actorView.round, botRng, options.strategy);
    else {
      io.write(formatBoard(before, options.human));
      io.write(legal.map((move, i) => `  ${i + 1}. ${actionLabel(move)}`).join("\n"));
      while (true) {
        const answer = await io.read("Choose a number, a (auto), ? (help), q (quit): ");
        if (answer === null) return quit();
        const selection = parseSelection(answer, legal);
        if (selection.type === "quit") return quit();
        if (selection.type === "action") {
          action = selection.action;
          break;
        }
        if (selection.type === "auto") {
          action = chooseBotAction(actorView.round, botRng, options.strategy);
          break;
        }
        if (selection.type === "help")
          io.write(
            "Choose a numbered legal move. Both choices for ambiguous matches are listed. 'a' lets the bot choose this action; 'q' exits.",
          );
        else io.write("Invalid selection. Enter a listed number.");
      }
    }
    state = applyMatchAction(state, actor, state.revision, action);
    io.write(formatActionEvent(actor, action, before, view()));
    if (++steps > state.config.roundLimit * 100) throw new Error("Terminal action limit exceeded");
  }
}
