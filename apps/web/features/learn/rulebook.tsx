import Link from "next/link";
import type { ReactNode } from "react";
import { getCard } from "../../../../packages/engine/src/cards.ts";
import { CardArtwork } from "../../components/artwork.tsx";
import { exampleScore, modes } from "./lesson.ts";
import { illustratedScores, monthFamilies, scoringExamples } from "./rulebook-data.ts";
import styles from "./learn.module.css";
import { TurnExample } from "./turn-example.tsx";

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
        <p>Match the months. Collect scoring sets. Call Stop before someone else does.</p>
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
        title="Start with the month"
        description="Each month has four cards with a shared plant or scene. Look at the month labels under the cards to spot a pair."
      />
      <ol className={styles.quickSteps} aria-label="Your first round">
        <li>
          <strong>Match</strong>Play a card that shares a month with a face-up card on the table. If
          nothing matches, play any card.
        </li>
        <li>
          <strong>Collect</strong>The game flips a second card. It can make another pair. Keep the
          captured cards and group them by type to score.
        </li>
        <li>
          <strong>Win</strong>Reach {modes.gostop.stopThreshold} points with three players or{" "}
          {modes.matgo.stopThreshold} with two. Stop wins the round. Go gives the next player a
          turn.
        </li>
      </ol>
      <div className={styles.basicsGrid}>
        <div className={styles.family}>
          <div className={styles.familyTitle}>
            <strong>March</strong>
            <span>Cherry blossoms · 4 cards</span>
          </div>
          <CardRow ids={monthFamilies[2]!.cards} labels={["Bright", "Ribbon", "Plain", "Plain"]} />
          <p>A March ribbon can pair with any other March card. The pictures can be different.</p>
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
        title="Play one, draw one, collect"
        description="Play a card from your hand. The game then flips the top card from the draw pile. Each card gets its own chance to match."
      />
      <TurnExample />
      <div>
        <a className={styles.primaryLink} href="#practice">
          Try this turn yourself
        </a>
      </div>
      <div className={styles.matchCases}>
        <h3>How many cards on the table match your month?</h3>
        <div className={styles.caseGrid}>
          <div>
            <strong>No match</strong>
            <span>It stays on the table unless the draw matches it.</span>
          </div>
          <div>
            <strong>One match</strong>
            <span>Make a pair. Wait for the draw before collecting it.</span>
          </div>
          <div>
            <strong>Two matches</strong>
            <span>Pick one. Keep the other on the table unless the draw matches it.</span>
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
        description="A pair earns you cards. Enough cards of the same kind earn you points, even when they come from different months."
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
        title="Go or Stop?"
        description={`Your first target is ${modes.matgo.stopThreshold} in Matgo or ${modes.gostop.stopThreshold} in Go-Stop. If you see 2 / 3 beside your portrait, you’re one point away from choosing.`}
      />
      <div className={styles.decisionGrid}>
        <div className={styles.goChoice}>
          <span lang="ko">고</span>
          <h3>Go</h3>
          <p>
            The next player takes a turn. To call again, beat the score you had when you said Go.
            Your first two calls each add a point at settlement. From your third call onward, each
            Go doubles the result, including those two points.
          </p>
          <small>Another player can still win the round.</small>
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
        <strong>Try a decision.</strong> Three brights without rain and the Godori birds give you{" "}
        <strong>{exampleScore.total} points</strong>. Stop now to win. If you call Go, you need at
        least {exampleScore.total + 1} base points to get another choice. The Go bonus only counts
        when the round ends.
      </p>
      <details className={styles.fold}>
        <summary>Draws, penalties and multipliers</summary>
        <p>
          If the stock runs out without a winner, the round is a draw (Nagari). The same dealer
          starts again. The next decisive round in the match pays double, even after several draws.
        </p>
        <p>
          <strong>Pi-bak.</strong> If you score with plain cards, each opponent with fewer than 5 pi
          units pays double. In Matgo the cutoff is 8. <strong>Gwang-bak.</strong> If you score with
          brights, opponents without a bright pay double. Seven or more animals double every
          opponent’s payment.
        </p>
        <p>
          <strong>Go-bak.</strong> In Matgo, call Go and lose and you pay double. In a three-player
          game, if only one loser called Go, that player pays both shares.
        </p>
        <p>
          <strong>Try the math.</strong> Seven animals without Godori and 11 pi give you 5 points.
          After three Goes, add 2 and double to 14. Seven animals double that to 28. An opponent
          with 4 pi pays double again, bringing their share to 56.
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
    "싹쓸이",
    "Capture the two different-month cards that were on the field and clear it in one ordinary turn.",
  ],
  [
    "Stack capture",
    "뻑 먹기",
    "Match a three-card stack with its fourth card. Collect all four and take a pi from each opponent who has one.",
  ],
  [
    "Own stack capture",
    "자뻑",
    "If you made the stack yourself, collecting it earns a two-pi reward from each opponent, limited by what they have.",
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
          Jjok, ttadak, sweeping the field and taking a stack each earn one pi from every opponent
          who has one. Take your own stack and you earn two. On the last turn only the stack rewards
          still apply. The game picks whole cards automatically, so a double pi can change hands
          when no single is available.
        </p>
        <p>
          A bomb also earns one pi per opponent when available. Each shake or bomb doubles the
          settlement if you win. In rooms with bonus cards, claim one from your hand for a private
          replacement, then take your normal turn. The two bonus cards are worth 2 and 3 pi.
        </p>
        <p>
          In Go-Stop, ppeok on your first turn earns 3 points from each opponent. Your third ppeok
          ends the round for 5 each. Matgo awards 7, 14 and 21 for ppeok on consecutive turns
          starting with your first. Five turns in a row without a capture win 7 points in Matgo
          (Heodang).
        </p>
        <p>
          Four cards of a month on the opening field mean a redeal. All four in your opening hand
          win 5 points per losing opponent in Go-Stop or 10 in Matgo.
        </p>
        <p>
          We play for points. Our table uses{" "}
          <a href="https://www.pagat.com/fishing/gostop.html">Pagat’s worked scoring example</a> and{" "}
          <a href="https://mgostop.hangame.com/guide/combine/02_01_rule.html">
            Hangame’s Matgo conventions
          </a>
          . Other tables may score differently. We skip negotiated draws and the oe-myeon penalty
          for leaving a winning card on the field.
        </p>
      </details>
    </section>
  );
}
