export function MangooseRules() {
  return (
    <div className="mangoose-rules">
      <p>
        Empty your face-down stack and face-up played pile with no card left to
        place. One deck is shuffled and dealt to all players: 26 each with two
        players, 18/17/17 with three, and 13 each with four.
      </p>
      <p>
        Compare the opening bottom cards from ace high down to two. Ties use{' '}
        <strong>spades, hearts, diamonds, clubs</strong> in that order. Return
        them to their original positions. Play clockwise.
      </p>
      <p>
        Build each center suit from ace to king in exact order. Aces belong in
        the center. An opponent’s face-up pile can take the next higher rank
        regardless of suit. A 10♥ fits on a 9♠; a J♣ cannot go on a 9♦, and an
        ace cannot wrap onto a king. Empty piles cannot receive transfers.
      </p>
      <p>
        Use compulsory moves from the top of your own played pile before
        revealing. Once revealed, place the card in the center or transfer it to
        an opponent if you can. You may choose between eligible destinations.
        These moves keep your turn going. Placing the revealed card onto your
        own played pile ends your turn. If your hidden stack is empty when you
        reveal, flip the played pile so its former bottom is revealed first.
      </p>
      <p>
        Missed moves are allowed so opponents can call Mangoose. Call before the
        next player makes their first move. A correct call penalizes the
        accused; an incorrect call penalizes the caller. Everyone else pays
        their bottom hidden card, or the bottom of their played pile if their
        hidden stack is empty. The recipient adds the cards to the bottom of
        their hidden stack in clockwise order.
      </p>
      <p>
        Check for a winner immediately, including after a penalty. There is no
        pass or end-turn action. Start another round when everyone approves;
        bots vote automatically.
      </p>
    </div>
  );
}
