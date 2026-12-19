# Player identity

PlayMates manages identities through Next.js and PostgreSQL. Players choose a username and a local avatar color. Usernames are 3–20 ASCII letters, digits or underscores, with surrounding whitespace trimmed and staff/system names and bot and legacy prefixes reserved. A unique index on `lower(username)` and an atomic insert enforce case-insensitive uniqueness even under concurrent registration. Availability suggestions are advisory.

## Sessions and recovery

The app stores a random 256-bit token in an HttpOnly, SameSite=Lax cookie scoped to the app. HTTPS uses Secure. PostgreSQL stores its SHA-256 digest, the associated player UUID, and activity, expiry and revocation timestamps. An active session can renew once per day and expires after 365 days of inactivity. Logout revokes the current session and clears its cookie. Profile settings can revoke other sessions.

The app shows a random 192-bit recovery key once at registration or rotation. Save it before leaving the screen. Enter the username and key on another browser to open a new session for the same profile. The database stores only the digest, and rotation invalidates the previous key. Recovery can also revoke existing sessions. Username availability, registration, and recovery are rate-limited using persistent database buckets.

## Data and migration

The player identity migration extends `profiles` with username, avatar style, last-active time and recovery digest, and adds `player_sessions` and `player_identity_limits`. It removes the dependency on the previous provider's user table and preserves profile UUIDs, room membership, results and feedback. Existing display names are backfilled where possible. Duplicate, invalid and reserved names receive deterministic legacy handles. Existing provider accounts have no new recovery keys and cannot be reclaimed by username. Returning legacy players need a new username unless a separately authenticated legacy transfer is implemented.

Apply all migrations in order on a fresh local Supabase stack and run the seed. For an existing database, review the backup and coordinated rollout steps in [Deployment](DEPLOYMENT.md). Copy `.env.example` to `.env.local` and supply the local Supabase URL, server role key and matching app origin. See [Testing](TESTING.md) for local verification.

## API and room access

- `GET /api/players?username=...` returns availability. `POST /api/players` creates or recovers a player.
- `GET /api/players/me` reads the current profile. `POST /api/players/me` renews the session, updates the avatar, rotates the recovery key or revokes other sessions.
- Existing room endpoints resolve the acting profile through the session cookie. Protected mutations validate the request origin. Snapshot requests recheck room membership and return only that player's private data.
- The app uses same-origin HTTP snapshots rather than WebSocket authorization or browser Supabase credentials. Visible tabs refresh every 1.5 seconds. Heartbeats track connectivity, and the same player UUID keeps the same seat across devices or tabs. Bot turns continue through the existing server-controlled scheduler.
