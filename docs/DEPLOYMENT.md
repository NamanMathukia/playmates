# Deployment

Apply all database migrations in filename order and seed a fresh installation. For an existing installation, back up and rehearse the cutover with a copy of the database. Apply `supabase/migrations/20261219000700_player_identity.sql` after all earlier migrations and coordinate the app rollout with the migration because it removes access used by the previous app. Keep the original profile rows and review the legacy access limitation in [Player identity](PLAYER_IDENTITY.md).

Use the Next.js preset in Vercel and supply the values in `.env.example`. Set `NEXT_PUBLIC_APP_URL` to the deployment's canonical HTTPS origin. Keep `SUPABASE_SERVICE_ROLE_KEY` server-side. No OAuth credentials, redirect allowlist, or Realtime setup is needed. Preview environments should use an explicit origin and separate database.

After rollout, verify onboarding, recovery, invite return, and multi-device play as described in [Testing](TESTING.md).
