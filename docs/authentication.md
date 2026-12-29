# Accounts and authentication

## Phase 8.2: player profiles

Supabase Auth manages credentials, verification and sessions. The separate
`public.profiles` table stores only a stable Auth user UUID, unique username,
and immutable creation timestamp. Guest room sessions remain in-memory and
do not create Auth accounts.

### Profile lifecycle

1. Register through Supabase Auth (email/password initially).
2. Sign in and complete any required email verification.
3. Claim a username by inserting **only** the username into `public.profiles`.
   The database assigns the UUID from `auth.uid()`. A missing profile is a
   valid onboarding state, not an authentication error. No trigger modifies
   the Auth signup transaction.
4. A username conflict should prompt a different name. The database's unique
   constraint handles simultaneous claims. Usernames are 3–20 lowercase ASCII
   letters, digits, and underscores, starting with a letter. The future client
   will trim and lowercase input before submission, but constraints are enforced
   in the database.
5. Update only the username. The stable UUID remains the identity used for
   friendship and match-history relations, not the mutable username.
6. Auth-account deletion removes the profile by foreign-key cascade. The
   browser cannot directly delete profiles.

Signed-in users may read the public player directory (UUID, username and
creation timestamp), enabling friend discovery. The anonymous role has no table
grants. Row-level policies and explicit column grants restrict writes to the
owner, and only the username can be supplied or updated. Email and credentials
remain in the private Auth schema. No service-role key is required for profile
onboarding, reads or updates.

Game-socket account verification is implemented in F9 below. The server verifies an access token and never trusts a client-supplied UUID or username. Guest flows remain available. Do not store access tokens, secrets or passwords
in logs or game records.

## Local database workflow

From the repository root, with the local Supabase stack already running:

```sh
supabase status
supabase migration up --local
supabase migration list --local
supabase test db --local
```

The SQL migration creates the profile table and policies; the pgTAP tests
impersonate authenticated and anonymous roles using transaction-scoped fixture
accounts. The transaction rolls back after testing. Use the local instance
only. Do not run `supabase db reset` against a database containing data you
want to keep; a reset recreates it. Do not push migrations to a hosted project
until reviewed.

In Supabase Studio, inspect the public schema's profiles table, constraints and
RLS policies. Empty profiles are expected until the registration/onboarding UI
is implemented. `pnpm check` runs JavaScript/TypeScript tests; database policy
tests are run separately through the Supabase CLI.

## Phase 8.3: browser authentication and onboarding

The browser uses the pinned official Supabase JavaScript SDK, with automatic
session refresh, PKCE email verification redirects, and its normal browser
storage. Auth callbacks only update state; profile requests run outside the
callback. Profile reads first verify the session against Supabase Auth, and
each PostgREST request carries the initiating session's access token. RLS is
the authorization boundary, not the browser UI. No privileged key is used.

### Configure local development

1. Run `supabase status` and copy the local API URL and publishable key (or
   legacy anon key if that is what your CLI displays). Never copy a service-role
   key or secret key into a public environment variable.
2. Create or edit `apps/web/.env.local` (ignored by Git):

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_LOCAL_PUBLISHABLE_OR_ANON_KEY
   ```

   Preserve any existing game-server configuration. Use the API URL from your
   own status output if different. Leave both variables unset for guest-only
   operation. These values are build-time public configuration; rebuild or
   restart Next.js after changing them.

3. Ensure the Auth site URL and redirect allowlist in the generated
   `supabase/config.toml` (or config.jsonc, depending on your CLI) allow the
   exact frontend origin you use, such as `http://localhost:3000/`. If you use
   `http://127.0.0.1:3000/` instead, configure and consistently use that
   origin. Restart the local stack if you change its configuration. Do not
   disable email confirmation just to bypass an onboarding test.

   Configure the Auth password minimum to at least 8 characters before
   release; the registration form checks this length, but the provider's
   settings enforce the actual password policy.

4. Run:

   ```sh
   supabase migration up --local
   supabase test db --local
   pnpm install --frozen-lockfile
   pnpm check
   pnpm build
   pnpm dev
   ```

### Manual local account test

- Open the frontend, select Create an account and register with a test email
  and password. If email verification is required, open the local email
  testing dashboard (URL from `supabase status`) in the same browser profile,
  follow the confirmation link, and sign in if necessary.
- Choose a username. Inspect `public.profiles` in Supabase Studio and verify
  the ID matches the Auth user. Refresh the page and check that the account
  and username persist.
