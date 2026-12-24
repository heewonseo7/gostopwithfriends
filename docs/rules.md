# Rules specification

Status: not finalized.

Research references:

- [Pagat](https://www.pagat.com/fishing/gostop.html)
- [HanGame Matgo scoring](https://hangame-images.toastoven.net/hangame/pc/gostop/introduce/html/duelgo/guide_duelgo03_03.html)
- [Korea.net](https://www.korea.net/NewsFocus/HonoraryReporters/view?articleId=190228)

Initial scope: two-player Matgo, then three-player Go-Stop. Resolve all variants before implementing them.

## To specify

- Deck composition and optional bonus cards
- Dealer selection, dealing, initial stacks and opening win conditions
- Turn order, matching, pending captures, and draw resolution
- Special moves and plain-card transfers
- Scoring combinations, Go/Stop eligibility, and score multipliers
- Round termination, draws, next-round rules, and three-player liabilities

Record the chosen behavior and source for each rule. Do not silently interpret unresolved variants.

## Foundation preset (implemented for dealing only)

These defaults are explicitly provisional; other rules are not yet finalized.

- Use the 48 standard cards, no jokers. The caller supplies a complete shuffled deck.
- Seats are stored in play order (counterclockwise for three-player games). Deal begins at the seat after the dealer and ends with the dealer for each packet.
- Matgo: deal two packets of five per player, with four table cards after each packet. Starting stock: 20. Proposed Go/Stop threshold: 7.
- Three-player Go-Stop: deal four and then three per player, with three table cards after each packet. Starting stock: 21. Proposed threshold: 3.
- Dealer plays first. Dealer selection and prior-round rules are deferred; the caller supplies a dealer.
- The raw deal enters the opening phase. Inspect four-card hands, table quads, and table triples without automatically applying a win, redeal, shake, or stacking transition. Those rules need to be resolved before gameplay starts.
- The top of the stock is index zero. Opening validation requires the expected number of cards in every zone, unique seats, a valid dealer/current player, and each canonical card exactly once.
- Hidden hands, stock order, and private opening diagnostics remain server-side. A player view exposes their own hand, public table and captures, and opponent hand counts.

Reference: [Pagat, deal and layout](https://www.pagat.com/fishing/gostop.html); [HanGame scoring](https://hangame-images.toastoven.net/hangame/pc/gostop/introduce/html/duelgo/guide_duelgo03_03.html).

## Capture-phase preset (implemented, unscored)

The first turn starts only when no opening quad requires adjudication. A table quad takes precedence and marks the deal `redeal_required`; a hand quad marks `opening_quads`. The server must handle redeal or opening settlement later; no point award is assumed. Three table cards of one month are marked as a single stack with no owner.

- One ordinary hand card is played, with a required match selection if two table cards match its month. The server-generated top stock card follows automatically.
- Zero matches puts a card on the floor. One captures the pair. Two need a selection. Three capture the full stack and remember whether the player created that stack.
- When hand and stock cards share a month, zero initial matches makes jjok, one makes ppeok (all three remain stacked), and two makes ttadak (all four captured).
- A stock draw that has two matching table cards pauses in `choose_match`; only the current player can select a legal target.
- Sweep follows the documented narrow two-card/different-month rule. The final turn suppresses jjok, ttadak and sweep rewards, but not stack-capture rewards.
- Special events record potential plain-card reward units per opponent. Actual transfers, including choices and flexible cup treatment, are not implemented. Bombs, shakes, bonus cards, repeated-ppeok termination, opening awards, score calculation, Go/Stop and draw adjudication remain deferred.

The engine stops each completed turn at `turn_complete`, which is the integration boundary for reward settlement and scoring. `advanceUnscored` is a **debug-only** bypass that advances the seat or reports stock exhaustion. Exhaustion in this mode is not a scored draw or winner.

Source: [Pagat, play and special events](https://www.pagat.com/fishing/gostop.html).

## Scoring and round settlement preset (implemented, provisional)

The scored-round wrapper supersedes the earlier capture-only diagnostic for actual points-based rounds. It supports the 48-card deck, ordinary turns, special capture rewards, and Go/Stop. It does not yet implement all traditional special rules.

- Base scoring: 3/4/5 gwang = 3/4/15 (three including rain = 2); yeol and tti score one from five, then one per additional card; pi scores one from ten weighted units, then one per additional unit. Godori adds 5; each ribbon set adds 3. The September cup takes the category yielding the greatest base score, with animal on ties. Use that same classification for penalties and reward eligibility.
- Rewards settle before the active player's score check. For each event, each opponent yields the specified pi units if available. Automatic selection prefers a card exactly matching the remaining units, then lower value, then stable card ID. If only a double is available for a one-unit reward, transfer it whole. Transfers use whole physical cards; no synthetic cards. This deterministic selection replaces the traditional opponent-choice procedure for now.
- First Go/Stop at 7 in Matgo and 3 in three-player Go-Stop. After Go, the active player's base score must exceed its value at the last Go and still meet the threshold. On the final turn, if eligible, only Stop is offered; otherwise stock exhaustion is Nagari.
- Stop: base score + min(Go count, 2), multiplied by 2 for each Go from the third onward. Multiply by two for winner with 7+ animals; for each opponent with zero gwang if winner scores gwang; and for each opponent with 7 or fewer pi in Matgo / 4 or fewer in three-player if winner scores pi. Matgo Go-bak doubles the liability when the opponent previously called Go. In three-player, a sole losing Go declarer bears both individual liabilities, without an additional Go-bak multiplier. If both losers called Go, each bears their own liability (provisional).
- Previous Nagari is a boolean round input: doubles the next settled result, no accumulated streak yet. Opening quads: table quad requires redeal; hand quad awards 10 points per non-quad opponent in Matgo, 5 in three-player, doubled if previous Nagari. Multiple opening-quad holders do not transfer points to one another. No currency or wagering.
- Deferred: shake, bomb, jokers, first/repeated ppeok immediate awards, heodang, oe-myeon and negotiated Nagari, consecutive Nagari accumulation, match lifecycle, and configurable variants. No claim of complete Korean rules compliance yet.

References: [Pagat scoring and payments](https://www.pagat.com/fishing/gostop.html), [HanGame Matgo scoring](https://hangame-images.toastoven.net/hangame/pc/gostop/introduce/html/duelgo/guide_duelgo03_03.html), [Magable scoring example](https://magable.kr/guide/gostop/scoring/). Published variants differ; the choices above are documented project defaults, not universal rules.

## Shake, bomb and draw-only turns (implemented)

- Shake (흔들기) is available when holding exactly three cards of a month with no same-month card on the table. The player may instead play normally. Shake reveals the three cards and plays one chosen card as part of the same action, then draws normally. The other two are publicly known while they remain in hand.
- Bomb (폭탄) is available when holding three cards of a month and the fourth is on the table. The action captures all four, triggers one plain-card reward unit per opponent, and draws normally. The player receives two draw-only credits. One credit may be spent on any subsequent turn to draw without playing a hand card. Credits are counters, not physical cards.
- Each shake or bomb doubles the winner's settlement independently; a losing player's own declarations do not multiply the winner's score. The same month cannot be declared twice.
- Round invariant: the stock size equals all remaining hand cards plus all unspent draw-only credits. A player's remaining hand size plus their credits equals their remaining scheduled turns. Cards remain conserved regardless of credits.
- Sweep detection retains the earlier two-table-card/different-month rule for ordinary plays and shakes; no additional sweep reward for bomb/draw-only moves in this preset. All other normal stock capture rules still apply.
- Sources: [Pagat bomb and compensation rules](https://www.pagat.com/fishing/gostop.html), [DoLink Matgo shake and bomb conventions](https://dolink.kr/game/matgo/). Other household and online variants remain deferred.

Bonus cards, special early termination cases, negotiated draws, and match lifecycle still need separate implementations.

## Optional bonus cards (implemented)

The original 48-card deck remains the default. Enable the provisional 50-card variant explicitly with `createDeck(rng, true)` and `deal({ ..., bonusCards: true })`. It contains one two-pi and one three-pi bonus card (보너스피); neither belongs to a month or matches another card.

- Opening floor bonuses belong to the dealer; draw replacements from the stock until all floor cards are ordinary cards.
- On a player's own turn, they may claim a bonus from their hand and receive the next stock card privately. This consumes no scheduled turn. A replacement bonus can be claimed again. Score eligibility is evaluated when the actual turn completes, not during a claim.
- Stock bonuses are collected while drawing until an ordinary card is reached. If that turn produces a ppeok, those bonuses attach to the stack and belong to whoever later captures it. Otherwise they join the active player's captures.
- If the last scheduled ordinary draw leaves bonus cards at the bottom of the stock, award those trailing bonuses with the last draw. This is an explicit project choice to preserve card conservation; it needs playtesting against Korean conventions.
- Effective stock = physical stock minus all bonuses still in the stock or hands. Effective stock, rather than physical stock, equals remaining hand size plus draw-only credits. Stack-attached bonuses are counted in physical card conservation.
- Bonus cards count as weighted pi and may be transferred as whole cards by the existing reward resolver. Opponent views never reveal replacement cards.

Reference: HanGame Matgo bonus-card guide. First/third ppeok awards, heodang and negotiated draws remain separate unresolved termination rules.

## Exceptional points and termination presets

Sources differ: [Pagat](https://www.pagat.com/fishing/gostop.html) describes a first-turn award of 3 per opponent and a terminal third ppeok worth 5; [HanGame Shin Matgo](https://mgostop.hangame.com/guide/combine/02_02_rule.html) describes initial consecutive ppeok awards of 7, 14 and 21; [HanGame Matgo](https://hangame-images.toastoven.net/hangame/pc/gostop/introduce/html/duelgo/guide_duelgo03_03.html) describes 허당 after five consecutive captureless turns, ending the round for 7 points.

- Default three-player preset `traditional`: first personal turn ppeok earns 3 from each opponent immediately; the third total ppeok by the same player ends the round for 5 per opponent, even if previous stacks were captured.
- Default two-player preset `hangame_matgo`: ppeok on the first personal turn earns 7, on the second consecutive personal turn 14, on the third 21. A non-ppeok breaks the initial sequence; no further consecutive awards beyond the third. These are side awards, not automatic wins. Five consecutive completed personal turns with no captured cards ends the round for 7 points (허당).
- `none` disables these exceptional rules. Presets are server-selected, with HanGame Matgo available only for two players and traditional available in either mode.
- Side awards are separate from base score, do not affect Go/Stop eligibility, and remain payable if a subsequent Stop or Nagari occurs. Record them once per completed turn; hand bonus claims and pending match selections do not count as turns. Capturing any card, including a claimed bonus or transferred pi, resets a captureless streak. A bonus stranded in a ppeok stack does not count as a capture.
- Exceptional terminal results take precedence over Go/Stop and exhaustion; fixed terminal awards double after prior Nagari but bypass ordinary score multipliers. Side awards are not doubled. These settlement details are project choices, not a claim that online variants all agree.
- Negotiated Nagari (쇼당), oe-myeon liability, and draw streak accumulation are deferred; ordinary stock-exhaustion Nagari remains supported.

## Multi-round match lifecycle

HanGame's [Matgo guide](https://mgostop.hangame.com/guide/combine/02_01_rule.html) places the previous winner first in the next round; [Pagat](https://www.pagat.com/fishing/gostop.html) keeps the same dealer and doubles the following decisive settlement after Nagari.

- A server-created match has fixed seats, mode, exception preset and bonus-card setting. The server chooses the first dealer uniformly at random (or specifies a seat for deterministic testing).
- Points-only matches default to 10 completed rounds, configurable from 1 to 100. The round limit, cumulative zero-sum points, and shared match winners in case of a tie are project choices for bounded online sessions, not traditional universal rules.
- The completed round is added to the match ledger exactly once at settlement, including all side awards. Opening quads and Nagari count as completed rounds; invalid floor-quad deals do not count.
- The previous round winner deals next. On Nagari, keep the previous dealer. If multiple players have an opening-quad win, select the first winner in seat order starting at the previous dealer (explicit tie convention).
- Carry Nagari forward until a decisive result. Track consecutive draws, but the next decisive settlement doubles only once, consistent with the existing boolean rule preset; side awards are not doubled. A redeal neither consumes nor increases carryover.
- Each deal (including retries) uses fresh Fisher–Yates randomness supplied by the server. Retry invalid floor-quad deals up to 32 attempts, then fail closed without committing state. No seed or deck order appears in player views.
- Match phases: `playing`, `round_over` (server-controlled intermission), `finished`. The server explicitly advances after intermission; clients cannot skip rounds. A match-wide revision never resets, so a stale action from a prior round is rejected. The engine does not perform networking, scheduling, persistence or real-money settlement.
