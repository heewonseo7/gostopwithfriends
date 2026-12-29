# Design

The web client uses an English-first tabletop with classic Hwatu artwork and Korean scoring terms.

## Table layout

- The stock anchors the center of the felt. Field cards of the same month stay together. Piles keep their places as cards are collected. New months fill vacant spaces from the center out.
- The local hand fans out below the field. Opponents sit across the table with their cards face down. Seat portraits use fixed characters or crops of public card faces, chosen independently of the deal.
- Every seat shows all public captures, grouped into gwang (광), yeol (열끗), tti (띠) and pi (피). Counts come from the server, including the cup allocation and weighted pi. Opponent hands remain concealed.
- On narrow screens, the score and captures sit side by side above the local hand. A full ten-card Matgo hand wraps to two rows.
- Capture arrivals use cosmetic, reduced-motion-aware transitions derived only from adjacent confirmed server revisions. Controls and scores never wait for animation.
- The expandable scoring panel retains full-size cards, scoring combinations and explanations.

[Hangame’s game guide](https://mgostop.hangame.com/guide/combine/03_02_contents.html) and [game modes](https://mgostop.hangame.com/guide/combine/04_05_game_mode.html) show how a central stock and captures at each seat make a busy table easier to follow. [Pmang New Matgo](https://play.google.com/store/apps/details?id=com.neowiz.games.newmatgo&hl=ko) gives the largest cards to the local player. We use these conventions with our own cloth colors, Korean category marks and the project's existing card art.

Rules references include [Pagat Go Stop](https://www.pagat.com/fishing/gostop.html) and [Pmang Matgo help](https://helpdesk.pmang.com/faq/searchFaq.do?fsCategoryId=PF006001002&orderCol=ranking&orderType=ASC).

## Card motion

Fresh confirmed opening snapshots trigger a short staggered deal to the visible hand, field and anonymous opponent backs. Confirmed adjacent turns move played cards, draws, captured cards and transfers from their previous rendered positions. A draw flips face up, and a capture visits the matching card on its way to the seat. Special moves and Go/Stop display an in-table notice. The movement overlay is visual only, uses the existing artwork and never gates server updates or legal actions. Reconnects, skipped revisions, reduced motion, keyboard/pointer input, resize and scroll safely cancel flights. The Last play disclosure below the table shows the full confirmed turn.

The draw pile and all hidden cards use a single red-on-red lattice SVG. [The World of Playing Cards](https://www.wopc.co.uk/korea/hwatu) documents thick red plastic backs on Korean Hwatu. The red layers along the edge of the stock suggest that thickness. The embossed lattice is a design choice. A missing image falls back to the same red motif for every card. The crane emblem is used in the lobby, at the table and in the tab icon.

## Sound, reactions and preferences

The local sound file contains five short samples. The browser unlocks Web Audio on a user gesture and schedules effects from the same confirmed events used for motion. The game never waits for a download, audio permission or a sound to finish. Muting, switching tabs or disconnecting silences scheduled samples. Turning sound back on skips old events. Reduced motion leaves sound under separate user control.

A public special triggers one bilingual stamp. Last play lists all overlapping moves. Portraits respond to captures and lost pi, and expressive dialogue belongs to bots. The final scorecard separates the base score, the payments after multipliers, and the cumulative standings.

The lobby and the signed-in profile open the same Customize dialog. Guests and accounts on this browser share the settings. The preview uses the table’s cloth, portrait crops and a fixed sequence of public sample cards. Auto follows the selected season, or seat order in the classic lobby. Reset look restores Auto, Spring, motion and Blue while keeping audio preferences. No cosmetic choice or sound setting is sent to a room or saved to an account.

Full keeps the original mix. Soft scales each cue to 35% gain. The speaker button remembers that level across muting, unmuting and reload. Try a card plays one short capture sound when enabled. The visual example still works with sound off. The preview respects reduced motion. See the [Game Accessibility Guidelines on audio controls](https://gameaccessibilityguidelines.com/provide-separate-volume-controls-or-mutes-for-effects-speech-and-background-music/) and the W3C patterns for [native radio navigation](https://www.w3.org/WAI/ARIA/apg/patterns/radio/) and [modal focus](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).

The English guide begins with matching, collecting and deciding when to stop. New players can follow an illustrated turn and try it immediately. The live room menu keeps the basic rules at hand. Design references include Apple’s [onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding) and [feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) guidance.

## Round and match results

The result screen leads with the server-authoritative round or match outcome,
round deltas, cumulative standings, and a clear next action. A draw, shared
winner, forfeit and interrupted match are presented separately; forfeits and
failures do not show an unsettled round or invent scores when the server
withholds the game view. Readiness waits on every seat,
including recovery from a disconnected seat. The final table, settlement
breakdown, previous rounds and completed-match fairness proof remain available.

When the round winner also wins the match, the fan features public captures from the highest-scoring group first. On equal points a named trio takes priority. The scorecard shows the server's base score, bonuses, payments and a short explanation of each multiplier. A multi-round finish keeps the round change beside the match total so players can see how someone lost the last round but still won overall. The server decides every outcome.

The scorecard uses left-aligned explanations, grouped point labels and tabular figures. See [Game Accessibility Guidelines on text formatting](https://gameaccessibilityguidelines.com/use-simple-clear-text-formatting/) and [Xbox Accessibility Guideline 101 on readability](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/101).

## December 27 interface and rulebook pass

The visual references are useful for their information architecture rather than
their artwork or branding:

- [Quoridor](https://quoridorgame.com/en/) and
  [Wall Go](https://quoridorgame.com/en/wall-go/rules/) separate getting into a match from learning
  the objective and sequence of play.
- [Card Janggi](https://quoridorgame.com/en/card-janggi/rules/) demonstrates rule concepts with
  concrete card examples, in chronological order.
- [Trickster Hearts](https://www.trickstercards.com/games/hearts/) uses concrete
  hand and score examples to explain decisions.
- [PlayingCards.io](https://playingcards.io/docs/overview) treats cards
  as physical objects in a shared space, distinct from private hands.

The first visit in a tab opens with a short deal and reveals a warbler, crane
and fawn. Tap or press a key to skip it. Select the fan to replay it.
Invitations and reduced motion skip the introduction. The original Hwatu
faces stay intact. The same characters appear at the practice table.

Customize pairs each felt with a wordmark and button palette. Pine and
Midnight use Shrikhand, Plum uses Bagel Fat One and Blue uses Bungee.
Figtree keeps the controls consistent. The fonts are served locally.
The rulebook uses the chosen felt and illustrates the rules with real cards.

The guide now starts with the objective and month families, proceeds through
the turn sequence and scoring, explains Go/Stop, and then offers the existing
practice interaction. The optional month atlas and advanced disclosures keep
edge cases accessible without requiring beginners to read them before playing.
Illustrated score examples are computed by the actual engine. The guide
describes our implemented rules, including its variants, not every regional
or house rule.

The turn guide includes a four-stage, replayable demonstration using the existing
card faces: hand match, stock draw, second match, and collection into the visible
capture area. The animation is local to the guide, never changes a live game,
starts only on request, supports both manual steps and pause, and respects
reduced-motion preferences. The displayed cards are a teaching subset of the field.

## Teaching one turn

The [Institute of Education Sciences practice guide](https://ies.ed.gov/ncee/wwc/PracticeGuide/1) recommends alternating demonstrations with practice and pairing illustrations with explanations. The replay and the interactive lesson share a March match and an August draw. The replay shows the four cards in isolation. Practice places the turn later in Matgo, where two earlier brights and two birds give those same captures a different value.

The lesson shows a subset of the field and highlights only cards that score. The opponent already has the rain bright, so there is no Gwang-bak. The two choices use the engine’s settlement calculation. The lesson test plays a legal deal through both paths. See the [rules audit](rules.md) for the table’s variant of [Pagat’s rules](https://www.pagat.com/fishing/gostop.html).

## Playing at a glance

Tab reaches each playable card. Left and Right cycle within the hand or the available capture choices. Home and End jump to the first and last choices. Enter or Space selects a card and moves focus to the next decision. Release and press again to confirm, or press Escape to return to the selected card. The controls use [native button keyboard behavior](https://www.w3.org/WAI/ARIA/apg/patterns/button/) and ignore repeated activation while a key is held.

Separate public matchmaking, invitations and practice so a guest knows who will be at the table. [Trickster Cards](https://www.trickstercards.com/home/help/play-practice-join.html) provides a useful comparison for these entry points. The room link prefills the code and leaves joining to the recipient.

The hand sorts by month. Field piles keep their positions for the deal. A highlight previews a visible pair after selection. Only targets returned by the game server accept clicks. Each seat shows its base score against its next Go or Stop threshold, including the increase after a Go. The capture trays fan horizontally to protect hand space. Full scoring details remain below the table.

The live table and turn lesson animate transforms and opacity following the [web.dev animation guide](https://web.dev/articles/animations-guide). Pointer or keyboard input cancels cosmetic flights. Scroll and resize measurements coalesce within an animation frame. Reduced-motion mode skips flight measurements. Check the smallest phone layout against [WCAG target size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) when changing card spacing.

## Seasonal companions

The picture button changes the backdrop in the lobby, waiting room and live match. The default spring trio is Bori, Hodu and Dali. Tap a friend or press Enter on its button to cycle through expressions. The card fan replays the opening. Joining with an invitation, waiting in the queue or requesting reduced motion skips the opening. Turning off scenery motion skips it too. A tap can still change a pose.

Auto follows the middle friend in each scene. A pinned companion moves to the center and can guide the practice lesson. Other illustrated seats follow public seat order on this device. A player’s choice is local to this browser. Reactions use confirmed public events, turn, connection and outcome. They never use a hand, unrevealed stock or an opponent’s pending selection.

### Live table

On an illustrated table the visitors lean over the seam, with public scores, a fan of identical backs and four capture piles. The active seat has a gold nameplate and a turn label. The deck and opponents use the same plum blossom back.

Hover or focus a playable card to preview its month on the field. Select it to highlight the available play, then confirm or choose a target. Escape cancels a selection. Only server-provided actions are interactive. The table reserves space above the hand for decisions on phones. Turning off motion also skips card flights and animated reactions.

### Artwork handoff

- Keep scene PNGs under `apps/web/public/assets/mochi/environments`. The CSS table and stitched edge cover the lower part of each landscape. Keep important details in the upper half.
- Store each square portrait and transparent 3 × 3 sheet under `apps/web/public/assets/mochi/characters`. The 1254 px sheets have 418 px cells, in the order defined by `lib/companions.ts`. Keep the gutters free and align paws with the cloth. Next Image serves responsive sizes.
- Register three distinct friends and cloth colors per scene in `lib/seasons.ts`. Keep existing portrait keys stable. Check narrow phones, keyboard navigation, motion settings and a private match before shipping.
