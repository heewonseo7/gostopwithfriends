# Browser client (phases 7.1–7.6)

Run `pnpm dev` from the repository root, then open http://localhost:3000 in two independent browser tabs (three for Go-Stop). Create a room, copy the six-letter invite code, join from the other tabs, and start as host. The lobby allows guest play without signing in; advanced game settings are optional. Room codes are case-insensitive and distinct from the UUID used to verify a match. Card tiles use engine metadata plus any available local artwork. Quick play also supports separate public queues for both modes.

- The native WebSocket client uses `NEXT_PUBLIC_GAME_SERVER_URL` (default `http://localhost:3001`), translating an HTTP(S) origin to a WS(S) endpoint at `/ws`. Configure the public URL before building and allow the site's origin on the server. Use HTTPS for deployment; localhost is a secure context for development.
- Each tab stores its guest resume token and retained fairness data in sessionStorage, scoped by endpoint. Reloading or reconnecting resumes the same server seat if it is still reserved. Duplicating a tab may copy its token; choose New guest in the duplicate. Guest sessions are not accounts and are not durable across server restarts.
- Commands use unique request IDs and current match revisions. Only one command is outstanding at a time. Delivery uncertainty triggers reconnect and authoritative snapshot recovery rather than replaying a potentially applied action. The server remains authoritative for legal moves, scores and timing; the countdown is only a display estimate.
- The browser checks the initial shuffle commitment against the room settings, generates a cryptographically random 256-bit nonce, and retains both before submitting. It checks the manifest against that commitment, the complete seat list, its own nonce and the advertised SHA-256 fingerprint before acknowledging. A missing or changed original contribution cannot be silently replaced. This is not a full browser replay verifier.
- A normally completed match permits downloading its proof and locally retained start manifest. Audit them from the repository root:

  ```sh
  pnpm engine:audit --verify ~/Downloads/ROOM-proof.json --manifest ~/Downloads/ROOM-manifest.json
  ```

  Replace ROOM with the actual room ID. Proofs reveal historical hands and undealt cards. Forfeits and failed matches do not produce completed-match proofs. Keep downloads before the room expires.

- Browser message validation checks the envelope and basic snapshot structure; the server enforces the full protocol and engine invariants.

## Card interaction (phase 7.2)

- Select a card in your hand. Confirm Play, Claim, or Shake when offered. For a two-card match, select one of the highlighted table cards to commit the exact server-supplied play action. Deselect by clicking the selected card again or choosing Cancel selection.
- If a stock draw requires a choice, the public drawn card appears above the table and the eligible table cards become capture buttons. Bomb, Draw only, Go, and Stop remain explicit actions when offered.
- Controls are projected exclusively from the current player-specific legal-action list; the browser does not compute game rules. Unsent selection is discarded when a room/match revision, seat, or action lock changes. No board state is mutated optimistically. Native buttons support keyboard operation.
- Test manually using separate tabs: try selecting a card out of turn, selecting/canceling a card on your turn, choosing a highlighted match, then reloading while a card is selected. Verify that opponent hands remain hidden, and that a peer disconnect pauses both players.

## Capture scores and settlements (phase 7.3)

- Captured cards are partitioned into gwang, yeol, tti and pi. Category counts, base points, Godori and ribbon combinations, Go counts and shake/bomb counts come from the authoritative round snapshot. Captured score is distinct from cumulative match points.
- Pi counts represent scoring units rather than physical card count. Double/triple pi tiles show their value; the chrysanthemum cup follows the server's selected allocation without counting twice.
- End-of-round settlement shows the result reason, winners, signed net point changes, base and Go bonuses, individual multipliers, redirected liability and side awards. Draw and opening/exception results use the reported settlement rather than assuming a normal Stop. Completed previous rounds are expandable. Forfeits remain administrative outcomes, not fabricated scoring results.
- Bench/manual check: finish a two-round match, compare the round settlement to the terminal proof audit, and verify that captured scores reset on the next round while match points and prior settlements persist.

## Confirmed turn feedback (phase 7.4)

- A presentation reducer compares adjacent match revisions of the same connected seat and round. It renders lightweight CSS entrance motion for public played cards, stock draws, bonus claims and special moves, highlights new table/capture destinations, reports actual pi transfers, and highlights the active seat.
- Pending match resolution displays only the newly confirmed capture/transfer, not another draw. Go and Stop are independent feedback. Duplicate room snapshots retain the existing event, while reconnects, skipped revisions, peer disconnection and round changes discard it.
- Motion is purely cosmetic; no timers, animation queues or optimistic board edits are used to control legal actions. If several actions arrive before rendering, only the latest event is displayed. The OS reduced-motion preference disables entrance animations without removing the event text.
- The latest event is shown in a small public move strip; the tabletop now adds decorative board-to-board flights using the existing assets; sound remains deferred. Test manually with two tabs, a pending stock match, bonus claim, Go/Stop, a reconnect and reduced motion.

## Artwork integration (phase 7.5 scaffold)

All card areas now share the same artwork renderer. The registry-derived local inventory allows partial decks; missing, ambiguous or failed images use text placeholders. The deck count is displayed with a single shared back. Nothing about private hands or the draw order changes. See [card export instructions](cards.md) and the [artwork checklist](../assets/cards/README.md). The reference deck can generate all 48 standard faces; missing bonus/back exports fall back to text.

## Responsive layouts and keyboard access (phase 7.6)

- The board wraps cards in a compact grid without horizontal card carousels. Room details collapse after a match begins; the clock, turn, disconnect notices and active board stay visible. Last-move detail and captured cards follow the playable board. Capture scores use two player columns on wider windows.
- Select a hand card with Tab and Enter/Space. Keyboard activation moves focus to the first legal capture target or selected-card action. Tab/Shift+Tab reaches alternatives; Escape or Cancel returns focus to the selected hand card. Accepted actions refocus the board heading. Unsent selections still reset on authoritative updates; if a focused option disappears, the heading is the fallback. Pointer selection does not auto-jump to another control.
- A visible Selected/Capture label complements color and pressed state. Card buttons have accessible names and descriptions, the action prompt is announced politely, and the ticking timer is not a live announcement. Reduced-motion support remains unchanged.

Manual browser checklist (two guest sessions, three for Go-Stop):

1. At 320, 390, 768 and 1280 CSS pixels, check that the table, full hand, captures, lobby and settlement fit without horizontal page scrolling. Repeat at 200% zoom.
2. Play an ordinary card, choose among two captures, claim a bonus, and choose Go/Stop. Ensure the prompt and action buttons are visible when needed.
3. Without a mouse, Tab to a hand card, press Enter, verify focus moves to the legal target/action, and press Escape to return to the selected hand card. Confirm another selection, submit, and verify focus returns to Game board. Disconnect the peer or let the turn expire with a card focused; ensure no stale action can be submitted.
4. With a screen reader, verify the board/table/hand region names, month/category descriptions, selected state, active turn and prompts. Confirm the timer does not announce every tick.
5. Check touch targets, text legibility, keyboard focus rings and the OS reduced-motion setting on actual devices.

Optional identity, public matchmaking and account persistence are documented in [authentication](authentication.md) and [matchmaking](matchmaking.md). End-of-round and final presentation are described in [design](design.md).
