# Go-Stop

An English-first platform for traditional Korean Hwatu games.

The engine foundation implements the standard deck, shuffling, dealing, and opening validation. Ordinary turn resolution and special-capture detection are implemented. The provisional scoring preset, reward settlement, and Go/Stop are implemented. Shake and bomb are implemented. Optional 50-card bonus play is implemented. Mode-specific exceptional termination and side awards are implemented. Multi-round points-only matches are implemented. Negotiated draws and three-player oe-myeon liability are deferred, as do multiplayer, authentication, artwork and persistence.

## Setup

Requirements: Node.js 24 and pnpm 11.25.0 (see `packageManager`).

```sh
pnpm install
pnpm dev
```

- Web: http://localhost:3000
- Server health: http://localhost:3001/health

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
supabase/       Future database migrations
```

## Development order

1. Finalize card metadata and Korean rule presets.
2. Implement shuffle, dealing, game state, transitions, and validation.
3. Add scoring, special actions, terminal gameplay, tests, and benchmarks.
4. Connect multiplayer server and frontend.
5. Add accounts, matchmaking, persistence, and original artwork.

See [architecture](docs/architecture.md), [rules](docs/rules.md), and [cards](docs/cards.md).

Colyseus and Supabase are planned integrations, not installed or configured yet. The server currently uses Node's HTTP module solely for a health endpoint.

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

See [shuffle commitments and deterministic replay](docs/fairness.md). These are local audit primitives; the multiplayer commit/contribute/reveal exchange is not yet wired up.
