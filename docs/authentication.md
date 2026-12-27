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

Authentication of the game socket is a separate milestone: the server must
verify an access token, never trust a client-supplied UUID or username, and
bind a session to the verified identity. Existing guest flows remain unchanged
until that work is complete. Do not store access tokens, secrets or passwords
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

The account UI is visible in the lobby. Signing in does **not** yet attach
the account to a game-server seat, award match history, or change guest
room behavior. Do not use this transitional state as a production identity
system. Next: authenticated WebSocket connections and server-side verification.
