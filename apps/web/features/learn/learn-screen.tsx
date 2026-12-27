"use client";

import { useState } from "react";
import Link from "next/link";
import { getCard } from "../../../../packages/engine/src/cards.ts";
import { CardArtwork } from "../../components/artwork.tsx";
import { Button } from "../../components/ui/button.tsx";
import { exampleCapture, exampleScore, isLessonMatch, lessons, modes } from "./lesson.ts";
import styles from "./learn.module.css";

function FlowerCard({ id }: { id: string }) {
  const card = getCard(id);
  return (
    <span className={styles.card}>
      <CardArtwork id={id} label={card.name} />
      <span>Month {card.month}</span>
    </span>
  );
}

function Rules() {
  return (
    <section className={styles.rules} aria-labelledby="rules">
      <h2 id="rules">Rules at a glance</h2>
      <div className={styles.modes}>
        {(["matgo", "gostop"] as const).map((mode) => (
          <div key={mode}>
            <strong>{mode === "matgo" ? "Matgo" : "Go-Stop"}</strong>
            <p>
              {modes[mode].playerCount} players · {modes[mode].stopThreshold} points to call Go or
              Stop
            </p>
            <p>
              {modes[mode].handPackets.reduce((a, b) => a + b)} cards in hand ·{" "}
              {modes[mode].tablePacket * 2} on the field
            </p>
          </div>
        ))}
      </div>
      <details open>
        <summary>How a turn works</summary>
        <p>
          Play one hand card, then draw one card from the stock. A card without a match stays on the
          field. With one matching card, capture the pair; with two, select one; with three, capture
          all four. Captures are grouped by type, not by month.
        </p>
        <p>
          When eligible, decide Go or Stop. After Go, your base score must increase before another
          decision. If the stock runs out without a winner, the round is Nagari (a draw). The next
          decisive round has a doubled settlement.
        </p>
      </details>
      <details open>
        <summary>Scoring</summary>
        <dl>
          <dt>광 · Brights</dt>
          <dd>3 brights = 3 points (2 with rain); 4 = 4; all 5 = 15.</dd>
          <dt>열끗 · Animals</dt>
          <dd>5 = 1 point; each extra = 1. Godori (three birds of months 2, 4 and 8) adds 5.</dd>
          <dt>띠 · Ribbons</dt>
          <dd>
            5 = 1 point; each extra = 1. Each complete poetry, red or blue ribbon trio adds 3.
          </dd>
          <dt>피 · Plain cards</dt>
          <dd>
            10 units = 1 point; each extra = 1. Double plain cards count twice; the September cup
            counts as animal or two plain units, whichever scores more.
          </dd>
        </dl>
        <p>
          The first two Go calls add one point each. Each Go from the third doubles the settlement.
          Other multipliers may apply, including plain-card and bright penalties, seven animals,
          shakes, bombs and prior draws.
        </p>
      </details>
      <details>
        <summary>Special moves</summary>
        <dl>
          <dt>쪽 · Jjok</dt>
          <dd>Your unmatched hand card is matched by the stock card.</dd>
          <dt>뻑 · Ppeok</dt>
          <dd>
            Your hand card matches one field card, but the stock draw matches that month too. All
            three stay on the field.
          </dd>
          <dt>따닥 · Ttadak</dt>
          <dd>Your hand and draw capture both matching field cards of a month.</dd>
          <dt>쓸 · Sweep</dt>
          <dd>Clear the field by capturing its two different-month cards in one ordinary turn.</dd>
          <dt>흔들기 · Shake</dt>
          <dd>Reveal three cards of a month held in your hand, play one and draw normally.</dd>
          <dt>폭탄 · Bomb</dt>
          <dd>
            Play three cards held in hand to capture the fourth on the field at once. You get two
            future draw-only turns.
          </dd>
        </dl>
        <p>
          Special captures can transfer plain cards from opponents. Some final-turn bonuses are
          suppressed. Shake and bomb declarations double your settlement if you win.
        </p>
      </details>
      <details>
        <summary>Variants and house rules</summary>
        <p>
          Our default deck is 48 cards, with optional two- and three-pi bonus cards. Matgo and
          three-player Go-Stop use different exceptional ppeok awards. Matgo also supports the
          five-turn captureless heodang rule. Opening four-card hands may win immediately; four of a
          month on the field requires a redeal.
        </p>
        <p>
          Go-Stop has many local and online variants. These are the rules of this implementation,
          not a universal rulebook. Matches are played for points only.
        </p>
      </details>
    </section>
  );
}

export function LearnScreen() {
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
    <main className={styles.learn}>
      <header className={styles.header}>
        <Link href="/">← Back to lobby</Link>
        <a href="#rules">Rule reference</a>
      </header>
      <h1>Learn Go-Stop</h1>
      <p>Learn the essentials with a few practice turns. No account or opponent needed.</p>
      <section className={styles.lesson} aria-labelledby="lesson-title">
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
              <FlowerCard id={lesson.source} />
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
                    <FlowerCard id={id} />
                  </button>
                ))}
              </div>
            </div>
            <p className={styles.feedback} aria-live="polite">
              {selected
                ? correct
                  ? "Correct! Both cards are captured."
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
                <FlowerCard key={id} id={id} />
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
      <Rules />
    </main>
  );
}
