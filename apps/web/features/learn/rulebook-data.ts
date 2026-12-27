import { CARDS } from "../../../../packages/engine/src/cards.ts";
import { calculateScore } from "../../../../packages/engine/src/scoring.ts";

export const monthNames = [
  "Pine",
  "Plum",
  "Cherry",
  "Wisteria",
  "Iris",
  "Peony",
  "Bush clover",
  "Grass",
  "Chrysanthemum",
  "Maple",
  "Paulownia",
  "Rain",
] as const;

export const monthFamilies = monthNames.map((name, index) => ({
  month: index + 1,
  name,
  cards: CARDS.filter((card) => card.month === index + 1).map((card) => card.id),
}));

export const scoringExamples = {
  brights: ["hwatu-01-1", "hwatu-03-1", "hwatu-08-1"],
  godori: ["hwatu-02-1", "hwatu-04-1", "hwatu-08-2"],
  hongdan: ["hwatu-01-2", "hwatu-02-2", "hwatu-03-2"],
  chodan: ["hwatu-04-2", "hwatu-05-2", "hwatu-07-2"],
  cheongdan: ["hwatu-06-2", "hwatu-09-2", "hwatu-10-2"],
  plain: ["hwatu-01-3", "hwatu-11-4"],
} as const;

export const illustratedScores = {
  brights: calculateScore(scoringExamples.brights).gwang,
  godori: calculateScore(scoringExamples.godori).godori,
  hongdan: calculateScore(scoringExamples.hongdan).hongdan,
  chodan: calculateScore(scoringExamples.chodan).chodan,
  cheongdan: calculateScore(scoringExamples.cheongdan).cheongdan,
  plainUnits: calculateScore(scoringExamples.plain).counts.pi,
};
