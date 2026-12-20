# Mangoose

Host Mangoose with 2–4 players. Invite friends or fill seats with bots. The standard deck is dealt face down. A two-player table gets 26 cards each. A three-player table gets 18, 17 and 17, with the extra card assigned randomly. A four-player table gets 13 each.

## Playing and calling

The bottom cards set the opener. Ace ranks high, and equal ranks use spades, hearts, diamonds, clubs in that order. Those cards stay in their original positions. Continue clockwise.

Each center pile builds its matching suit from ace through king. An opponent's played pile accepts exactly the next rank regardless of suit. A 10♥ can go on a 9♠. A J♣ cannot go on a 9♦, and an ace never wraps onto a king. Empty piles cannot receive a transfer. Aces belong in the center. The owner can move only their exposed played card or the current revealed card.

Resolve eligible moves from the played pile before revealing. Once a card is revealed, place it before moving any card from your played pile. Placing in the center or transferring to an opponent keeps the turn going. Placing the newly revealed card on your own played pile ends the turn. If you need to reveal with an empty hidden stack, flip your played pile without shuffling, so the former bottom is revealed first. There is no pass, end-turn button or turn countdown.

A player can miss a move by revealing too early or placing a playable reveal on their own pile. Another seat can call Mangoose before the next player takes their first action. Evidence stays tied to the window as the board changes. A correct call penalizes the accused, and an incorrect call penalizes the caller. The recipient gets bottom cards in clockwise order, starting with the next seat. A contributor's played pile pays if their hidden stack is empty. If both piles are empty and the seat holds only its revealed card, it contributes no card and keeps that reveal. Penalties do not advance the turn.

The first player with both piles empty and no pending reveal wins immediately. Several players can win together through one penalty. Everyone must approve another round, and bots approve automatically. Round results include placements, transfers, calls, penalty cards, stack flips, and the longest turn measured in completed card placements.

## Integration and privacy

The server stores all 52 cards, validates actions and versions, and records the visible board at the moment of a possible missed move. The public view includes only visible cards, the active seat, and the call window. Opponent stack sizes and violation evidence are absent. Penalty cards are shown only in the recipient's projection. Bots inspect the previously visible board and their own projection, with difficulty-based chances to miss moves or make calls.

The existing room lock serializes accusations with gameplay and seat changes. A named replacement can use the existing room invitation after host authorization. The seat keeps its piles, state, and statistics. Profile records credit only players who controlled the same seat through the round. The migration saves each round result once, including joint wins.

## Local checks

Apply migrations through `20261219001100_mangoose.sql` on the local Supabase database, then run `npm run dev`. Open the game shelf and host Mangoose. The game details and table both include the rules.

Run `npm test` for game rules and seeded full-round simulations. Use the isolated database and browser setup described in [Testing](../TESTING.md) for the PostgreSQL smoke test and `npm run test:e2e -- tests/e2e/mangoose.spec.ts`.
