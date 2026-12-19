# Do Teen Panch testing

Run `npm test` for unit tests and the deterministic 240-round simulation. The simulation covers all four trump suits, initial target permutations, multiple deals, exchanges, and card conservation. Run `npm run test:e2e` with the isolated local credentials described in [Testing](../TESTING.md) to exercise the browser flow with independent contexts.

## Hosted setup and device verification

Apply `supabase/migrations/20261219000500_do_teen_panch.sql` once after the Phase 1 migrations. The migration inserts the catalogue entry, so there is no separate seed step for this game.

Sign in with three accounts on separate browsers or devices. Host a private table, join two players, and try joining from a fourth account to verify the full-room page. Ready all three seats and start. Check that each browser shows its own ten cards and that only target 5 can choose trump. Play ten tricks and agree to continue. Check rotation, then refresh during a pending exchange and confirm the selected card is preserved. Complete the round and choose End Game. Compare final totals and winners on all three devices. Try a temporary offline interval and verify reconnect restores the same hand and turn. Repeat at a narrow mobile width with reduced motion enabled.

The browser tests use test sessions from an isolated local Supabase stack. They do not exercise the external Google consent screen. For an actual Google test, use independent logged-in profiles on the deployed app or on the same local machine.
