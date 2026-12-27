# Go-Stop

An English-first platform for traditional Korean Hwatu games.

The engine foundation implements the standard deck, shuffling, dealing, and opening validation. Ordinary turn resolution and special-capture detection are implemented. The provisional scoring preset, reward settlement, and Go/Stop are implemented. Shake and bomb are implemented. Optional 50-card bonus play is implemented. Mode-specific exceptional termination and side awards are implemented. Multi-round points-only matches are implemented. The multiplayer protocol, in-memory room controller, WebSocket transport and guest session recovery, decision deadlines, administrative forfeits, rate limits and resource cleanup are implemented. A functional guest browser lobby, interactive text-card board, capture scoring displays, round settlements, confirmed-turn feedback and an artwork integration scaffold are implemented. Negotiated draws, three-player oe-myeon liability, authenticated game sockets, final artwork and match persistence remain deferred. The initial Supabase profile schema, database policy tests and browser account onboarding are included.

## Setup

Requirements: Node.js 24 and pnpm 11.25.0 (see `packageManager`).

```sh
pnpm install
pnpm dev
```

- Web: http://localhost:3000
- Server health: http://localhost:3001/health

Open the web app in two independent tabs to create and join a Matgo room. See [browser client](docs/browser-client.md) for refresh recovery and fairness details. See the [artwork checklist](assets/cards/README.md) for original card exports.

Optional local environment files can be copied from each app's `.env.example`. Never commit secrets.

## Commands

| Command           | Purpose                               |
| ----------------- | ------------------------------------- |
| `pnpm dev`        | Start both apps                       |
| `pnpm dev:web`    | Start Next.js only                    |
| `pnpm dev:server` | Start Node server only                |
| `pnpm build`      | Build the web app                     |
| `pnpm typecheck`  | Typecheck all workspaces              |
| `pnpm test`       | Run tests                             |
| `pnpm test:watch` | Watch tests                           |
| `pnpm format`     | Format source                         |
| `pnpm check`      | Typecheck, test, and check formatting |

## Repository

```text
apps/
  web/          Next.js frontend
  server/       Authoritative game server
packages/
  engine/       Pure TypeScript game logic
  protocol/     Client/server contracts
  bots/         Computer opponents
  ui/           Shared UI components
assets/         Original asset source files
docs/           Specifications and decisions
scripts/        CLI tooling and simulations
supabase/       Profile schema migrations and database tests
```

## Development order

1. Finalize card metadata and Korean rule presets.
2. Implement shuffle, dealing, game state, transitions, and validation.
3. Add scoring, special actions, terminal gameplay, tests, and benchmarks.
4. Connect multiplayer server and frontend.
5. Add accounts, matchmaking, persistence, and original artwork.

See [architecture](docs/architecture.md), [rules](docs/rules.md), and [cards](docs/cards.md).

The game server uses the lightweight `ws` transport over a persistent connection. Supabase is used for the account schema and browser registration/login; game sockets still use guest sessions. See [authentication](docs/authentication.md) for local migration and policy tests. WebSocket endpoint: `ws://localhost:3001/ws`.

## Engine foundation

```sh
pnpm engine:deal --mode matgo --seed 42
pnpm engine:deal --mode gostop
pnpm engine:check-shuffle --games 10000
```

The terminal deal command prints private cards for development only. The diagnostic verifies shuffled opening states; full game simulation is not implemented yet.

Run an unscored capture-phase simulation with `pnpm engine:simulate-turns --games 10000`.

Run scored-round simulations with `pnpm engine:simulate-rounds --games 10000`. Add `--bonuses` to enable the 50-card variant or `--no-exceptions` to disable the exceptional rules.

Run complete match simulations with `pnpm engine:simulate-matches --matches 1000 --rounds 10 --bonuses`.

## Play in the terminal

