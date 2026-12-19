# Multiplayer

## Create a room

```mermaid
flowchart TD
    A[Verified account submits configuration and request UUID] --> B[Validate game and configuration]
    B --> C[Rate limit and reserve room code]
    C --> D[Insert room and host seat in one transaction]
    D --> E[Open waiting lobby]
```

A retry with the same request UUID resolves to the existing room. Invitation codes are generated using the Node.js CSPRNG. Code collisions trigger another generation attempt.

## Join by invitation

```mermaid
flowchart TD
    A[Open invite or enter room code] --> B{Signed in?}
    B -->|No| C[Google sign-in]
    C --> B
    B -->|Yes| D[Submit admission POST]
    D --> E[PostgreSQL locks room row]
    E --> F{Valid active membership?}
    F -->|Yes| G[Lobby or session]
    F -->|No| H{Room admits another player?}
    H -->|Yes| I[Allocate seat and commit membership]
    I --> G
    H -->|Full| J[Room full and retry options]
    H -->|Other| K[Recovery page]
```

The invitation page initiates admission after mounting. This prevents link previews and server prefetches from taking seats. Clicking Try Again is an explicit new attempt. A shared code is the invitation credential.

## Synchronization

```mermaid
sequenceDiagram
    participant A as Browser A
    participant API as Next.js
    participant DB as PostgreSQL
    participant R as Private Realtime
    participant B as Browser B
    A->>API: Submit action and action UUID
    API->>DB: Commit with expected version
    DB-->>R: Broadcast invalidation
    R-->>B: Event name
    B->>API: Request snapshot
    API->>DB: Read authorized projections
    API-->>B: Return latest revision
```

Realtime Broadcast sends event names and empty payloads. The room hook coalesces overlapping refreshes and ignores older revisions. Presence changes prompt a refresh. Authenticated heartbeats update persisted last-seen timestamps. The lobby derives offline indicators after 70 seconds and reconciles every 25 seconds while visible. Reconnect and tab visibility refresh immediately.

The event vocabulary covers joins, leaves, readiness, removal, host changes, room updates, and session events. The UI derives disconnection from timestamps and receives a reconnect signal when a heartbeat resumes after the offline window.

## Lifecycles

```mermaid
stateDiagram-v2
    [*] --> Lobby
    Lobby --> Playing: Host starts and roster is ready
    Playing --> Lobby: Host ends session
    Lobby --> Closed: Last player leaves
    Playing --> Closed: Last player leaves
    Playing --> Expired: Room TTL
    Lobby --> Expired: Room TTL
```

```mermaid
stateDiagram-v2
    [*] --> Active: Initialize version zero
    Active --> Active: Validate and commit action
    Active --> Completed: Engine returns a result
    Active --> Ended: End or last player leaves
    Completed --> Ended: End or last player leaves
    Ended --> [*]
```

An explicit host exit promotes the longest-standing active member. A new heartbeat can promote the longest-standing online member after the host has missed the grace period. The default is 120 seconds. Set the PostgreSQL session setting `playmates.host_grace_seconds` for new API connections to configure it. Reconnecting before that deadline retains the original role. Closing the browser keeps the seat until the player returns, the host removes them from the lobby, or the room expires.
