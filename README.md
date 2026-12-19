# PlayMates

**Better Together.** PlayMates is a social multiplayer gaming platform. Friends can discover games, create a private table, and join from different devices with a single link.

Phase 1 includes Google sign-in, a responsive game shelf, private lobbies, and an optional development room with an authoritative synchronized counter. Bluff, Mendikot, Rummy, and Judgement are marked coming soon.

## Start locally

Use Node.js 22 or newer and npm. For real sign-in and multiplayer, use a Supabase project configured for Google OAuth. For isolated automated multiplayer tests, use the Supabase CLI with Docker.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

On Windows PowerShell, replace the copy command with `Copy-Item .env.example .env.local`. Open [PlayMates on localhost](http://localhost:3000). The public landing page works before you configure Supabase.

| Variable                               | Purpose                                                                    |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Project API origin                                                         |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser Auth and Realtime key                                              |
| `NEXT_PUBLIC_APP_URL`                  | Canonical origin used for invite URLs, OAuth, and mutation origin checks   |
| `SUPABASE_SERVICE_ROLE_KEY`            | Server-only database credential for guarded room operations and game state |
| `ENABLE_MULTIPLAYER_TEST_GAME`         | Set to `true` on a development deployment to enable the counter room       |

Apply the migrations and seed, configure Google OAuth, and register the production callback by following [Deployment](docs/DEPLOYMENT.md). This guide also covers GitHub import and Vercel.

## Stack and structure

Next.js App Router, strict TypeScript, Tailwind CSS, Radix dropdown primitives, Motion, Lucide, Supabase Auth/PostgreSQL/Realtime, and Zod. The brand uses a lavender controller mark, local variable fonts, and original illustrations. Vitest covers domain logic and Playwright covers browser workflows.

```text
src/app/                         Marketing, authentication, platform routes, and API
src/components/                  Brand, layout, catalogue, room, and feedback UI
src/core/multiplayer/            Contracts, client requests, and live reconciliation
src/engines/card-engine/         Server-side deck and hand utilities
src/games/                       Catalogue, engine contract, and test game
src/lib/supabase/                SSR sessions and server database access
src/server/                      Room workflows, validation, and HTTP responses
public/branding/                 Brand mark and sharing artwork
supabase/                        Migrations, local configuration, and seed
tests/                           Unit, integration, and browser tests
docs/                            Architecture and deployment guides
.github/workflows/               Continuous integration
```

Room membership and lifecycle mutations serialize on a PostgreSQL room lock. The game engine calculates transitions on the server, and PostgreSQL atomically commits a versioned state and its public and private projections. Realtime carries invalidations. Browsers reconcile through authorized snapshots. See [Architecture](docs/ARCHITECTURE.md), [Multiplayer](docs/MULTIPLAYER.md), and [Security](docs/SECURITY.md).

## Development commands

| Command             | Action                                          |
| ------------------- | ----------------------------------------------- |
| `npm run dev`       | Start the Next.js development server            |
| `npm run lint`      | Run ESLint                                      |
| `npm run typecheck` | Run strict TypeScript checking                  |
| `npm test`          | Run unit tests and configured integration tests |
| `npm run test:e2e`  | Run Playwright                                  |
| `npm run build`     | Build the production application                |
| `npm run format`    | Apply Prettier                                  |

## Troubleshooting

- **Google returns to the wrong URL.** Match `NEXT_PUBLIC_APP_URL` to the URL you opened, and check both redirect allowlists in [Deployment](docs/DEPLOYMENT.md).
- **Test room is missing.** Set `ENABLE_MULTIPLAYER_TEST_GAME=true`, apply `supabase/seed.sql`, and restart or redeploy.
- **Lobby shows Reconnecting.** Check that Realtime is available for the project, the migration policies exist, and your network allows WebSocket connections to Supabase.
- **An invitation no longer joins.** The room may have expired, closed, or started. Create or request a fresh invite.
- **Integration tests are skipped.** Set the local test variables in [Testing](docs/TESTING.md). The suite refuses to create users on a remote project.

## Scope and roadmap

Phase 1 focuses on the platform and a development counter. Adding playable card games starts with a server engine and a public/private projection contract. See [Adding a Game](docs/ADDING_A_GAME.md).

Rooms expire after 12 hours. Cleanup is operator-managed. Presence and host reconciliation depend on a connected client or a later visit, and backgrounded mobile browsers can delay heartbeats. Free-tier quotas apply to deployments. There is no scheduled cleanup, public matchmaking, or game-specific scoring in this phase.

[Database](docs/DATABASE.md) · [Testing](docs/TESTING.md) · [Deployment](docs/DEPLOYMENT.md)

## Do Teen Panch

Play the three-seat 2–3–5 card game after applying the Phase 2 migration. See the [rules](docs/games/DO_TEEN_PANCH.md), [architecture](docs/games/DO_TEEN_PANCH_ARCHITECTURE.md), and [testing instructions](docs/games/DO_TEEN_PANCH_TESTING.md).

### Practice and room bots

Open [Do Teen Panch practice](http://localhost:3000/practice/do-teen-panch) for one player versus two configurable bots. In a private room, use **Add Bot** to fill either empty seat. See the [bot guide](docs/games/DO_TEEN_PANCH_BOTS.md) for setup, takeover behavior, and the local benchmark.
