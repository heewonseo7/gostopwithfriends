# Architecture

## Boundaries

- `engine`: deterministic state transitions, rules, scoring, and invariants; no I/O, networking, database, UI, or implicit randomness.
- `protocol`: public actions, event contracts, and player-safe state views.
- `bots`: strategies based on a legal player's view and legal actions.
- `server`: authoritative room state, authentication, randomness, timers, persistence, and transport.
- `web`: user interaction and rendering; never authoritative.
- `ui`: reusable presentational components.

## Runtime

Next.js browser client → persistent Node game server → engine. Optional Supabase authentication and immutable match-summary persistence are separate from the game hot path. Public matchmaking queues and rooms share one server process. The transport uses a pinned version of `ws` instead of Colyseus because the controller already handles room lifecycle, routing and authoritative state. This avoids duplicating room management.

Every accepted action is processed sequentially within its room. Validate the request, derive the next state, verify invariants, and commit only on success. Never send private cards or deck order to clients. Use an action ID and expected revision to handle retry and stale requests.

## Fairness

Use Fisher–Yates with Node cryptographic randomness for production; inject reproducible randomness for tests. The engine receives a shuffled deck. Preserve round inputs and accepted actions privately for replay and investigation. The in-memory room controller publishes a server commitment, collects player nonces, requires manifest acknowledgement, and exposes a replay proof only after completion. The WebSocket transport is integrated; the browser independently verifies and retains the observed manifest.

## Performance

Keep active games in memory; do not use a continuous frame loop. The transport schedules the nearest authoritative game or room-retention deadline and processes expired deadlines before commands. Bounded connection/session quotas, proof budgets and periodic idle-session/peer cleanup constrain single-process resource use. Measure action latency and event-loop delay with the [network benchmark](network-benchmark.md) before optimizing. Use workers for heavy bot computation and offline simulations.

## Validation

Engine fixtures, game simulations, replay verification, and in-process room protocol tests and localhost WebSocket integration tests cover both modes. See [protocol](protocol.md) for the message lifecycle and trust boundary.
