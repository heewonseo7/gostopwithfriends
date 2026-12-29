# Go-Stop on Netlify

[Play Go-Stop with Friends](https://gostopwithfriends.netlify.app/) · [Production deploys](https://app.netlify.com/projects/gostopwithfriends/deploys) · [Server health](https://gostopwithfriends.netlify.app/health)

## Release a change

Push to `main` in `heewonseo7/gostopwithfriends` or merge a pull request into it. GitHub sends a push notification to the existing Netlify project. Netlify checks out the code with a read-only deploy key. Only `main` publishes to the live URL.

The build runs `pnpm check` and `pnpm build` from the repository root with Node 24 and the pinned pnpm version. A failed build leaves the previous release live. GitHub Actions runs its own checks separately, including database tests.

Keep the Netlify base and package directories at the repository root. The same deployment publishes the static Next.js export from `apps/web/out` and packages `netlify/server/index.ts` for `/ws` and `/health`. The root `ws` dependency lets Netlify find the WebSocket library when tracing the server bundle. Keep its version aligned with `apps/server`.

## Production configuration

Keep these variables in the Netlify project’s **Production** context. Netlify supplies them again on each Git build.

| Variable                                                           | Value                                                       |
| ------------------------------------------------------------------ | ----------------------------------------------------------- |
| `NEXT_PUBLIC_GAME_SERVER_URL`, `WS_ALLOWED_ORIGINS`                | `https://gostopwithfriends.netlify.app`                     |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL`                         | Supabase project URL                                        |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key                                    |
| `SUPABASE_SERVICE_KEY`                                             | Masked Netlify secret for recording signed-in match results |

The build command unsets the service key before launching the checks and frontend compiler. Keep it out of Git, browser variables and logs. The Google client secret stays in Supabase. If you rotate a server key, update Netlify and deploy again.

Supabase Auth permits `https://gostopwithfriends.netlify.app/` as a return URL. Google Auth Platform uses the site origin without the trailing slash. The OAuth callback is the Supabase project’s `/auth/v1/callback`.

## Verify or recover a release

Compare the published commit in Netlify with the latest `main` commit. Check that `/health` returns `{"status":"ok"}` and test the public server with a private guest match.

```sh
pnpm multiplayer:smoke --url wss://gostopwithfriends.netlify.app/ws --mode matgo --rounds 1 --reconnect
pnpm multiplayer:smoke --url wss://gostopwithfriends.netlify.app/ws --mode gostop --rounds 1 --reconnect
```

For a faulty release, republish a known good deploy in Netlify and revert or fix the change on `main`. The next successful push publishes automatically.

Active rooms and reconnection tokens live in one server process. A restart or release can interrupt a game, so merge changes between matches when possible. Signed-in human match history is stored in Supabase. Bot practice is excluded.

See [Netlify Server limits](https://docs.netlify.com/build/server/limits/), [Git workflows](https://docs.netlify.com/build/git-workflows/overview/), and [Google OAuth setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
