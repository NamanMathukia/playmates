import { Flag, Layers3, Trophy } from 'lucide-react';

const guides: Record<
  string,
  {
    goal: string;
    steps: readonly string[];
    scoring: string;
    example: string;
  }
> = {
  'do-teen-panch': {
    goal: 'Win more tricks than your target of 5, 3, or 2. A trick is one card played by each of the three players.',
    steps: [
      'The player with target 5 chooses trump, the suit that beats other suits, and plays the first card.',
      'Follow the suit of the first card if you can. The 7 of hearts and 7 of spades always count as trump, even when their printed suit is different. If you cannot follow suit, play any card.',
      'The highest trump wins. If nobody played trump, the highest card of the first suit wins. The winner leads next.',
      'Targets rotate next round. If you beat your previous target, you may get blind card exchanges with players who missed theirs. You can return the card you fetched. If you fetched trump, any replacement you return must also be trump.',
    ],
    scoring:
      'After 10 tricks, subtract your target from the number you won. Add those scores across rounds. The highest total wins.',
    example:
      'If hearts lead and you have no effective hearts, you can discard a club or play trump. With a target of 3, winning 4 tricks earns +1.',
  },
  'satti-atthi': {
    goal: 'Win more tricks than your target of 7 or 8. Each trick consists of one card from each player.',
    steps: [
      'The target-8 player chooses trump from their opening hand and leads. You can play cards from your hand and from the face-up tops of your stacks.',
      'Follow the lead suit if possible. If you cannot, play any available card. The 7 of hearts and 7 of spades always count as the two highest trumps.',
      'The highest trump wins, or the highest card of the lead suit if nobody played trump. The winner leads next. Covered cards flip after the trick ends.',
      'Targets switch next round. A surplus can earn blind exchanges with the other player. Inspect the fetched card, then choose a legal card to return or return the fetched card itself to use the exchange without swapping.',
    ],
    scoring:
      'After 15 tricks, subtract your target from the tricks you won. The highest cumulative score wins.',
    example:
      'If you lead with a club and your opponent has no club in their hand or on an exposed stack, they may play any available card, even if they have a trump.',
  },
  mendikot: {
    goal: 'Capture the four tens with your partner. Four players form two teams, with partners seated opposite each other.',
    steps: [
      'In Open Trump, the designated player picks trump after the deal. In Cut Trump, the first card played off the lead suit establishes trump.',
      'A trick is one card from each player. Match the first card’s suit if possible. If you have none, you can discard another suit or play trump.',
      'The highest trump wins, or the highest card of the lead suit if nobody played trump. The winner leads the next trick. Your team keeps any tens in the trick you win.',
    ],
    scoring:
      'Capturing all four tens ends the round with Mendikot and clears one of your team’s Kot penalties, or gives the other team one if you have none. Otherwise, most tens wins. At two tens each, most tricks wins.',
    example:
      'Discard a ten into a trick your partner is likely to win so your team captures it.',
  },
  bluff: {
    goal: 'Empty your hand and have your last declaration resolved to earn a finishing place.',
    steps: [
      'Start a pile by naming a rank and putting down one or more cards face down. The cards can match your claim, or you can bluff.',
      'On your turn, make a new claim using the same rank, pass, or call Bluff on the latest player. Playing again resets the pass count. Two full cycles of passes clear the pile.',
      'If you call Bluff, choose one face-down card from the latest claim. You take the whole pile if it matches the claimed rank. The other player takes it if it does not. Everyone then sees all cards from that latest claim.',
    ],
    scoring:
      'Your last claim must be accepted or resolved before you rank. If a challenge makes you take the pile, you are back in play.',
    example:
      'Someone claims two Queens. You call Bluff and pick a Nine. They take the pile, even if their other card really was a Queen.',
  },
  mangoose: {
    goal: 'Be first to empty both your face-down stack and your face-up pile.',
    steps: [
      'Before revealing, look for a move using the top of your own face-up pile. Build each center suit from ace to king, or place the next higher rank on an opponent’s face-up pile.',
      'Once you reveal a card, place that card before using another one. A move to the center or an opponent keeps your turn going. Placing it on your own pile ends your turn.',
      'If someone misses a required move, call Mangoose before the next player moves. The player who missed the move takes penalty cards if you are right. You take them if you are wrong.',
    ],
    scoring:
      'Empty both piles with no revealed card left to place to win the round.',
    example:
      'A 10 of hearts can go on an opponent’s 9 of spades. In the center, it needs the 9 of hearts.',
  },
  rummy: {
    goal: 'Group all 13 cards into valid sequences and sets. You need at least two sequences, including one pure sequence.',
    steps: [
      'Draw once from the closed deck or the open discard pile, then discard one card. If you draw from the open pile, discard a different card.',
      'A sequence is 3 or more consecutive cards of the same suit. A pure sequence uses no joker as a substitute. A set is 3 or 4 cards of the same rank in different suits.',
      'Use Group Selected to organize your hand. When all 13 remaining cards fit, select the extra card as your final discard and declare.',
    ],
    scoring:
      'A valid declaration wins the round. Unmatched cards can add penalties to other players’ scores. A wrong declaration costs 80 points. The lowest total wins.',
    example:
      '5, 6, and 7 of hearts form a pure sequence. Three Queens in different suits form a set.',
  },
  'teen-patti': {
    goal: 'Win the round pot and finish with the highest total net playpoints. The selected variation determines how hands are ranked.',
    steps: [
      'Everyone starts the round with fresh playpoints and contributes a small starting amount called the boot. Stay Blind to keep your cards hidden, or choose View Cards to become Seen.',
      'Play to contribute to the pot, Pack to leave the round, or go all-in if you cannot afford the minimum. Blind and Seen players pay the same amounts.',
      'A Seen player can request a private sideshow when eligible. Once everyone has acted, Group Show can compare all remaining players. Reaching the pot limit also triggers a Show.',
    ],
    scoring:
      'Your round score is what you gained or lost compared with your starting stack. Those scores add up across rounds.',
    example:
      'In Classic, three Aces beat a same-suit sequence. In Muflis, the weakest hand wins. Check the selected variation before playing.',
  },
  poker: {
    goal: 'Win the pot by making the strongest five-card hand, or by being the only player who has not folded.',
    steps: [
      'You get two private cards. The pot starts empty, and the opening pre-flop call is 100 playpoints. Call to match, raise to increase the amount, or fold to leave the hand.',
      'The Flop adds three shared cards. The Turn and River add one each. On these later stages, you can check if nobody has bet. Choose any five cards from your private cards and the shared cards.',
      'At Showdown, remaining players compare hands. All-in players can win the parts of the pot they funded. Tied hands split their pot.',
    ],
    scoring:
      'Awards add to your balance for the next hand. If you run out of playpoints, you sit out for the rest of the session.',
    example:
      'With A and K of spades in hand and Q, J, and 10 of spades on the table, you have a royal flush.',
  },
};

