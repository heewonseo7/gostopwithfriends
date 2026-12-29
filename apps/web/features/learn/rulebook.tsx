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

export function QuickRules() {
  return (
    <section id="basics" className={styles.guideSection} aria-label="The deal">
      <SectionHeading
        title="The deal"
        description="A Hwatu deck has 48 cards, four for each month. Look at the cherry blossoms on these four March cards. You can pair any two of them, even if one has a ribbon and the other doesn’t."
      />
      <figure className={styles.family}>
        <CardRow ids={monthFamilies[2]!.cards} labels={["Bright", "Ribbon", "Plain", "Plain"]} />
        <figcaption>
          March <span lang="ko">벚꽃</span> · Cherry blossoms
        </figcaption>
      </figure>
      <p>
        Everyone gets a hand. The dealer turns a few cards face up on the table and puts the rest
        face down in the middle.
      </p>
      <table className={styles.deal}>
        <thead>
          <tr>
            <th scope="col">Game</th>
            <th scope="col">Players</th>
            <th scope="col">Each hand</th>
            <th scope="col">Face up</th>
          </tr>
        </thead>
        <tbody>
          {(["matgo", "gostop"] as const).map((mode) => (
            <tr key={mode}>
              <th scope="row">
                {mode === "matgo" ? "Matgo" : "Go-Stop"}{" "}
                <span lang="ko">{mode === "matgo" ? "맞고" : "고스톱"}</span>
              </th>
              <td>{modes[mode].playerCount}</td>
              <td>{modes[mode].handPackets.reduce((a, b) => a + b)}</td>
              <td>{modes[mode].tablePacket * 2}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className={styles.fold}>
        <summary>All 12 months</summary>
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
        title="Your turn"
        description="Play a card from your hand. If it matches a month on the table, leave the pair there for a moment. The top card of the deck turns over, and you get a second chance to make a pair."
      />
      <TurnExample />
      <div>
        <a className={styles.primaryLink} href="#practice">
          Try this turn yourself
        </a>
      </div>
      <div className={styles.matchCases}>
        <h3>How many cards match on the table?</h3>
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
          If you play March and draw March, the number of March cards already on the table matters.
          See <a href="#special">special moves</a>.
        </p>
      </div>
    </section>
  );
}

export function ScoringRules() {
  return (
    <section id="scoring" className={styles.guideSection} aria-label="Scoring">
      <SectionHeading
        title="Scoring"
        description="Those March cards matched by month. Once you take them, sort them by kind. A March bright goes with your other brights, and a March ribbon goes with your other ribbons. The game keeps count for you."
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
          count as an animal or 2 pi units. Auto picks the higher score and counts ties as an
          animal. In Room &amp; practice, the host can also choose Animal or Double Pi for the
          entire match.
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
        description={`In a three-player game, a score of 2 / 3 beside your portrait means you need one more point. Once you reach ${modes.gostop.stopThreshold} points (${modes.matgo.stopThreshold} in Matgo), you have a choice.`}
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
            You win the round. The other players pay you points for your sets, plus any bonuses from
            earlier Go calls or penalties.
          </p>
          <small>On the final turn, only Stop is offered if eligible.</small>
        </div>
      </div>
      <p className={styles.decisionExample}>
        Suppose you have three brights without rain and all three Godori birds. That’s{" "}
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
          <strong>Example.</strong> Seven animals without Godori and 11 pi give you 5 points. After
          three Goes, add 2 and double to 14. Seven animals double that to 28. An opponent with 4 pi
          pays double again, bringing their share to 56.
        </p>
      </details>
    </section>
  );
}

const specials = [
  [
    "Jjok",
    "쪽",
    "There’s no March on the table. You play March, then draw March. You get the pair.",
  ],
  [
    "Ppeok",
    "뻑",
    "There’s one March on the table. You play March, then draw another. Leave all three in a stack. Whoever plays the fourth takes them.",
  ],
  [
    "Ttadak",
    "따닥",
    "There are two March cards on the table. You play and draw the other two. Take all four.",
  ],
  [
    "Sweep",
    "싹쓸이",
    "Two cards from different months are left on the table. You pair one with your play and the other with your draw, clearing the table.",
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
        description="When you play and draw the same month, you might pick up an extra card from each opponent or leave a stack for someone else. Here’s how to tell which happened."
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
