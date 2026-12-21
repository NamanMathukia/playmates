# No-Limit Texas Hold’em

Poker is a casual 2–10 seat table using free virtual playpoints. Choose 5,000, 10,000, or 20,000 starting playpoints. The default is 10,000. Bots and spectators are available. Stacks carry between hands without refills. Players can sit out between hands.

## Engine and privacy

The poker engine owns the shuffled deck, two-card deal, three burns, four betting streets, and all hand transitions. The pot starts empty and the pre-flop call is 100 playpoints. Later streets allow checking until someone bets, with a minimum opening bet of 100. The engine tracks each player’s last acted amount and applicable full-raise increment. A short all-in never lowers that increment. Cumulative increases can reopen raising for an individual player. Every raise uses a total for the street.

The evaluator checks every five-card subset of a seven-card Hold’em hand. Straight and flush comparisons include all applicable kickers and the wheel. Identical hand values tie regardless of suit. The settlement ledger includes folded contributions, refunds unmatched excess, and awards each contribution layer independently. Odd points go clockwise from the dealer’s left. Net playpoints are awards minus matched contributions.

The existing room transport sends public board and table data and a separate permitted private view. Spectators have a room-scoped membership with no player seat, private view, or action permission. A player arriving during a hand reserves an available seat and receives cards at the next deal. A host can authorize a bot or another player’s seat for a named replacement. The invitation is consumed between hands. Replacements inherit the stack and position, while historical statistics stay with the original player. A departing human’s seat can receive bot cover for the next hand. An active hand keeps the departing player’s eligibility until they fold or time out.

Timed human turns check when free and fold when facing a contribution. The server validates timeouts and moves against the stored deadline and version. The existing room client wakes the server, so an unattended table resumes processing when a participant returns. Bots see only their own hole cards and public information. Hard bots sample a bounded number of unseen-card deals and combine equity with pot odds and position.

## Persistence

Once a hand settles, the commit transaction archives its public summary and writes one statistics row per dealt human identity. The hand and identity keys make repeat settlement submissions idempotent. Voluntary winning-card reveals update the public archive without adding another statistics row. Private folded cards and unrevealed winning cards are absent from the archive. Personal best-hand statistics retain only the evaluated category. The table shows recent hands and can load older public hands from the archive.

## Running and testing

Apply the repository’s Supabase migrations through `20261219001500_poker.sql` to the existing PlayMates database. No extra services or environment variables are required for deployment. Run `npm run dev`, choose **Poker** on the game shelf, then host a private table. The room link supports joining, and the spectator link opens a view-only seat when enabled.

Run `npm test` for evaluator, betting, pots, deck, bot and lifecycle coverage. The disposable PostgreSQL smoke suite checks the existing games plus spectator permissions, statistics replay, archive access and boundary replacement. The two-player browser test uses the isolated Supabase setup in [Testing](../TESTING.md).
