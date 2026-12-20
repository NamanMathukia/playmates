# Adding a game

1. Define its slug, description, artwork, categories, player range and availability in `src/games/catalogue.ts`. Add a matching row in `supabase/seed.sql` and a data migration for deployed databases.
2. Add a server game module under `src/games`. Describe configuration, state and actions with Zod schemas. Use a discriminated union for action types if needed.
3. Implement initial state, action application, public projection, per-user projection, and completion detection. The context supplies the actor and current player IDs. Validate turns, allowed cards and scoring inside the engine. Domain-invalid actions should produce an explicit rejection. Leave randomness in initialization or persist it as part of state so action retries are deterministic.
4. Register the definition with `defineGame` in `src/games/engine.ts`. `src/games/multiplayer-test.ts` is the reference. The wrapper takes care of parsing and constructing all projections.
5. Add a game-specific view and any setup fields. The room module passes the latest authorized public and private projections to the view and dispatches actions through the same session API. Add an original catalogue illustration and publish rules when they exist.
6. Test projections against accidental private data exposure. Add independent-browser tests for one complete turn, illegal moves, refresh and action replay. Enable the game only after the server engine, database catalogue row, and renderer are deployed together.

## First card game

Import `makeDeck`, `shuffle`, and `deal` from `src/engines/card-engine/cards.ts` in the server game module. Keep the shuffled stock, hands, discard pile, turn, and scores in authoritative state. Expose the stock count, visible discard and turn in the public projection. Project only the current player's hand for that player. Use opaque card IDs to reference a card in a request, and check that the actor owns that card and that the move is legal before applying it.

Reuse the current room admission, authentication, snapshot, and commit APIs. The card library supplies deck mechanics. Each game's rules and ranking belong in its own module.

## Highlight legal card moves

For card games, expose the current player's legal card IDs or positions in their private projection. Derive that list from the same rule function that validates submissions. Use the game engine's projection for offline practice as well.

Use the shared playable-card styling in `src/games/do-teen-panch/table.css` with `data-card-action="play"` on legal card buttons. Use `data-card-action="return"` for eligible exchange returns. Apply the indicator to every eligible card surface, including playable table positions. Clear it when the turn or phase changes, and keep the chosen-card indicator distinct where selection needs confirmation. Cover off-turn, forced moves, and any hidden-card positions in UI tests.
