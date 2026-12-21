import Link from 'next/link';
export function RummyRules() {
  return (
    <div className="form-stack">
      <p>
        Indian Points Rummy deals 13 cards to each player from two decks with
        two printed jokers. All cards of the announced rank are also wild, in
        every suit. The lowest cumulative penalty wins the match.
      </p>
      <p>
        Draw once from the closed or open pile. You must discard a different
        card if you drew from the open pile. A joker can only be drawn from the
        open pile when it is the round’s initial discard. When the closed pile
        runs out, shuffle the older discards and keep the open top in place. If
        neither pile can supply a recycled card, the round ends without a
        winner.
      </p>
      <p>
        A pure sequence is at least three consecutive cards of one suit. A
        natural wild joker may keep its original rank and suit in a pure
        sequence. An impure sequence uses jokers to fill gaps and needs at least
        one natural card. Ace can be low in A–2–3 or high in Q–K–A. K–A–2 cannot
        wrap.
      </p>
      <p>
        A set contains three or four cards of one rank in different suits.
        Jokers can fill missing suits, with at least one natural card. Duplicate
        copies of the same face cannot both count as natural cards in a group.
      </p>
      <p>
        Declare with a final discard. The other 13 cards must all belong to
        groups, with at least two sequences including a pure sequence. A wrong
        declaration costs 80 points and eliminates the declarer from the round.
        A drop costs 20 before your first draw and 40 afterward. The last active
        seat wins automatically.
      </p>
      <p>
        Jokers score zero. Face cards and aces score ten. Without a pure
        sequence all card points count, capped at 80. A lone pure sequence
        protects its own cards. A pure sequence plus another sequence allows any
        additional disjoint melds to reduce the penalty.
      </p>
      <p>
        The clock restarts for the discard step after a draw. On timeout, the
        server draws from the closed pile or discards a legal card. Continue as
        a table between rounds. In unlimited mode, any player can finish the
        match at a round boundary.
      </p>
      <Link className="text-link" href="/practice/rummy">
        Learn to play Rummy
      </Link>
    </div>
  );
}
