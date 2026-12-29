import { getCard } from "../../../packages/engine/src/cards.ts";
import type { CardCategory, CardId } from "../../../packages/engine/src/cards.ts";
import type {
  ScoreBreakdown,
  RoundResult,
  Multiplier,
} from "../../../packages/engine/src/scoring.ts";
import type { SideAward } from "../../../packages/engine/src/exceptions.ts";
import type { RoomSnapshot } from "../../../packages/protocol/src/index.ts";

export const captureCategories = [
  { key: "gwang", label: "Gwang · 광", description: "Brights" },
  { key: "yeol", label: "Yeol · 열끗", description: "Animals" },
  { key: "tti", label: "Tti · 띠", description: "Ribbons" },
  { key: "pi", label: "Pi · 피", description: "Plain cards" },
] as const;

const combinationLabels = {
  godori: "Godori · 고도리",
  hongdan: "Hongdan · 홍단",
  chodan: "Chodan · 초단",
  cheongdan: "Cheongdan · 청단",
} as const;

export const resultLabels: Record<RoundResult["reason"], string> = {
  stop: "Stop",
  nagari: "Nagari · Draw",
  opening_quads: "Opening four of a month",
  three_ppeok: "Three ppeok · 삼뻑",
  heodang: "Heodang · 허당",
};

export const multiplierLabels: Record<Multiplier["reason"], string> = {
  go: "Go",
  pi_bak: "Pi-bak · 피박",
  gwang_bak: "Gwang-bak · 광박",
  meong_dda: "Meong-dda · 멍따",
  go_bak: "Go-bak · 고박",
  nagari: "Nagari carryover",
  shake: "Shake · 흔들기",
  bomb: "Bomb · 폭탄",
};

export const sideAwardLabels: Record<SideAward["reason"], string> = {
  first_ppeok: "First ppeok",
  second_ppeok: "Second ppeok",
  third_consecutive_ppeok: "Third consecutive ppeok",
};

export function signedPoints(points: number): string {
  return points > 0 ? `+${points}` : String(points);
}

// The engine lists everyone sharing the highest match total. A draw in
// the last round alone doesn't erase an earlier lead or a side award.
export function isMatchDraw(view: NonNullable<RoomSnapshot["view"]>) {
  return view.winners.length > 1 && view.winners.length === view.config.players.length;
}

// Retain the original seat order after a player leaves a completed room.
export function playerName(room: RoomSnapshot, id: string): string {
  const bot = room.botPlayers?.indexOf(id) ?? -1;
  if (bot >= 0) return bot === 0 ? "Crane · Bot" : "Deer · Bot";
  const seats = room.view?.config.players ?? room.commitment?.options.players ?? room.players;
  const index = seats.indexOf(id);
  return `${index < 0 ? "Former player" : `Player ${index + 1}`}${room.self === id ? " (you)" : ""}`;
}

// Only classify visible card IDs. Counts, scores and the cup allocation come from the server.
export function captureDisplay(ids: readonly CardId[], score: ScoreBreakdown) {
  const groups: Record<CardCategory, CardId[]> = { gwang: [], yeol: [], tti: [], pi: [] };
  for (const id of ids) {
    const card = getCard(id);
    const category = card.tags.includes("cup") && score.cupAs === "pi" ? "pi" : card.category;
    groups[category].push(id);
  }
  return {
    categories: captureCategories.map((category) => ({
      ...category,
      cards: groups[category.key],
      count: score.counts[category.key],
      points: score[category.key],
    })),
    combinations: (Object.keys(combinationLabels) as (keyof typeof combinationLabels)[])
      .filter((key) => score[key] > 0)
      .map((key) => ({ key, label: combinationLabels[key], points: score[key] })),
  };
}

// Keep the highest-value scoring group together. Named sets win ties.
// This uses only public captures and the server's score, including its cup choice.
export function scoringGroups(ids: readonly CardId[], score: ScoreBreakdown) {
  const display = captureDisplay(ids, score);
  const sets = display.combinations.map(({ key, label, points }) => ({
    label: label.split(" · ")[0]!,
    points,
    cards: ids.filter((id) => getCard(id).tags.includes(key)),
  }));
  const categories = display.categories
    .filter((c) => c.points > 0)
    .map((c) => ({
      label: c.description,
      points: c.points,
      cards: c.cards,
    }));
  return [...sets, ...categories].sort((a, b) => b.points - a.points);
}

export function explainMultiplier(
  reason: Multiplier["reason"],
  mode: RoomSnapshot["settings"]["mode"],
) {
  const reasons = {
    go: "Each Go after the second doubles the score.",
    pi_bak: `Fewer than ${mode === "matgo" ? 8 : 5} pi units against a plain-card score.`,
    gwang_bak: "No brights against a scoring set of brights.",
    meong_dda: "The winner collected at least seven animals.",
    go_bak: "The losing player called Go.",
    nagari: "The previous round ended in a draw.",
    shake: "Each Shake by the winner doubles the score.",
    bomb: "Each Bomb by the winner doubles the score.",
  };
  return reasons[reason];
}
