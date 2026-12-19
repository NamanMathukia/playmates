# Security

- Use the Google provider in production. Disable email and other providers in the Supabase project. The app verifies claims server-side and obtains the actor ID from the session.
- Serve production over HTTPS. Auth uses the Supabase SSR cookie flow. The callback accepts a verified PKCE exchange and only known destinations. Room mutations accept the configured application origin.
- Keep `SUPABASE_SERVICE_ROLE_KEY` in the server environment. Database write RPCs are granted to the server role. Every browser room read is scoped to active membership. RLS protects own profile, member public state, and own private state.
- Room codes have 40 bits of randomness. Rate limiting persists across server invocations. Per-user limits are 8 room creates, 20 invite checks, 60 lobby mutations and 120 session mutations per minute. Heartbeats require membership and update at most every 10 seconds per player.
- The host cannot start until the database has checked the full roster. The same row lock serializes admission and removal. Game actions have unique IDs and version-checked commits.
- Private Realtime policies require active room membership. The browser can use Presence. Database-originated broadcasts carry only invalidation events. Realtime authorization can live for the duration of a subscribed connection, so the snapshot API rechecks authorization on every read.
- Public error codes omit database details. Configure Supabase and Vercel access so only operators can inspect database logs and submitted feedback.

Use a clean test project or a disposable local stack for verification. Link preview bots and unauthenticated users cannot resolve room information through page navigation.
