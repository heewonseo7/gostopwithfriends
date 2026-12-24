# @gostop/engine

Pure TypeScript game logic. Foundation: standard card registry, injected Fisher–Yates shuffle, deal rules, opening state validation, private opening inspection, and player-specific views.

Ordinary turn resolution, special-capture rewards, provisional scoring and Go/Stop are implemented. Shake, bomb and draw-only credits are implemented. Optional 50-card bonus play is implemented. Mode-specific ppeok awards and exceptional termination are implemented. Multi-round matches are implemented. Negotiated draws, oe-myeon and multiplayer remain deferred.

From the repo root:

```sh
pnpm engine:deal --mode matgo --seed 42
pnpm engine:deal --mode gostop
pnpm engine:check-shuffle --games 10000
pnpm test
```

The deal CLI is a full-information development tool, not a player-facing UI. Seeded randomness is only for tests and debugging. Without a seed, the CLI uses Node's secure `randomInt`; the engine requires a random source as an explicit input.

The diagnostic measures initial deals, not complete games. Its first-card frequency summary does not certify fairness.

## Turn resolution

`startRound` transitions from the raw opening state to play or an explicit opening exception. `getLegalActions` enumerates permitted moves. `applyTurnAction` resolves hand and stock matching, stack creation/capture, pending choices, and special-event metadata. Each accepted transition validates state and preserves the previous state.

```sh
pnpm engine:simulate-turns --games 10000
```

The simulator plays ordinary capture turns until exhaustion, skipping opening exceptions. It uses `advanceUnscored` strictly for diagnostics; use the scored-round wrapper for reward settlement and Go/Stop decisions.

## Scored rounds

`startScoredRound`, `getRoundActions`, `applyRoundAction`, and `getRoundView` are the higher-level interfaces for points-based play. The round settles plain-card transfers before checking Go/Stop eligibility. The lower-level capture engine is retained for tests.

```sh
pnpm engine:simulate-rounds --games 10000
pnpm engine:simulate-rounds --games 10000 --bonuses
pnpm engine:simulate-rounds --games 10000 --no-exceptions
```

See the provisional rule choices in `docs/rules.md`. This does not yet implement all traditional special rules.

## Matches

`createMatch(options, randomInt)` creates a bounded points-only match with fixed seats and rule settings. The caller supplies secure randomness (Node's `crypto.randomInt` in production). `applyMatchAction(state, player, expectedRevision, action)` applies an authoritative player command; `advanceMatch(state, expectedRevision, randomInt)` is server-only and begins the next round after the intermission. `getMatchView` returns a player-safe view with cumulative standings, round summaries and legal actions. Do not send the internal state to clients.

```sh
pnpm engine:simulate-matches --matches 1000 --rounds 10 --bonuses
```