```sh
pnpm engine:play
pnpm engine:play --mode matgo --rounds 3 --bonuses
pnpm engine:play --mode gostop --rounds 3 --bonuses --bot random
pnpm engine:play --mode matgo --rounds 3 --seed 42 --auto
```

It is a points-only game against one or two local bots. Enter a numbered legal action, `a` to let the bot select one action for you, `?` for help, or `q` to quit. Press Enter at the end of each round to continue. The default is one round, standard 48-card Matgo and greedy bots. `--auto` plays all seats without prompting. `--seed` enables reproducible debug games; otherwise the deck uses Node's secure random source.

The terminal shows your own hand, public matches, captured cards, scores and special events. Other hands and future stock cards remain hidden. No external service or database is needed.

## Engine diagnostics

```sh
pnpm engine:check-shuffle --games 100000 --bonuses
pnpm engine:benchmark --samples 20000 --rooms 32 --rounds 10 --bonuses
pnpm check
```

See [validation and latency baseline](docs/security.md) for trust boundaries, measurements, and remaining multiplayer security requirements.

## Match audit

```sh
pnpm engine:audit --demo --rounds 3 --bonuses --out proof.json --manifest start.json
pnpm engine:audit --verify proof.json --manifest start.json
```

See [shuffle commitments and deterministic replay](docs/fairness.md). The room controller now implements the commit/contribute/acknowledge/reveal exchange. See [multiplayer protocol](docs/protocol.md) for the message contracts and remaining networking work.

## Multiplayer smoke test

Start the game server in one terminal:

```sh
pnpm dev:server
```

In another terminal:

```sh
curl http://localhost:3001/health
pnpm multiplayer:smoke --mode matgo --rounds 3 --bonuses
pnpm multiplayer:smoke --mode gostop --rounds 3 --bonuses
pnpm multiplayer:smoke --mode matgo --rounds 3 --bonuses --reconnect
pnpm multiplayer:smoke --mode gostop --rounds 3 --bonuses --reconnect
```

The smoke test opens actual WebSocket connections using Node's built-in browser-compatible client, completes a match, and verifies the final proof. It does not require a UI or accounts. It is not a production latency benchmark.

With `--reconnect`, a client disconnects after the fairness handshake, resumes its reserved seat, confirms its private view is unchanged, then completes and audits the match. Guest sessions and resume tokens are only valid in the current server process.

## Turn timer smoke test

For a fast timeout test, start the server with shortened online-clock durations (development only):

```sh
TURN_MS=1500 READY_MS=1500 pnpm dev:server
```

In another terminal:

```sh
pnpm multiplayer:smoke --mode matgo --rounds 3 --bonuses --timeout
pnpm multiplayer:smoke --mode gostop --rounds 3 --bonuses --timeout
pnpm multiplayer:smoke --mode gostop --rounds 3 --bonuses --forfeit
```

These simulations expect an administrative forfeit rather than a normal match proof. Unset the overrides for regular 30-second decision clocks. See [timing and forfeits](docs/timing.md).

## Resource protection tests

```sh
pnpm exec vitest run apps/server/tests/limits.test.ts apps/server/tests/rooms.test.ts apps/server/tests/transport.test.ts
```

These tests run real WebSocket clients against local ephemeral servers, demonstrating throttling, reconnect quota persistence, abuse closure, IP admission limits, room expiry and credential revocation. See [resource limits](docs/limits.md) for defaults and configuration. Do not treat the configured connection cap as measured production capacity.

## Network benchmark

```sh
pnpm multiplayer:benchmark --rooms 32 --rounds 3 --bonuses
pnpm multiplayer:benchmark --rooms 128 --rounds 3 --bonuses
```

The benchmark starts its own local server process, runs concurrent complete matches, measures action acknowledgement and all-view delivery latency, throughput, memory and event-loop delay, verifies every final proof, and checks that resources are reclaimed. See [network benchmark results and methodology](docs/network-benchmark.md). No separate server startup is required.
