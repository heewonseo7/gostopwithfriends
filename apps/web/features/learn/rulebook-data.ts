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

// A normal turn with one March match and one August match. Other field cards are omitted.
export const turnStages = [
  {
    title: "Start with your hand",
    description:
      "You have a March ribbon. Find the other March card on the table. Both cards show cherry blossoms.",
  },
  {
    title: "Play and match",
    description:
      "Play your March ribbon on the March plain card. Wait to collect them until you see what flips over.",
  },
  {
    title: "Draw and match again",
    description:
      "The game flips the August moon. It pairs with the August geese, so you now have two pairs.",
  },
  {
    title: "Collect the captured cards",
    description:
      "All four cards move to your side. You now have one bright, one animal, one ribbon and one plain card. Keep collecting to score.",
  },
] as const;

export const turnExample = [
  {
    id: "hwatu-03-2",
    role: "hand",
    positions: ["hand", "field-top-left", "field-top-left", "capture-top-left"],
  },
  {
    id: "hwatu-03-3",
    role: "field",
    positions: ["field-top-right", "field-top-right", "field-top-right", "capture-top-right"],
  },
  {
    id: "hwatu-08-1",
    role: "stock",
    positions: ["stock", "stock", "field-bottom-left", "capture-bottom-left"],
  },
  {
    id: "hwatu-08-2",
    role: "field",
    positions: [
      "field-bottom-right",
      "field-bottom-right",
      "field-bottom-right",
      "capture-bottom-right",
    ],
  },
] as const;
