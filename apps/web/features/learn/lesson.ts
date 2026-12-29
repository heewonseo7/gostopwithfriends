import { getCard } from "../../../../packages/engine/src/cards.ts";
import { DEAL_RULES } from "../../../../packages/engine/src/rules.ts";
import { calculateScore } from "../../../../packages/engine/src/scoring.ts";

export const lessons = [
  {
    title: "Match the month",
    text: "Each of the 12 months has four cards with the same plant or scene. Pair a card from your hand with a field card from the same month. Wait for the draw before collecting them.",
    source: "hwatu-03-2",
    options: ["hwatu-01-1", "hwatu-03-3", "hwatu-06-1"],
  },
  {
    title: "Draw and match again",
    text: "After playing, the game flips the top stock card. Match it to the field too. Choose one of two matches or take all three if you find a stack.",
    source: "hwatu-08-1",
    options: ["hwatu-04-2", "hwatu-08-2", "hwatu-10-1"],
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

export const exampleCapture = [
  "hwatu-01-1",
  "hwatu-03-1",
  "hwatu-08-1",
  "hwatu-02-1",
  "hwatu-04-1",
  "hwatu-08-2",
] as const;

export const exampleScore = calculateScore(exampleCapture);
export const modes = DEAL_RULES;
