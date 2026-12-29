"use client";

import { useState } from "react";
import Link from "next/link";
import { getCard } from "../../../../packages/engine/src/cards.ts";
import { Button } from "../../components/ui/button.tsx";
import { exampleCapture, exampleScore, isLessonMatch, lessons } from "./lesson.ts";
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

function Practice() {
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [decision, setDecision] = useState<"go" | "stop" | null>(null);
  const lesson = lessons[step];
  const correct = selected !== null && isLessonMatch(step, selected);
  const done = step === 3;

  function next() {
    setSelected(null);
    setDecision(null);
    setStep((current) => Math.min(3, current + 1));
  }

  return (
    <section id="practice" className={styles.lesson} aria-labelledby="practice-title">
      <div className={styles.practiceIntro}>
        <h2 id="practice-title">Try it yourself</h2>
        <p>Three short examples. No opponent or account needed.</p>
      </div>
      <div className={styles.progress}>
        <span>{done ? "Practice complete" : `Step ${step + 1} of 3`}</span>
        <progress max={3} value={done ? 3 : step} aria-label="Lesson progress" />
      </div>
      {lesson ? (
        <>
          <h2 id="lesson-title">{lesson.title}</h2>
          <p>{lesson.text}</p>
          <div className={styles.practice}>
            <p>{step === 0 ? "Your hand card" : "Stock card"}</p>
            <FlowerCard id={lesson.source} label={"Month " + getCard(lesson.source).month} />
            <p>Choose a matching field card</p>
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
                  <FlowerCard id={id} label={"Month " + getCard(id).month} />
                </button>
              ))}
            </div>
          </div>
          <p className={styles.feedback} aria-live="polite">
            {selected
              ? correct
                ? step === 0
                  ? "A March pair! Leave it on the field until you draw."
                  : "The August cards match. Collect both pairs."
                : "Not quite. Look for the same month and plant."
              : "Select one card to try a match."}
          </p>
          <Button disabled={!correct} onClick={next} fullWidth>
            Continue
          </Button>
        </>
      ) : done ? (
        <>
          <h2 id="lesson-title">You're ready to play!</h2>
          <p>Match months, collect scoring combinations, and choose when to end the round.</p>
          <div className={styles.actions}>
            <Link href="/" className={styles.play}>
              Play Go-Stop
            </Link>
            <Button
              variant="secondary"
              onClick={() => {
                setStep(0);
                setSelected(null);
                setDecision(null);
              }}
            >
              Practice again
            </Button>
          </div>
        </>
      ) : (
        <>
          <h2 id="lesson-title">Go or Stop?</h2>
          <p>
            These captured cards include three brights and Godori. Together they score{" "}
            {exampleScore.total} points, enough to call Go or Stop in either mode.
          </p>
          <div className={styles.captures}>
            {exampleCapture.map((id) => (
              <FlowerCard key={id} id={id} label={"Month " + getCard(id).month} />
            ))}
          </div>
          <div className={styles.actions}>
            <Button aria-pressed={decision === "go"} onClick={() => setDecision("go")}>
              Go
            </Button>
            <Button
              variant="secondary"
              aria-pressed={decision === "stop"}
              onClick={() => setDecision("stop")}
            >
              Stop
            </Button>
          </div>
          <p className={styles.feedback} aria-live="polite">
            {decision === "go"
              ? "Keep playing for a higher score. If an opponent wins before you stop, you risk losing extra points."
              : decision === "stop"
                ? "End the round and settle your points now. Both decisions are valid."
                : "Choose whether to continue or finish the round."}
          </p>
          <Button fullWidth disabled={!decision} onClick={next}>
            Finish practice
          </Button>
        </>
      )}
      {step > 0 && !done && (
        <Button
          variant="quiet"
          onClick={() => {
            setStep(step - 1);
            setSelected(null);
            setDecision(null);
          }}
        >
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
