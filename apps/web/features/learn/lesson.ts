import { getCard } from "../../../../packages/engine/src/cards.ts";
import { DEAL_RULES } from "../../../../packages/engine/src/rules.ts";
import { calculateScore, settleStop } from "../../../../packages/engine/src/scoring.ts";
import { scoringExamples, turnExample } from "./rulebook-data.ts";

const [ribbon, cherry, moon, geese] = turnExample;
const otherFieldCards = ["hwatu-10-1", geese.id] as const;
export const lessons = [
  {
    title: "Match the month",
    text: "You’re playing Matgo. Find the card that shares your ribbon’s month. The pictures can be different.",
    source: ribbon.id,
    options: [cherry.id, ...otherFieldCards],
    hint: "Look for March cherry blossoms on both cards.",
  },
  {
    title: "Match the draw",
    text: "Your March pair is waiting. The draw pile flips over the moon. Which remaining card matches it?",
    source: moon.id,
    options: otherFieldCards,
    hint: "Look for August. The geese fly over the same grassy hill as the moon.",
  },
] as const;

export function isLessonMatch(lessonIndex: number, cardId: string): boolean {
  const lesson = lessons[lessonIndex];
  return (
    !!lesson &&
    lesson.options.some((id) => id === cardId) &&
    getCard(lesson.source).month === getCard(cardId).month
  );
}

// Earlier pairs gave you two brights and two birds. This turn completes both sets.
export const earlierPairs = [
  "hwatu-01-1",
  "hwatu-01-3",
  "hwatu-03-1",
  "hwatu-03-4",
  "hwatu-02-1",
  "hwatu-02-3",
  "hwatu-04-1",
  "hwatu-04-3",
] as const;
export const exampleCapture = [...earlierPairs, ...turnExample.map((card) => card.id)];
export const exampleScore = calculateScore(exampleCapture);
export const modes = DEAL_RULES;
export const lessonSets = [
  { name: "Brights", cards: scoringExamples.brights, points: exampleScore.gwang },
  { name: "Godori", cards: scoringExamples.godori, points: exampleScore.godori },
] as const;

// A single opponent with the rain bright, no earlier Go and no carryover.
const opponent = {
  id: "rival",
  score: calculateScore(["hwatu-12-1", "hwatu-12-3"]),
  declaration: { goCount: 0, lastGoScore: null },
};

function payment(afterGo: boolean) {
  const score = afterGo
    ? calculateScore([...exampleCapture, "hwatu-11-1", "hwatu-11-2"])
    : exampleScore;
  const declaration = afterGo
    ? { goCount: 1, lastGoScore: exampleScore.total }
    : { goCount: 0, lastGoScore: null };
  return settleStop("matgo", { id: "you", score, declaration }, [opponent], false).liabilities[0]!;
}

export const practicePayments = { stop: payment(false), go: payment(true) };
