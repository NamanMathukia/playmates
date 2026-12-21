# Bluff

Host Bluff from the game shelf. Choose 2–12 seats and 1–4 standard decks, then invite players or add bots until the table is full. Each seat gets the same number of cards. Extra cards stay hidden and out of play.

## Rules

The starting player declares a rank and plays any number of cards face down. Any physical cards in the hand are legal. While the pile is active, the next player can play cards declaring the same rank, pass, or call Bluff on the latest declaration. A pass does not end the right to challenge. After two consecutive rounds of passes from all eligible players, including the latest declarer if they still have cards, the pile is discarded and the latest player leads again, or the next unranked player leads if the latest player just placed. Playing a new declaration resets the pass count. Players can challenge another player’s declaration.

A challenge pauses play while the challenger chooses one face-down card from the latest declaration. A matching rank makes the challenger collect the entire pile. Otherwise, the declarer collects it and the challenger leads. If a matching card confirms the declarer's pending finish, the challenger leads instead. The selection order is shuffled once and restored on reconnect. After the selected card decides the outcome, everyone sees all cards in that declaration. Earlier declarations stay face down.

An empty hand is pending until a later play supersedes it, two full rounds of passes clear the pile, or a challenge verifies it. A caught bluff returns the pile and cancels the pending finish. The last unranked seat receives the final place. After results, every current controller must approve replay. Bots vote automatically. Replay reshuffles with the same configuration and preserves cumulative seat totals.

## Seats and statistics

Temporary disconnects use the existing bot coverage delay and allow the original player to reconnect. An explicit departure creates a bot for that seat while another human remains. The host can authorize a specific username to take an inactive or bot seat. That player uses the normal room invite. Admission consumes the authorization and transfers the seat, including the hand, pending status, and existing place. An ordinary invitation alone cannot claim an occupied seat.

Current declarations and challenges update seat statistics. A bluff succeeds when it is superseded, the pile is discarded, or a challenger selects a matching card. A challenge only catches a bluff if the chosen card differs from the declaration. Win rate uses completed games. Challenge accuracy uses all challenges. Bluff success rate uses resolved bluff declarations. Truth-dependent totals for the current game stay server-side until results. Fully completed games persist separately from replay votes. Profile wins credit only a player who controlled the same seat throughout that game, while seat statistics remain attached to the table.

## Implementation and tests

The engine keeps hands, the pile, and discarded cards server-side. Public snapshots contain counts, rankings, sanitized action history, and legitimate challenge reveals. Seat projections contain that seat’s own hand. Only the challenger gets opaque selection tokens, which are independent of physical card IDs. The browser shows the latest 100 public events. Completed games archive their full event history. Bots reason from public declarations and their own cards, with a hard upper bound on possible copies of each rank and randomized decisions when claims are plausible.

Apply the migrations through `20261219001000_bluff.sql` to an isolated local Supabase stack and use the existing PlayMates environment. Run `npm run dev` and host a room from the game shelf. The Vitest suite exercises each supported seat and deck combination, and the disposable PostgreSQL test covers admission, private state transfer, stale bot actions, and result persistence. Use the isolated setup in [Testing](../TESTING.md) to run `npm run test:e2e -- tests/e2e/bluff.spec.ts`.
