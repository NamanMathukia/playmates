# Satti Atthi (7–8)

Open the Satti Atthi game page and create a private room. Share the invitation with a second player, or choose a difficulty and click **Add Bot** in the lobby. Ready up and start the game. Satti Atthi rooms have two seats.

The higher target chooses trump from five private cards. Each player then gets five stacks with a visible card over a hidden card. Follow the effective lead suit using your entire playable pool. If you cannot follow suit, play trump when available. The two special sevens share Do Teen Panch's ranking. Covered cards only turn over after the trick that uncovered them ends.

After 15 tricks, both players can opt into another round. Targets switch. Any surplus from the previous round earns blind exchanges after the next trump selection. Fetch from an opponent's private or covered position, inspect the card, then make a legal return from your private hand or visible table. The cards swap positions and take their new visibility from the destination. When no other eligible card can be returned, return the fetched card in place. Either player can finish the match at a round boundary. The highest cumulative surplus wins, with ties possible.

## Local setup and checks

Apply the repo migrations, including `20261219000800_satti_atthi.sql`, to an isolated local Supabase stack and use the application's existing local environment variables. Start PlayMates using `npm run dev`. Use separate browser profiles for two human seats. A persistent username session keeps its seat after reloading. Try reloading after fetching a card or playing an exposed top card before the other seat responds.

Run `npm test` for rule and simulation tests. With isolated test credentials configured as described in [Testing](../TESTING.md), run `npm run test:e2e -- tests/e2e/satti-atthi.spec.ts` for the browser flows. The database smoke test also exercises Satti Atthi room admission, bot commits and access controls.

## State and rules reuse

The server uses the existing session version, action idempotency, PostgreSQL room locks, snapshot polling and bot leases. Its position identifiers are numbers scoped to a seat and round. They carry no suit or rank. The database stores full state server-side, a public projection with card values for visible positions only, and scoped human projections. Bots use the same projections for decisions. Refresh retrieves committed projections, including pending inspection and pending revelation.

Satti Atthi adds two rule choices specified for this game. When a player cannot follow suit, it requires a playable trump if available. Returning the fetched card itself is the fallback when no other card is eligible. Do Teen Panch retains its existing behavior in both cases.
