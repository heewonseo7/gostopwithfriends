import { getCard } from "./cards.ts";
import type { CardId, CardTag } from "./cards.ts";
import type { GameMode } from "./rules.ts";
import type { PlayerId } from "./state.ts";
import type { ExceptionReason, SideAward } from "./exceptions.ts";

export interface ScoreBreakdown {
  readonly gwang: number;
  readonly yeol: number;
  readonly godori: number;
  readonly tti: number;
  readonly hongdan: number;
  readonly chodan: number;
  readonly cheongdan: number;
  readonly pi: number;
  readonly total: number;
  readonly counts: {
    readonly gwang: number;
    readonly yeol: number;
    readonly tti: number;
    readonly pi: number;
  };
  readonly cupAs: "yeol" | "pi" | null;
}

function scoreWithCup(ids: readonly CardId[], cupAs: ScoreBreakdown["cupAs"]): ScoreBreakdown {
  const cards = ids.map(getCard);
  const gwangCards = cards.filter((c) => c.category === "gwang");
  const yeolCards = cards.filter(
    (c) => c.category === "yeol" && !(cupAs === "pi" && c.tags.includes("cup")),
  );
  const ttiCards = cards.filter((c) => c.category === "tti");
  const piCount = cards.reduce(
    (sum, c) => sum + c.piValue + (cupAs === "pi" ? c.alternatePiValue : 0),
    0,
  );
  const counts = {
    gwang: gwangCards.length,
    yeol: yeolCards.length,
    tti: ttiCards.length,
    pi: piCount,
  };
  const tagged = (tag: CardTag) => cards.filter((c) => c.tags.includes(tag)).length;
  const gwang =
    counts.gwang === 5
      ? 15
      : counts.gwang === 4
        ? 4
        : counts.gwang === 3
          ? gwangCards.some((c) => c.tags.includes("rain"))
            ? 2
            : 3
          : 0;
  const yeol = Math.max(0, counts.yeol - 4);
  const tti = Math.max(0, counts.tti - 4);
  const pi = Math.max(0, counts.pi - 9);
  const godori = tagged("godori") === 3 ? 5 : 0;
  const hongdan = tagged("hongdan") === 3 ? 3 : 0;
  const chodan = tagged("chodan") === 3 ? 3 : 0;
  const cheongdan = tagged("cheongdan") === 3 ? 3 : 0;
  return {
    gwang,
    yeol,
    tti,
    pi,
    godori,
    hongdan,
    chodan,
    cheongdan,
    total: gwang + yeol + tti + pi + godori + hongdan + chodan + cheongdan,
    counts,
    cupAs,
  };
}

export function calculateScore(ids: readonly CardId[]): ScoreBreakdown {
  if (new Set(ids).size !== ids.length) throw new Error("Duplicate captured card");
  const hasCup = ids.some((id) => getCard(id).tags.includes("cup"));
  if (!hasCup) return scoreWithCup(ids, null);
  const animal = scoreWithCup(ids, "yeol");
  const plain = scoreWithCup(ids, "pi");
  return plain.total > animal.total ? plain : animal;
}

export interface Declaration {
  readonly goCount: number;
  readonly lastGoScore: number | null;
}

export interface ScoredPlayer {
  readonly id: PlayerId;
  readonly score: ScoreBreakdown;
  readonly declaration: Declaration;
  readonly shakeCount?: number;
  readonly bombCount?: number;
}

export interface Multiplier {
  readonly reason:
    "go" | "pi_bak" | "gwang_bak" | "meong_dda" | "go_bak" | "nagari" | "shake" | "bomb";
  readonly factor: number;
}

export interface Liability {
  readonly opponent: PlayerId;
  readonly payer: PlayerId;
  readonly base: number;
  readonly goBonus: number;
  readonly multipliers: readonly Multiplier[];
  readonly points: number;
}

export interface RoundResult {
  readonly reason: "stop" | "nagari" | "opening_quads" | ExceptionReason;
  readonly sideAwards?: readonly SideAward[];
  readonly winners: readonly PlayerId[];
  readonly liabilities: readonly Liability[];
  readonly points: readonly { readonly id: PlayerId; readonly delta: number }[];
}

export function pointsFromLiabilities(
  players: readonly PlayerId[],
  winners: readonly PlayerId[],
  liabilities: readonly Liability[],
  reason: RoundResult["reason"],
): RoundResult {
  if (winners.length > 1 && liabilities.length)
    throw new Error("Multiple winners require explicit transfers");
  const points = players.map((id) => ({
    id,
    delta:
      (id === winners[0] ? liabilities.reduce((sum, l) => sum + l.points, 0) : 0) -
      liabilities.filter((l) => l.payer === id).reduce((sum, l) => sum + l.points, 0),
  }));
  return { reason, winners: [...winners], liabilities: [...liabilities], points };
}

export function settleStop(
  mode: GameMode,
  winner: ScoredPlayer,
  opponents: readonly ScoredPlayer[],
  previousDraw: boolean,
): RoundResult {
  const go = winner.declaration.goCount;
  const goBonus = Math.min(go, 2);
  const soleGoLoser = opponents.filter((p) => p.declaration.goCount > 0);
  const redirected = mode === "gostop" && soleGoLoser.length === 1 ? soleGoLoser[0]!.id : null;
  const liabilities = opponents.map((opponent) => {
    const multipliers: Multiplier[] = [];
    if (go >= 3) multipliers.push({ reason: "go", factor: 2 ** (go - 2) });
    if (winner.shakeCount) multipliers.push({ reason: "shake", factor: 2 ** winner.shakeCount });
    if (winner.bombCount) multipliers.push({ reason: "bomb", factor: 2 ** winner.bombCount });
    if (winner.score.counts.yeol >= 7) multipliers.push({ reason: "meong_dda", factor: 2 });
    if (winner.score.pi > 0 && opponent.score.counts.pi <= (mode === "matgo" ? 7 : 4))
      multipliers.push({ reason: "pi_bak", factor: 2 });
    if (winner.score.gwang > 0 && opponent.score.counts.gwang === 0)
      multipliers.push({ reason: "gwang_bak", factor: 2 });
    if (mode === "matgo" && opponent.declaration.goCount > 0)
      multipliers.push({ reason: "go_bak", factor: 2 });
    if (previousDraw) multipliers.push({ reason: "nagari", factor: 2 });
    return {
      opponent: opponent.id,
      payer: redirected ?? opponent.id,
      base: winner.score.total,
      goBonus,
      multipliers,
      points: (winner.score.total + goBonus) * multipliers.reduce((n, m) => n * m.factor, 1),
    };
  });
  return pointsFromLiabilities(
    [winner.id, ...opponents.map((p) => p.id)],
    [winner.id],
    liabilities,
    "stop",
  );
}
