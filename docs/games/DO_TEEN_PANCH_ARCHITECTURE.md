# Do Teen Panch architecture

The server engine reuses PlayMates' game-definition contract and the card engine's secure shuffle and round-robin deal. Rules and projections are game-specific. The client renderer receives only the current room roster, public game state, and the signed-in player's private state.

```mermaid
flowchart LR
  Deal --> ChooseTrump
  ChooseTrump --> Fetch
  ChooseTrump --> Play
  Fetch --> Return
  Return --> Fetch
  Return --> Play
  Play --> Resolve
  Resolve --> Play
  Resolve --> Summary
  Summary --> Vote
  Vote -->|Three continue| Deal
  Vote -->|One ends| Results
```

A trick collects one legal card per player. The third accepted card resolves the trick and awards it. The server commits the winner and presentation timestamp. Clients can animate the resolved trick briefly while the game already has its next authoritative leader.

The exchange queue and token-to-card mapping live only in the server state. The fetcher receives the opaque tokens and sees the reserved card only after a successful fetch. No other projection receives that mapping or the reserved card. A swap returns the three hands to ten cards and consumes the queue head in a single commit.

```mermaid
sequenceDiagram
  participant Client
  participant Server
  participant Database
  Client->>Server: Session, action UUID, expected version
  Server->>Database: Read authorized snapshot and server state
  Server->>Server: Validate action and project state
  Server->>Database: Commit under room lock and version checks
  Database-->>Client: Private Realtime invalidation
  Client->>Server: Fetch authorized snapshot
```

Only the service role can commit state or send reactions. Reactions identify the actor from the verified session and are rate-limited per account. They broadcast a whitelisted emoji on the existing private room channel without mutating game state. The fifth migration registers the game, adds the reaction RPC, and finalizes abandonment in the same transaction as an explicit membership departure. No game-specific tables are required.
