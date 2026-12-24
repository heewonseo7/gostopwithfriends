# Architecture

## Boundaries

- `engine`: deterministic state transitions, rules, scoring, and invariants; no I/O, networking, database, UI, or implicit randomness.
- `protocol`: public actions, event contracts, and player-safe state views.
- `bots`: strategies based on a legal player's view and legal actions.
- `server`: authoritative room state, authentication, randomness, timers, persistence, and transport.
- `web`: user interaction and rendering; never authoritative.
- `ui`: reusable presentational components.

## Proposed runtime

Next.js browser client → persistent Node game server → engine. Supabase will eventually provide account and match persistence. The proposed multiplayer transport is Colyseus; select its version when integrating.

Every accepted action is processed sequentially within its room. Validate the request, derive the next state, verify invariants, and commit only on success. Never send private cards or deck order to clients. Use an action ID and expected revision to handle retry and stale requests.

## Fairness

Use Fisher–Yates with Node cryptographic randomness for production; inject reproducible randomness for tests. The engine receives a shuffled deck. Preserve round inputs and accepted actions privately for replay and investigation. Public commitments are a future feature, not a claim of present fairness.

## Performance

Keep active games in memory; do not use a continuous frame loop. Measure action latency and event-loop delay before optimization. Use workers for heavy bot computation and offline simulations.

## Validation

Unit fixtures, property-based tests, game simulations, and replay equivalence will be added with the engine. The current test checks HTTP health only.