const walkthroughs: Record<string, { titles: string[]; cards: string[] }> = {
  'do-teen-panch': {
    titles: [
      'Choose trump',
      'Follow the lead',
      'Take the trick',
      'Exchange cards next round',
    ],
    cards: ['Q♥', '8♣', '7♠'],
  },
  'satti-atthi': {
    titles: [
      'Choose trump',
      'Check your available cards',
      'Take the trick',
      'Swap targets',
    ],
    cards: ['9♣', '7♥'],
  },
  mendikot: {
    titles: ['Establish trump', 'Follow suit', 'Capture tens'],
    cards: ['10♠', '10♥', '10♦', '10♣'],
  },
  bluff: {
    titles: [
      'Make a claim',
      'Play, pass, or challenge',
      'Pick a card to reveal',
    ],
    cards: ['Q♣', '9♥'],
  },
  mangoose: {
    titles: [
      'Check your face-up pile',
      'Reveal and place a card',
      'Call a missed move',
    ],
    cards: ['9♠', '10♥'],
  },
  rummy: {
    titles: ['Draw and discard', 'Build your groups', 'Declare your hand'],
    cards: ['5♥', '6♥', '7♥'],
  },
  'teen-patti': {
    titles: ['Post the boot', 'Contribute or pack', 'Compare hands'],
    cards: ['A♠', 'A♥', 'A♦'],
  },
  poker: {
    titles: [
      'Play your opening hand',
      'See the shared cards',
      'Compare at Showdown',
    ],
    cards: ['A♠', 'K♠', 'Q♠', 'J♠', '10♠'],
  },
};

export function BeginnerGuide({ slug }: { slug: string }) {
  const guide = guides[slug];
  const walkthrough = walkthroughs[slug];
  if (!guide || !walkthrough) return null;
  return (
    <div className="beginner-guide">
      <article className="guide-goal">
        <Flag size={23} aria-hidden="true" />
        <div>
          <h3>Goal</h3>
          <p>{guide.goal}</p>
        </div>
      </article>
      <section className="guide-turn">
        <h3>How a turn works</h3>
        <ol className="guide-steps">
          {guide.steps.map((step, index) => (
            <li key={step}>
              <span className="guide-step-number" aria-hidden="true">
                {index + 1}
              </span>
              <div>
                <h4>{walkthrough.titles[index]}</h4>
                <p>{step}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <div className="guide-side">
        <article className="guide-score">
          <h3>
            <Trophy size={20} aria-hidden="true" /> How to win
          </h3>
          <p>{guide.scoring}</p>
        </article>
        <article className="guide-example">
          <h3>
            <Layers3 size={20} aria-hidden="true" /> Example hand
          </h3>
          <div className="guide-cards" aria-hidden="true">
            {walkthrough.cards.map((face) => (
              <span
                className="guide-card"
                data-red={/[♥♦]/.test(face)}
                key={face}
              >
                <span>{face.slice(0, -1)}</span>
                <span>{face.slice(-1)}</span>
              </span>
            ))}
          </div>
          <p>{guide.example}</p>
        </article>
      </div>
    </div>
  );
}
