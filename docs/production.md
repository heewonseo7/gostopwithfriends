# Production readiness

The points-only game runs on [Netlify](../NETLIFY.md). Pushes to `main` release
the client and multiplayer server together. Review the checks below before
merging changes that affect gameplay, authentication or persistence.

## Local release checks

Use Node 24 and the repository's pinned pnpm version.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm assets:check
pnpm multiplayer:benchmark --rooms 32 --rounds 3 --bonuses
```

The benchmark runs only against an isolated local server. Review acknowledgement
and all-view p95, event-loop delay and cleanup; it is not a deployed capacity
guarantee. For actual socket smoke tests, run `pnpm dev:server` and in another
terminal:

```sh
pnpm multiplayer:smoke --mode matgo --rounds 3 --bonuses --reconnect
pnpm multiplayer:smoke --mode gostop --rounds 3 --bonuses --reconnect
```

For accounts, use an already running local Docker/OrbStack environment and
Supabase CLI from the repository root. Review both migrations, then run
`supabase migration up --local` and `supabase test db --local`. CI uses a
fresh ephemeral local database and does not link to a hosted project.
See [authentication](authentication.md) for environment variables and account
testing.

## Manual browser acceptance

- Guest: play via a six-letter private code and public quick play in two and
  three independent browser profiles. Cancel a search, close a waiting tab,
  recover a matched seat, and verify no opponent hand or stock order is exposed.
- Complete two or more private rounds including Go/Stop or a draw. Confirm the
  round increments only once every player is ready, the final standings and
  settlements match the server, and the retained manifest and proof download
  work. Test a forfeit and a failed handshake separately.
- Check 320, 390 and desktop widths, keyboard-only controls, reduced motion and
  actual touch devices. Test the English tutorial at `/learn`.
- For optional accounts, verify registration/login, profile ownership, duplicate
  account rejection in a room or queue, account-owned match history, statistics,
  and guest play after signing out. Compare persisted rows to the server result.

## Before public launch (requires owner decisions)

- Choose HTTPS hosting for Next.js and a long-running Node 24 process for the
  WebSocket server. A static page or short-lived serverless function alone
  cannot host this in-memory match controller. Keep one game-server instance
  until room affinity and shared matchmaking are implemented.
- Set `NEXT_PUBLIC_GAME_SERVER_URL` to the HTTPS game server origin before
  building. On the game server set `HOST=0.0.0.0` only behind a controlled
  proxy, the appropriate `PORT`, and `WS_ALLOWED_ORIGINS` to exact allowed
  frontend origins. Terminate TLS at the proxy, allow `/ws` upgrades and
  WebSocket idle timeouts longer than heartbeat intervals. Restrict direct
  access to the server and configure HTTP/WS admission and abuse protection.
  The current peer-IP limiting uses immediate connection IPs; do not trust
  arbitrary forwarded headers. Consider shared-NAT effects when setting limits.
- Start accounts disabled unless both client and server Supabase settings are
  complete. Verify allowed auth redirects, email confirmation, service key
  isolation, and policy tests. Review and explicitly approve remote migrations
  before applying them. Never put service keys in public build variables.
- Configure health monitoring (`GET /health`), process restart and alerting
  for resource saturation and result-write failures. Provide a graceful
  shutdown window; active games and pending result writes remain in memory.
  A process restart loses active matches, queues and resume tokens. Best-effort
  result retries are not durable across crashes; a durable outbox and recovery
  strategy are required if guaranteed statistics are a release promise.
- Existing 48 standard faces are available; the two bonus images and original
  card back still use fallback rendering. Review attribution and asset
  permissions before launch. No additional artwork was produced in this pass.
- The app supports points only. No money, stakes, rankings, payments, cross-
  instance queues or anti-collusion enforcement are implemented. Confirm the
  selected Korean rule variants with real players.

Do not deploy, apply remote migrations, or enable paid services as part of
local checks. CI and browser smoke success are not a substitute for staging
with the actual hosting, proxy and Supabase settings.
