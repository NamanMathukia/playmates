# Mendikot

Host Mendikot from the game shelf, then select **Open Trump** or **Cut Trump**. Invite players or add bots until all four seats are occupied. Choose an unoccupied seat in the lobby. Seats 1 and 3 form Team A, and seats 2 and 4 form Team B.

Open Trump deals all 13 cards before the chosen player selects a suit. In Cut Trump, the first off-suit play establishes trump immediately. Players must follow suit when possible and may play any card otherwise. Green outlines mark legal cards.

Capture all four tens to end the round immediately with Mendikot. Otherwise, finish all 13 tricks and compare captured tens. If each team takes two tens, the team with more tricks wins. A team that achieves Mendikot clears one of its own outstanding Kot penalties when it has one. Otherwise, the opposing team receives one Kot. Normal wins leave Kot unchanged.

After a round, each current player must approve **Play Again**. Bots vote automatically. If someone leaves during this phase, the host can fill the vacancy with a bot or send the existing invite to a replacement human. The next occupant inherits the seat's team. Team statistics and Kot remain attached to the session. A disconnect keeps the original seat available to the same identity and uses the existing temporary bot coverage during play. Explicit mid-round departure follows the existing abandonment policy.

## Local verification

1. Apply the migrations through `20261219000900_mendikot.sql` to your local Supabase database and use the existing PlayMates environment variables.
2. Run `npm run dev`, open Mendikot from the game shelf, and host a room in either mode.
3. Use independent browser profiles for human seats or add bots from the lobby. Try reloading during a turn and using an invite to fill a vacancy after a round.

Run `npm test` for engine and simulation tests. See [Testing](../TESTING.md) for the disposable PostgreSQL smoke test and isolated Supabase credentials for `npm run test:e2e -- tests/e2e/mendikot.spec.ts`.

## Implementation

The engine deals a standard deck with opaque IDs and separates dealer and trump selector. The server persists hands, completed tricks, round results, and team statistics. Private projections contain the viewer's hand and legal card IDs. Bots receive those same projections and public information. Room admission, seat changes, and versioned actions use the existing locks and unique active-seat constraint. Votes are scoped to the current identities, and the departure transaction removes the outgoing vote.
