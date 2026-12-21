# 13-card Indian Points Rummy

Host Rummy from the game shelf with 2–6 seats. Choose one, three, five, ten or unlimited rounds, and a 30- or 60-second clock per draw or discard step. Fill seats with friends or bots. The game uses two standard decks and two printed jokers. Scores are recreational penalty points.

Draw once, then discard or declare. A player who draws from the open pile must discard a different card. Only the original open discard can be picked up if it is a joker. Group the remaining 13 cards into melds, with at least two sequences and one pure sequence. The tutorial and in-game rules show examples. The hand editor supports drag-and-drop, tap grouping, sorting, undo and Auto Arrange.

Declarations validate the submitted groups. An invalid declaration costs 80 points and removes the player from the current round. First and middle drops cost 20 and 40. The last active player wins automatically. When recycling cannot provide a closed draw, the round is a stalemate. Fixed matches run to the chosen round count after the table votes between rounds. An unlimited match can end at a round boundary. Lowest cumulative penalty wins, with ties allowed.

## Implementation

The rules module validates melds and uses bitmask search to optimize disjoint groups and penalty exemptions. The server engine owns card locations, deadlines, rounds, scores and actions. The UI stores only local arrangement preferences. Only the acting seat’s hand and publicly drawn or discarded cards are visible during a round. The same solver evaluates bot draws, discards and declarations using the bot’s own hand and public cards.

The shared room scheduler services deadlines. If everyone closes the room, the next connected client triggers the overdue action. The timeout draws closed or discards a legal card. Username-bound seat replacement preserves the seat, current hand, protected open draw and scores. Personal statistics credit completed matches only to players who held the same seat throughout.

## Local verification

Apply the migrations through `20261219001300_rummy.sql` to your local Supabase database. Run `npm run dev` and open Rummy from the game shelf. Use **Learn to play Rummy** for the local tutorial, or create a private room and fill the seats.

Run `npm test` for simulations, scoring and engine coverage. See [Testing](../TESTING.md) for the isolated browser and PostgreSQL setup.
