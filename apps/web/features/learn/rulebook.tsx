import Link from "next/link";
import type { ReactNode } from "react";
import { getCard } from "../../../../packages/engine/src/cards.ts";
import { CardArtwork, CardBack } from "../../components/artwork.tsx";
import { exampleScore, modes } from "./lesson.ts";
import { illustratedScores, monthFamilies, scoringExamples } from "./rulebook-data.ts";
import styles from "./learn.module.css";

export function FlowerCard({ id, label }: { id: string; label?: string | undefined }) {
  const card = getCard(id);
  return (
    <span className={styles.card}>
      <CardArtwork id={id} label={card.name} />
      {label && <span>{label}</span>}
    </span>
  );
}

function CardRow({ ids, labels }: { ids: readonly string[]; labels?: readonly string[] }) {
  return (
    <div className={styles.cardRow}>
      {ids.map((id, i) => (
        <FlowerCard key={id} id={id} label={labels?.[i]} />
      ))}
    </div>
  );
}

function SectionHeading({ title, description }: { title: string; description?: string }) {
  return (
    <div className={styles.sectionHeading}>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </div>
  );
}

function TurnStep({
  title,
  children,
  illustration,
}: {
  title: string;
  children: ReactNode;
  illustration: ReactNode;
}) {
  return (
    <article className={styles.turnStep}>
      <div className={styles.diagram}>{illustration}</div>
      <div className={styles.stepCopy}>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </article>
  );
}

function ScoreExample({
  title,
  korean,
  points,
  ids,
  children,
}: {
  title: string;
  korean: string;
  points: string;
  ids: readonly string[];
  children: ReactNode;
}) {
  return (
    <article className={styles.scoreExample}>
      <div className={styles.scoreTop}>
        <h3>
          {title} <span lang="ko">{korean}</span>
        </h3>
        <strong>{points}</strong>
      </div>
      <CardRow ids={ids} />
      <p>{children}</p>
    </article>
  );
}

export function GuideHero() {
  return (
    <section className={styles.hero} aria-labelledby="guide-title">
      <div className={styles.heroCopy}>
        <h1 id="guide-title">
          How to play <br />
          Go-Stop<span>.</span>
        </h1>
        <p>Match cards of the same month, collect sets for points, and decide when to stop.</p>
        <div className={styles.heroActions}>
          <a href="#practice" className={styles.primaryLink}>
            Try a practice turn
          </a>
          <Link href="/" className={styles.secondaryLink}>
            Play online
          </Link>
        </div>
      </div>
      <div className={styles.heroArt} aria-hidden="true">
        <div className={styles.heroCircle} />
        <div className={styles.heroCardLeft}>
          <CardArtwork id="hwatu-01-1" label="Pine and crane" />
        </div>
        <div className={styles.heroCardRight}>
          <CardArtwork id="hwatu-10-1" label="Maple and deer" />
        </div>
        <div className={styles.heroCardCenter}>
          <CardArtwork id="hwatu-08-1" label="Grass and moon" />
        </div>
        <span lang="ko" className={styles.heroSeal}>
          화투
        </span>
      </div>
    </section>
  );
}

