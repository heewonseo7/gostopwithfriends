# Go-Stop

An English-first platform for traditional Korean Hwatu games.

This repository is a development scaffold. It does not yet implement game rules, multiplayer, authentication, artwork, or persistence.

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
