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
      "A March ribbon is in your hand. A March plain card and an August geese card are on the shared field. The next stock card is face down.",
  },
  {
    title: "Play and match",
    description:
      "Pair the two March cards. Leave them on the field for the moment. Drawing a third March card would turn this pair into a stack called ppeok.",
  },
  {
    title: "Draw and match again",
    description:
      "You draw the August moon. Your March pair is safe, and the moon matches the August geese. That gives you a second pair.",
  },
  {
    title: "Collect the captured cards",
    description:
      "Both pairs move into your captures. These cards contribute to your scoring combinations. Not every capture scores points immediately.",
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
