# Architecture

```mermaid
flowchart LR
    B[Browser] -->|Pages and authenticated actions| N[Next.js on Vercel]
    N -->|Verified session| A[Supabase Auth]
    A <-->|Google OAuth| G[Google]
    N -->|Guarded RPC| P[(Supabase PostgreSQL)]
    P -->|Event name| R[Supabase Realtime]
    R -->|Private invalidation and Presence| B
    N --> E[Server game engine]
    E -->|Proposed state and projections| N
```

Pages use Server Components for data and authentication. Interactive forms and live rooms use Client Components. Route Handlers parse bounded request bodies and return a JSON envelope with a stable `code`. The service layer derives the actor from verified claims and is the only caller of write RPCs.

The catalogue in `src/games/catalogue.ts` supplies UI metadata. Seeded database rows supply foreign keys and enforce player limits and availability in transactions. Keep both definitions aligned when introducing a game.

## Authentication

```mermaid
sequenceDiagram
    actor Guest
    participant App as Next.js
    participant Auth as Supabase Auth
    participant Google
    Guest->>App: Open game shelf or invitation
    App-->>Guest: Show Google sign-in
    Guest->>App: Continue with Google
    App->>Auth: Start PKCE OAuth
    Auth->>Google: Authorize
    Google-->>Auth: Provider callback
    Auth-->>Guest: Redirect to app callback with code
    Guest->>App: Open callback
    App->>Auth: Exchange code and verifier
    App-->>Guest: Session cookies and validated destination
```

A database trigger provisions profiles when Auth creates a user. Next.js Proxy refreshes session cookies on protected routes. Room pages and APIs independently verify identity. [Supabase SSR guidance](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs)
