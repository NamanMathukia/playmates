# Testing

```sh
npm run lint -- --max-warnings=0
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Vitest runs the card and multiplayer contract tests. Playwright runs public routes on desktop and mobile Chromium. Credentialed integration and browser tests skip unless all three test variables below are present.

## Isolated Supabase tests

Start the local stack with Docker running, then recreate its schema and seed:

```sh
supabase start
supabase db reset
supabase status
```

Set these shell environment variables using the **local** values from `supabase status`:

| Test variable                     | Local value                                        |
| --------------------------------- | -------------------------------------------------- |
| `PLAYMATES_TEST_SUPABASE_URL`     | Local API origin, usually `http://127.0.0.1:54321` |
| `PLAYMATES_TEST_PUBLISHABLE_KEY`  | Local publishable or anonymous key                 |
| `PLAYMATES_TEST_SERVICE_ROLE_KEY` | Local service role key                             |

Playwright starts a separate app server on port 3100 with the local credentials and enables the test game. For public tests against an existing production build, set `PLAYMATES_E2E_BUILT=true` before running Playwright. The test helpers provision confirmed local accounts through the admin API and use normal Supabase sessions in independent contexts. The production app has no password sign-in screen or test-auth route. Keep the test stack isolated and allow the local Auth email provider to verify pre-provisioned test accounts.

## PostgreSQL smoke test

A disposable plain PostgreSQL cluster can run `node tests/integration/postgres-smoke.mjs`. Set `PGPLAYMATES_SMOKE=disposable` and the appropriate `PGHOST`, `PGPORT`, `PGUSER` and `PGDATABASE`. The script creates minimal Auth and Realtime SQL fixtures and applies every migration. It checks concurrent final-seat admission, existing membership, unauthorized access, RLS and private projection isolation, host permissions and migration, readiness, expiry, and action idempotency. It requires a fresh database and covers player migration, concurrent registrations, renewal, recovery and revocation.

## Manual device and identity checks

1. Enable the test game in your staging environment. Create a username on a laptop and create a two-seat room.
2. Open the invite on a separate mobile connection while signed out. Confirm choosing or recovering a username resumes the invitation.
3. Open the same invite in a third account and verify the room-full page. Reopen the link in the existing second account and confirm it can enter.
4. Ready up on the phone. Start from the laptop. Increment from each device and confirm both counts match.
5. Refresh the phone and verify its seat, public count, and own contribution. Disable its network briefly, increment from the laptop, and reconnect the phone.
6. Verify mobile Safari and Android Chrome at narrow widths. Test Share and Copy Link, keyboard focus, reduced motion, and readable room status.
7. Leave from the host account. Verify the longest-standing member can end the session. Repeat on a fresh table by disconnecting the host for longer than the grace period.
