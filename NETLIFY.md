# Go-Stop on Netlify

The public game at [gostopwithfriends.netlify.app](https://gostopwithfriends.netlify.app/) is a manual CLI deploy on Heewon's Team. A Git push alone does not update this site. Keep the matching client and server in the same deploy.

## Deployment

Use Node 24 and Netlify CLI 27.33 or later. Confirm the CLI is linked to the existing project `gostopwithfriends` on team `heewon-seo` before deploying. Do not create a second project.

- Build with `GOSTOP_NETLIFY=1`, `NEXT_PUBLIC_GAME_SERVER_URL=https://gostopwithfriends.netlify.app` and the two public Supabase values from `apps/web/.env.local`. The static export in `apps/web/out` uses Netlify Image CDN. Publish only that output as static files.
- Deploy the Node entry at `netlify/server/index.ts` alongside the static site. Use `netlify deploy --prod --context production` with the runtime settings below. The server uses the same origin for `/ws` and `/health`. Use a build that bundles the game engine source and includes the `ws` package. Netlify's Node file tracing can miss linked TypeScript source in workspace packages.
- Supply `WS_ALLOWED_ORIGINS` as the exact HTTPS game origin without a trailing slash, plus `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, as deploy-only variables. Use the CLI's masked `--secret-env` option for `SUPABASE_SERVICE_KEY`. Pass sensitive data from protected storage and avoid exposing it in shell history, process listings, web variables, deploy output or Git. The initial deployment used the private file `apps/server/.env` on the local Mac and passed the flags in memory.
- These runtime variables are specific to each deploy. Supply them again on **every** redeploy, including a rollback built from source. Check the production URL, `/health`, a full guest match and an account login after shipping. The Google client secret stays in Supabase.

## Account redirects

Supabase Auth must allow `https://gostopwithfriends.netlify.app/` as a return URL. Keep the localhost entry if using local development. Google Auth Platform uses the site origin without the trailing slash. The Google redirect URI stays on the Supabase project at `/auth/v1/callback`.

## Operating limits

Active matches, room codes and reconnection tokens are in memory. The server is capped at one instance to keep everyone in the same room. A restart or redeploy can interrupt an active match. A disconnected browser automatically tries to rejoin. Use quiet periods for deployments. Signed-in human match history is saved in Supabase. Bot practice is excluded.

See [Netlify Server limits](https://docs.netlify.com/build/server/limits/), [real-time connections](https://docs.netlify.com/build/server/real-time/), and [Google OAuth setup](https://supabase.com/docs/guides/auth/social-login/auth-google).
