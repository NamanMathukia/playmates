# Teen Patti

PlayMates hosts private three- to ten-seat tables for humans and bots. A room runs five to twenty rounds, with 5,000–20,000 equal starting playpoints per seat every round. Playpoints are free, match-only, and have no monetary value. Hosts can fix one variation, choose a random pool, or pick each subsequent round after the result screen. The host-selection window lasts 15 seconds and repeats the previous variation on expiry.

## Rules and implementation

The shared variation registry supplies the room picker, mode announcement and in-game rules. The twelve modes are Classic, Joker, AK47, Lowest Joker, Highest Joker, Revolving Joker, Zandu, Pack Jack, Muflis, Best of Four, Cobra and Bust Card. See the rules panel for mode-specific actions and examples.

A round starts with an announcement, shuffled deal and ceiling-rounded 1% boot. The round pot cap is half the round’s starting points across all its seats, rounded down. Blind and Seen use the same contribution range. A full Play sets the minimum for the next turn. Short all-ins and pot-cap truncation preserve the minimum. A timed, accepted sideshow compares two Seen players privately and charges the requester. A declined or expired sideshow resumes the remaining turn time. A Show compares eligible hands, either by request after everyone acts or automatically when the cap or all-in conditions apply.

The evaluator checks all legal three-card joker assignments and every three-card subset of a four-card hand. Its stable ranking uses category, rank, fewer designated jokers, then original card suits. Muflis reverses category and rank while preserving suit order. A bounded cache keys results by variation, original faces and indicator ranks. Cards never change identity when assigned a virtual face. Cobra uses the single-card rank and suit instead.

Settlement sorts contribution levels and constructs a pot for each contested layer. Any single-funder excess is refunded. Dead layers go to the nearest lower contested layer. The main pot drives round-win counts. Tied winners split points with any integer remainder awarded clockwise from the dealer’s left. Match scores accumulate round net changes. The final ranking uses score, then round wins, and keeps exact leaderboard ties.

## Rooms, timers and privacy

Teen Patti uses the existing room identity, realtime invalidation, per-viewer snapshots, atomic versioned commits and bot leases. Hidden cards, undealt cards and the unrevealed Zandu indicator stay in server state. Cobra projects other participants’ cards only to that viewer. Private sideshow reveals go only to those two viewers unless Pack Jack makes a packed hand a public indicator. Bots receive the same projected views as humans.

The existing room client wakes the server for elapsed deadlines. Deadlines are checked against server time and survive reconnection. A temporary disconnect keeps the seat’s state, and an elapsed turn packs it. With every browser away, progression resumes when a participant returns and the existing timer wakes the server. A host can authorize a username for a bot seat. The invite page queues that user without admitting them to the active round. The next round boundary consumes queued invitations transactionally, retains the seat’s match statistics and records ownership changes. Host selection honors the room’s current host, including host migration.

## Local testing and deployment

Apply the existing Supabase migrations through `20261219001400_teen_patti.sql` to the PlayMates database before deploying the application. No additional credentials, services or external connections are required. Run `npm run dev`, open the game shelf, choose Teen Patti and host a private room. Fill the remaining seats using invites or lobby bots.

Run `npm test` for hand evaluation, simulations of each mode, visibility, accounting, deadlines and match progression. The disposable PostgreSQL smoke suite exercises the shared transaction path, seat admission and boundary replacement. Follow [Testing](../TESTING.md) for the isolated Supabase and browser setup.