export function QuickRules() {
  return (
    <section id="basics" className={styles.guideSection} aria-label="The basics">
      <SectionHeading
        title="The deck and the objective"
        description="Hwatu is a deck of 48 cards: four cards for each month of the year. You match by month, not by the type of illustration."
      />
      <div className={styles.basicsGrid}>
        <div className={styles.family}>
          <div className={styles.familyTitle}>
            <strong>March</strong>
            <span>Cherry blossoms · 4 cards</span>
          </div>
          <CardRow ids={monthFamilies[2]!.cards} labels={["Bright", "Ribbon", "Plain", "Plain"]} />
          <p>All four count as the same month.</p>
        </div>
        <div className={styles.modeFacts}>
          {(["matgo", "gostop"] as const).map((mode) => (
            <article className={styles.modeFact} key={mode}>
              <div>
                <h3>
                  {mode === "matgo" ? "Matgo" : "Go-Stop"}{" "}
                  <span lang="ko">{mode === "matgo" ? "맞고" : "고스톱"}</span>
                </h3>
                <p>
                  {modes[mode].playerCount} players ·{" "}
                  {modes[mode].handPackets.reduce((a, b) => a + b)} cards each ·{" "}
                  {modes[mode].tablePacket * 2} on field
                </p>
              </div>
              <div className={styles.threshold}>
                <strong>{modes[mode].stopThreshold}</strong>
                <small>pts to call</small>
              </div>
            </article>
          ))}
        </div>
      </div>
      <details className={styles.fold}>
        <summary>Meet all 12 months</summary>
        <div className={styles.monthGrid}>
          {monthFamilies.map((month) => (
            <div key={month.month}>
              <FlowerCard id={month.cards[0]!} />
              <strong>
                {month.month}. {month.name}
              </strong>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}

export function TurnRules() {
  return (
    <section id="turn" className={styles.guideSection} aria-label="How a turn works">
      <SectionHeading
        title="One turn, three moments"
        description="Everything starts with a single card from your hand."
      />
      <div className={styles.turnGrid}>
        <TurnStep
          title="Play from your hand"
          illustration={
            <div className={styles.diagramFlow}>
              <FlowerCard id="hwatu-03-2" label="Hand" />
              <span aria-hidden="true">→</span>
              <FlowerCard id="hwatu-03-3" label="Field" />
            </div>
          }
        >
          Pick a hand card. If the shared field contains that month, match it.
        </TurnStep>
        <TurnStep
          title="Draw from the stock"
          illustration={
            <div className={styles.diagramFlow}>
              <div className={styles.stock}>
                <CardBack />
                <span>Stock</span>
              </div>
              <span aria-hidden="true">→</span>
              <FlowerCard id="hwatu-08-1" label="Drawn card" />
            </div>
          }
        >
          The next face-down card turns over automatically. Check for another month match.
        </TurnStep>
        <TurnStep
          title="Collect your captures"
          illustration={
            <div className={styles.collectFlow}>
              <CardRow ids={["hwatu-03-2", "hwatu-03-3"]} />
              <span className={styles.captureLabel}>Your captures</span>
            </div>
          }
        >
          Captured cards go into your scoring piles. Then it is the next player's turn, unless you
          can call Go or Stop.
        </TurnStep>
      </div>
      <div className={styles.matchCases}>
        <h3>What if more than one card matches?</h3>
        <div className={styles.caseGrid}>
          <div>
            <strong>No match</strong>
            <span>Leave the card on the field.</span>
          </div>
          <div>
            <strong>One match</strong>
            <span>Capture both cards.</span>
          </div>
          <div>
            <strong>Two matches</strong>
            <span>Choose one field card to capture.</span>
          </div>
          <div>
            <strong>Three matches</strong>
            <span>Capture the entire four-card stack.</span>
          </div>
        </div>
        <p>
          Special outcomes can change the capture if the draw is from the same month as the played
          card. See <a href="#special">special moves</a> below.
        </p>
      </div>
    </section>
  );
}

export function ScoringRules() {
  return (
    <section id="scoring" className={styles.guideSection} aria-label="Scoring">
      <SectionHeading
        title="Four ways to score"
        description="Your score comes from the cards you capture, not how many cards you play. Collect across months to build combinations."
      />
      <div className={styles.scoreGrid}>
        <ScoreExample
          title="Brights"
          korean="광"
          points={illustratedScores.brights + " pts"}
          ids={scoringExamples.brights}
        >
          Three brights score 3 points (2 if one is rain), four score 4, and all five score 15.
        </ScoreExample>
        <ScoreExample
          title="Animals"
          korean="열끗"
          points={"+" + illustratedScores.godori + " pts"}
          ids={scoringExamples.godori}
        >
          Five animals score 1 point, then 1 more per extra. The three birds shown are Godori, which
          adds 5.
        </ScoreExample>
        <ScoreExample
          title="Ribbons"
          korean="띠"
          points={"+" + illustratedScores.hongdan + " pts"}
          ids={scoringExamples.hongdan}
        >
          Five ribbons score 1 point, then 1 per extra. Each complete poetry, red, or blue trio adds
          3.
        </ScoreExample>
        <ScoreExample
          title="Plain cards"
          korean="피"
          points={illustratedScores.plainUnits + " units"}
          ids={scoringExamples.plain}
        >
          Ten pi units score 1 point, then 1 per extra unit. Double plain cards count twice.
        </ScoreExample>
      </div>
      <details className={styles.fold}>
        <summary>Ribbon sets, the rain bright and the cup</summary>
        <div className={styles.ribbonDetails}>
          <div>
            <h3>Red ribbons · 초단</h3>
            <CardRow ids={scoringExamples.chodan} />
            <p>+{illustratedScores.chodan} points</p>
          </div>
          <div>
            <h3>Blue ribbons · 청단</h3>
            <CardRow ids={scoringExamples.cheongdan} />
            <p>+{illustratedScores.cheongdan} points</p>
          </div>
        </div>
        <p>
          The December rain bright lowers a three-bright set to 2 points. The September cup can
          count as an animal or 2 pi units. Our engine chooses the category that yields the higher
          base score (animal on a tie).
        </p>
      </details>
    </section>
  );
}

export function DecisionRules() {
  return (
    <section id="go-stop" className={styles.guideSection} aria-label="Go or Stop">
      <SectionHeading
        title="The big decision: Go or Stop?"
        description="Once you reach 7 points in Matgo or 3 in Go-Stop, you can end the round or keep playing for more."
      />
      <div className={styles.decisionGrid}>
        <div className={styles.goChoice}>
          <span lang="ko">고</span>
          <h3>Go</h3>
          <p>
            Keep playing. Your base score must increase before you can call again. The first two
            calls add one point each; the third and each later call double the settlement.
          </p>
          <small>More upside, but another player may win first.</small>
        </div>
        <div className={styles.stopChoice}>
          <span lang="ko">스톱</span>
          <h3>Stop</h3>
          <p>
            End the round and settle the score. Other players pay points based on your combinations,
            Go calls and applicable multipliers.
          </p>
          <small>On the final turn, only Stop is offered if eligible.</small>
        </div>
      </div>
      <p className={styles.decisionExample}>
        Example: 3 brights (3 points) + Godori (5 points) ={" "}
        <strong>{exampleScore.total} points</strong>. You can call in either mode.
      </p>
      <details className={styles.fold}>
        <summary>Draws, penalties and multipliers</summary>
        <p>
          If the stock runs out without a winner, the result is Nagari (a draw). The next decisive
          round has doubled settlement. Other doubles can apply for seven or more animals,
          plain-card or bright penalties, shakes and bombs. Go-bak can increase the losing Go
          player's liability; in three-player play a sole losing Go caller pays both liabilities.
          The result screen explains each applied multiplier.
        </p>
      </details>
    </section>
  );
}

const specials = [
  ["Jjok", "쪽", "Your hand card has no match, but the drawn card matches it. Capture the pair."],
  [
    "Ppeok",
    "뻑",
    "Your hand card matches one field card and the stock draw matches the same month. All three stay on the field as a stack.",
  ],
  [
    "Ttadak",
    "따닥",
    "Your hand and draw capture both matching field cards of that month. Take all four.",
  ],
  [
    "Sweep",
    "쓸",
    "Capture the two different-month cards that were on the field and clear it in one ordinary turn.",
  ],
  [
    "Shake",
    "흔들기",
    "Hold three cards of one month with none on the field. Reveal the three, play one, and draw normally.",
  ],
  [
    "Bomb",
    "폭탄",
    "Hold three of a month with the fourth on the field. Capture all four by playing the three, draw normally, and gain two draw-only turns.",
  ],
] as const;

export function AdvancedRules() {
  return (
    <section id="special" className={styles.guideSection} aria-label="Special moves and variants">
      <SectionHeading
        title="Special moves & house rules"
        description="You do not need to memorize these before your first match. The game will offer eligible actions automatically."
      />
      <div className={styles.specialGrid}>
        {specials.map(([name, korean, description]) => (
          <article key={name}>
            <h3>
              {name} <span lang="ko">{korean}</span>
            </h3>
            <p>{description}</p>
          </article>
        ))}
      </div>
      <details className={styles.fold}>
        <summary>Rewards, bonuses and exceptional endings</summary>
        <p>
          Special captures can transfer plain cards from opponents. Some final-turn rewards are
          suppressed. Each shake or bomb doubles the settlement if its caller wins.
        </p>
        <p>
          Optional 50-card private matches include two- and three-pi bonus cards. Matgo and
          three-player Go-Stop use different exceptional ppeok awards; Matgo supports the five-turn
          captureless Heodang rule. A four-card month in a hand can win immediately; four cards of a
          month on the field require a redeal.
        </p>
        <p>
          These are the variants implemented here, not a universal rulebook. All matches are
          points-only.
        </p>
      </details>
    </section>
  );
}