- Register a second account in a separate browser profile or private window.
  Try claiming the first username, then claim an unused one. Normal tabs in
  the same browser profile share the SDK's account session.
- Sign out and sign back in. Check that username onboarding is not repeated
  and guest room creation/joining still works. With no account-service
  configuration, the existing guest-mode gameplay remains available.
- Check failed sign-in and temporary Auth outage. The UI should report
  failure, not present an unverified profile as a signed-in account.

The account UI is visible in the lobby. F9 below describes the game-server identity binding and saved match history.

## F9: account-owned game results

Accounts are optional, with the same guest transport and shuffle proof for all
players. A signed-in browser attaches its current access token only to a room
entry command (`create_room`, `join_room`, or `join_queue`), over WSS or local development WS.
The server verifies it against Supabase Auth's user endpoint. No UUID, username,
points, or winner submitted by a browser are accepted as authoritative.

The verified UUID is kept privately for that room seat, not sent to opponents,
included in the fairness manifest, or retained with the browser's resume token.
A resume token restores the same seat until the grace period elapses. Signing in
or out does not transfer ownership of a match already in progress. The same
account cannot occupy two seats in one room or multiple public queue entries. To play anonymously, sign out
before entering a new room. A failed account verification leaves the room
unchanged; sign out to use the anonymous flow if the provider is unavailable.

When an all-human game finishes or is forfeited, the server emits one immutable result
per registered participant, derived only from the engine standings and terminal
outcome. Forfeits record the points of completed rounds only; shared highest
scores in a completed match count as ties. Failed shuffle/engine/disconnect
sessions are not match results. Guest participants are never inserted. History
is private; only the owner has SELECT privileges under RLS. No authenticated
browser can insert, update, or delete results. Statistics aggregate all of the
owner's rows on the database, not just the currently visible history page.

Practice games are excluded even when a signed-in host invites a bot to a private room. Each completed human match queues all registered seats together and sends one [bulk insert](https://docs.postgrest.org/en/stable/references/api/tables_views.html#bulk-insert). The in-memory queue admits all seats or drops the batch and reports an error if the 1,000-row backlog would be exceeded. The match and player key makes retries idempotent. A server restart can lose pending writes.

History pages request ten items in the same order as the existing player/time index. The statistics aggregate already provides a total, so paging does not request a second exact count. The page and totals can differ briefly if another match completes during the two reads. Refresh reconciles them.

### Server configuration (local)

Keep `apps/web/.env.local` as described above. Fill `apps/server/.env` with
all three values from your own local Supabase stack:

```dotenv
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_PUBLISHABLE_KEY=YOUR_LOCAL_PUBLISHABLE_OR_ANON_KEY
SUPABASE_SERVICE_KEY=YOUR_LOCAL_SECRET_OR_LEGACY_SERVICE_ROLE_KEY
```

Never put the service key in the browser config, logs, or Git. If no variables
are set, the server supports guests only. A partial server configuration fails
at startup. Review the new migration and use `supabase migration up --local`
and `supabase test db --local`; do not apply migrations remotely until reviewed.
Run two independent browser profiles, sign in to one, finish a match, return
to the lobby and open Account to inspect the stored result. Refresh the history
if the asynchronous write is still pending. Sign out and verify guest play,
then try entering both seats with the same account and confirm rejection.

Persistence is intentionally off the gameplay hot path. An in-process bounded
queue retries transient network failures with the same unique match/player key,
and the database ignores duplicate inserts. A process crash or prolonged
database outage can still lose queued writes; error reporting and a durable
outbox/recovery mechanism should be part of a production deployment. Do not
interpret a completed game as a confirmed database write. No wagers or money
are recorded.

## Google sign-in

Use the [Supabase Google provider guide](https://supabase.com/docs/guides/auth/social-login/auth-google) to configure a Web application OAuth client in the Google Auth Platform. Register the app origins and copy the exact Supabase callback URL into Google's authorized redirect URIs. Enter the client ID and secret only in Supabase Auth under Providers, Google. Enable the provider. Keep the secret out of the game and browser environment.

In Auth URL Configuration, allow the exact app root URL for each environment, including `http://localhost:3000/` during development. The web client uses Supabase PKCE, returns to the same origin, and checks the project's public Auth settings when Account opens. It shows the original Google button only for an enabled provider. An unavailable provider leaves email and guest play available.

Test sign-in, cancellation, username setup and sign-out before release. Configure the separate game server credentials described above for signed-in matchmaking and history.
