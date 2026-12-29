"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { getCard } from "../../../../packages/engine/src/cards.ts";
import { Button } from "../../components/ui/button.tsx";
import {
  earlierPairs,
  exampleScore,
  isLessonMatch,
  lessons,
  lessonSets,
  modes,
  practicePayments,
} from "./lesson.ts";
import styles from "./learn.module.css";
import {
  AdvancedRules,
  DecisionRules,
  FlowerCard,
  GuideHero,
  QuickRules,
  ScoringRules,
  TurnRules,
} from "./rulebook.tsx";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function PracticeScore() {
  return (
    <div className={styles.practiceScore}>
      {lessonSets.map((set) => (
        <div key={set.name}>
          <h3>
            {set.name} <strong>+{set.points}</strong>
          </h3>
          <div className={styles.cardRow}>
            {set.cards.map((id) => (
              <FlowerCard
                key={id}
                id={id}
                label={earlierPairs.some((earlier) => earlier === id) ? "Earlier" : "New"}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Practice() {
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [decision, setDecision] = useState<"go" | "stop" | null>(null);
  const section = useRef<HTMLElement>(null);
  const lesson = lessons[step];
  const correct = selected !== null && isLessonMatch(step, selected);
  const done = step === 3;

  function move(to: number) {
    setSelected(null);
    setDecision(null);
    setStep(to);
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: "start" });
  }

  return (
    <section
      id="practice"
      className={styles.lesson}
      ref={section}
      tabIndex={-1}
      aria-labelledby="practice-title"
    >
      <div className={styles.progress}>
        <span>{done ? "Practice complete" : `Practice · Step ${step + 1} of 3`}</span>
        <progress max={3} value={done ? 3 : step} aria-label="Lesson progress" />
      </div>
      <div className={styles.practiceIntro} aria-live="polite" aria-atomic="true">
        <h2 id="practice-title">
          {lesson?.title ?? (done ? "You’re ready to play!" : "Go or Stop?")}
        </h2>
        {lesson ? (
          <p>{lesson.text}</p>
        ) : done ? (
          <p>
            Match by month. Score by collecting sets. Call Stop when you want to secure the win.
          </p>
        ) : (
          <p>
            You had two brights and two birds. The August moon and geese complete both sets. Your
            March pair scores nothing yet.
          </p>
        )}
      </div>
      {lesson ? (
        <>
          <div className={styles.practice}>
            <div>
              <p>{step === 0 ? "Your card" : "Draw pile"}</p>
              <FlowerCard id={lesson.source} label={months[getCard(lesson.source).month - 1]} />
            </div>
            <div>
              <p>Pick a match on the table</p>
              <div className={styles.options}>
                {lesson.options.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-label={`Match ${getCard(id).name}, month ${getCard(id).month}`}
                    aria-pressed={selected === id}
                    className={styles.option}
                    onClick={() => setSelected(id)}
                  >
                    <FlowerCard id={id} label={months[getCard(id).month - 1]} />
                  </button>
                ))}
              </div>
            </div>
          </div>
          <p className={styles.feedback} role="status">
            {selected
              ? correct
                ? step === 0
                  ? "A March pair! Leave it on the table until the draw."
                  : "August matches too. Collect all four cards."
                : `Try again. ${lesson.hint}`
              : "In a live game, a single match pairs automatically. You choose when two cards match."}
          </p>
          <Button disabled={!correct} onClick={() => move(step + 1)} fullWidth>
            Continue
          </Button>
        </>
      ) : done ? (
        <div className={styles.actions}>
          <Link href="/" className={styles.play}>
            Play Go-Stop
          </Link>
          <Button variant="secondary" onClick={() => move(0)}>
            Practice again
          </Button>
        </div>
      ) : (
        <>
          <PracticeScore />
          <p>
            You have <strong>{exampleScore.total} points</strong>. You can call at{" "}
            {modes.matgo.stopThreshold} in Matgo. Your opponent has a bright, so there’s no extra
            penalty.
          </p>
          <div className={styles.actions}>
            <Button
              variant="secondary"
              aria-pressed={decision === "go"}
              onClick={() => setDecision("go")}
            >
              Go
            </Button>
            <Button aria-pressed={decision === "stop"} onClick={() => setDecision("stop")}>
              Stop
            </Button>
          </div>
          <p className={styles.feedback} role="status">
            {decision === "go" ? (
              <>
                Your opponent plays next. A fourth bright would give you{" "}
                <strong>{exampleScore.total + 1} base points</strong> and another choice. Stop then
                for {practicePayments.go.base} + {practicePayments.go.goBonus} Go bonus ={" "}
                <strong>{practicePayments.go.points} points</strong>. If your opponent wins first,
                you pay double.
              </>
            ) : decision === "stop" ? (
              <>
                You win now. Your opponent pays{" "}
                <strong>{practicePayments.stop.points} points</strong>. Try Go to see what you’d
                risk for a bigger win.
              </>
            ) : (
              "Try both choices. Go keeps the round going. Stop wins it now."
            )}
          </p>
          <Button fullWidth disabled={!decision} onClick={() => move(3)}>
            Finish practice
          </Button>
        </>
      )}
      {step > 0 && !done && (
        <Button variant="quiet" onClick={() => move(step - 1)}>
          Previous step
        </Button>
      )}
    </section>
  );
}

const sections = [
  ["basics", "The deck"],
  ["turn", "Your turn"],
  ["scoring", "Scoring"],
  ["go-stop", "Go or Stop"],
  ["practice", "Practice"],
  ["special", "Special moves"],
] as const;

export function LearnScreen() {
  return (
    <main className={styles.learn}>
      <header className={styles.header}>
        <Link href="/">← Back to lobby</Link>
        <Link href="/credits">Artwork credits</Link>
      </header>
      <GuideHero />
      <nav className={styles.guideNav} aria-label="Rule guide sections">
        {sections.map(([id, label]) => (
          <a key={id} href={"#" + id}>
            {label}
          </a>
        ))}
      </nav>
      <QuickRules />
      <TurnRules />
      <ScoringRules />
      <DecisionRules />
      <Practice />
      <AdvancedRules />
      <footer className={styles.footer}>
        <Link className={styles.primaryLink} href="/">
          Play Go-Stop
        </Link>
        <a href="#guide-title">Back to top ↑</a>
      </footer>
    </main>
  );
}
