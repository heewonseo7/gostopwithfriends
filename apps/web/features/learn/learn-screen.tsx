"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getCard } from "../../../../packages/engine/src/cards.ts";
import { CompanionArt } from "../../components/companion.tsx";
import { isCompanion, type Companion } from "../../lib/companions.ts";
import { characters } from "../../components/artwork.tsx";
import { useTableStyle } from "../../components/table-style.tsx";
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

function Practice({ guide, motion }: { guide: Companion | null; motion: boolean }) {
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
          {lesson?.title ?? (done ? "That’s one full turn" : "Go or Stop?")}
        </h2>
        {lesson ? (
          <p>{lesson.text}</p>
        ) : done ? (
          <p>
            You matched March and August, then chose what to do with eight points. You can play a
            full round against the bots from the lobby.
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
            <span className={styles.guide} data-correct={correct} data-motion={motion || undefined}>
              {guide ? (
                <CompanionArt
                  id={guide}
                  expression={correct ? "celebrating" : selected ? "thinking" : "idle"}
                />
              ) : (
                <img
                  src={characters.fawn + (correct ? "#cheer" : "")}
                  width="62"
                  height="62"
                  alt=""
                />
              )}
            </span>
            {selected
              ? correct
                ? step === 0
                  ? "A March pair! Leave it on the table until the draw."
                  : "August matches too. Collect all four cards."
                : `Try again. ${lesson.hint}`
              : step === 0
                ? "Look at the flowers, then check the month under each card."
                : "Look at the hill under the moon. Can you find it on another card?"}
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
              "Pick Go or Stop to see what each choice would cost."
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
  ["basics", "The deal"],
  ["turn", "Your turn"],
  ["scoring", "Scoring"],
  ["go-stop", "Go or Stop"],
  ["practice", "Practice turn"],
  ["special", "Special moves"],
] as const;

function Chapters() {
  const [current, setCurrent] = useState<string>("basics");
  useEffect(() => {
    const chapters = sections.map(([id]) => document.getElementById(id));
    function update() {
      let visible = "basics";
      for (const chapter of chapters) {
        if (chapter && chapter.getBoundingClientRect().top <= 100) visible = chapter.id;
      }
      setCurrent(visible);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return (
    <nav className={styles.guideNav} aria-label="Rule guide sections">
      {sections.map(([id, label]) => (
        <a key={id} href={"#" + id} aria-current={id === current ? "location" : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}

export function LearnScreen() {
  const { cloth, activePortrait, motion } = useTableStyle();
  return (
    <main data-cloth={cloth} className={styles.learn} id="guide-title">
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          Go-Stop
        </Link>
        <Link href="/">Back to lobby</Link>
      </header>
      <div className={styles.book}>
        <Chapters />
        <article className={styles.pages}>
          <h1>How to play Go-Stop</h1>
          <p className={styles.lead}>
            You win a round by calling <strong>Stop</strong>. First you need{" "}
            {modes.gostop.stopThreshold} points in a three-player game, or{" "}
            {modes.matgo.stopThreshold} in the two-player version, Matgo. You score by collecting
            sets of flower cards.
          </p>
          <QuickRules />
          <TurnRules />
          <ScoringRules />
          <DecisionRules />
          <Practice guide={isCompanion(activePortrait) ? activePortrait : null} motion={motion} />
          <AdvancedRules />
        </article>
      </div>
      <footer className={styles.footer}>
        <Link href="/">Back to lobby</Link>
        <Link href="/credits">Artwork credits</Link>
        <a href="#guide-title">Back to top</a>
      </footer>
    </main>
  );
}
