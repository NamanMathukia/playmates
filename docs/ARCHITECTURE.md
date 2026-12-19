# Architecture

```mermaid
flowchart LR
    B[Browser] -->|Pages and authenticated actions| N[Next.js on Vercel]
    N -->|Session lookup and guarded RPC| P[(Supabase PostgreSQL)]
    N --> E[Server game engine]
    E -->|Proposed state and projections| N
```

Pages use Server Components for data and authentication. Interactive forms and live rooms use Client Components. Route Handlers parse bounded request bodies and return a JSON envelope with a stable `code`. The service layer derives the actor from the verified PlayMates session and is the only caller of write RPCs.

The catalogue in `src/games/catalogue.ts` supplies UI metadata. Seeded database rows supply foreign keys and enforce player limits and availability in transactions. Keep both definitions aligned when introducing a game.

## Player identity

Next.js issues an opaque browser session on username registration or recovery. Every protected page and room API resolves the session to its profile UUID. See [Player identity](PLAYER_IDENTITY.md).
