# Design

The web client uses a distinct, English-first billiard-blue tabletop with classic Hwatu artwork and Korean scoring terms.

## Table layout

- A shared face-up field and face-down stock remain centrally located. Matgo starts with 10 cards per hand and 8 field cards; three-player Go-Stop starts with 7 per hand and 6 field cards.
- The local hand stays below its public captured-card tray. Opponents occupy seats above the field, rotated relative to the local seat.
- Every seat shows all public captures, grouped into gwang (광), yeol (열끗), tti (띠) and pi (피). Counts come from the server, including the cup allocation and weighted pi. Opponent hands remain concealed.
- On narrow screens, condensed two-column opponent capture trays keep every card visible without horizontal scrolling.
- Capture arrivals use cosmetic, reduced-motion-aware transitions derived only from adjacent confirmed server revisions. Controls and scores never wait for animation.
- The expandable scoring panel retains full-size cards, scoring combinations and explanations.

Reference for gameplay conventions: [Pagat Go Stop rules](https://www.pagat.com/fishing/gostop.html) and [Pmang Matgo help](https://helpdesk.pmang.com/faq/searchFaq.do?fsCategoryId=PF006001002&orderCol=ranking&orderType=ASC). Layout and design are our own; these are rules references rather than templates.

## Card motion

Fresh confirmed opening snapshots trigger a short staggered deal to the visible hand, field and anonymous opponent backs. Confirmed adjacent turns move played cards, draws, captured cards and transfers from their previous rendered positions; stock draws have a back-to-front flip. Special moves and Go/Stop display an in-table notice. The movement overlay is visual only, uses the existing artwork and never gates server updates or legal actions. Reconnects, skipped revisions, reduced motion, keyboard/pointer input, resize and scroll safely cancel flights. Full confirmed-turn details remain available below the table.

Original card backs are deferred. The English tutorial and round-result presentation use the existing assets.

## Round and match results

The result screen leads with the server-authoritative round or match outcome,
round deltas, cumulative standings, and a clear next action. A draw, shared
winner, forfeit and interrupted match are presented separately; forfeits and
failures do not show an unsettled round or invent scores when the server
withholds the game view. Readiness waits on every seat,
including recovery from a disconnected seat. The final table, settlement
breakdown, previous rounds and completed-match fairness proof remain available.
No settlement or winner is inferred from cards on the client.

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

Our application stays on the existing blue felt, with vermilion primary
actions, cool-white active states and the original Hwatu assets. The
editorial serif is reserved for lobby and guide titles; controls stay in the
existing UI font. Lighter dividers replace nested capture boxes, keeping
the four public categories and all their cards visible.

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

## Playing at a glance

Separate public matchmaking, invitations and practice so a guest knows who will be at the table. [Trickster Cards](https://www.trickstercards.com/home/help/play-practice-join.html) provides a useful comparison for these entry points. The room link prefills the code and leaves joining to the recipient.

The field and hand sort by month. A highlight previews a visible pair after selection. Only targets returned by the game server accept clicks. Each seat shows its base score against its next Go or Stop threshold, including the increase after a Go. The capture trays fan horizontally to protect hand space. Full scoring details remain below the table.

The live table and turn lesson animate transforms and opacity following the [web.dev animation guide](https://web.dev/articles/animations-guide). Pointer or keyboard input cancels cosmetic flights. Scroll and resize measurements coalesce within an animation frame. Reduced-motion mode skips flight measurements. Check the smallest phone layout against [WCAG target size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) when changing card spacing.
