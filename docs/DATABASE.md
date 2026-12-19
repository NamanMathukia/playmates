# Database

Apply the files in `supabase/migrations` in filename order, then apply `supabase/seed.sql`. Every application table enables row-level security.

| Tables                                      | Purpose                                                                |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| `profiles`, `games`                         | Minimal Auth-linked identity and canonical transactional game metadata |
| `rooms`, `room_players`                     | Private room lifecycle, host, capacity, membership and seats           |
| `game_sessions`, `game_results`             | Per-room sessions, state version and completion result                 |
| `game_server_states`                        | Authoritative game engine state held server-side                       |
| `game_public_states`, `game_private_states` | Shared and per-player projections                                      |
| `game_actions`                              | Private action ledger with a unique action ID per actor and session    |
| `room_rate_limits`                          | Persistent per-account operation windows                               |
| `feedback`                                  | Submitted messages, visible to the site operator                       |

A room code is unique. A composite constraint deduplicates host creation requests. Partial indexes enforce one live player in each seat and one active host. One membership row per user and room supports safe re-entry and preserves removal status. One active session is permitted per room.

The room row locks serialize capacity and membership decisions. State commits recheck room revision and session state version after taking the same lock. Full server state and action payloads are accessible only to the backend role. Member public projection and own private projection policies recheck active membership and expiry.

Room expiration is checked at read and write time. For operator-managed retention, deleting expired rows cascades to memberships, sessions, states, and actions. Export any records you intend to retain first. For example, inspect candidates older than a week with:

```sql
select id, expires_at from public.rooms
where expires_at < now() - interval '7 days';
```

Review feedback in the Supabase table editor. Establish a retention interval for messages, expired rooms and profiles before opening the site to a larger audience.

## Player identity

The identity migration preserves profile UUIDs and adds normalized username uniqueness, recovery hashes, session expiry and persistent throttling. See [Player identity](PLAYER_IDENTITY.md) for schema and migration notes.
