'use client';
import { useState } from 'react';
import { handNames, handExamples, openingCall, startingStacks } from './rules';
import './table.css';

export function PokerRules() {
  return (
    <div className="poker-help">
      <p>All playpoints are free, virtual and have no monetary value.</p>
      <p>
        Make your strongest five-card hand using any of your two private cards
        and the five shared cards. The dealer button rotates. The pot starts at
        zero, and the opening call before the flop is 100 playpoints.
      </p>
      <p>
        Pre-Flop starts with private cards only. The Flop adds three shared
        cards, the Turn adds one, and the River adds the final card. At
        Showdown, remaining players reveal their cards. A player who wins
        because everyone folded may choose whether to reveal.
      </p>
      <p>
        Check when nothing is due. Call to match the current contribution, or
        Fold to leave the hand and forfeit points already contributed. Bet to
        open the action or Raise to increase the current target. The raise
        amount is the total for this stage. All-in contributes your entire
        stack. A short all-in may require another call without reopening the
        right to raise.
      </p>
      <p>
        All-in players can win the pots they funded. Unmatched points are
        refunded. Identical hands split the pot, with odd points awarded
        clockwise starting left of the dealer. Suits have equal rank. Aces can
        be low in A–2–3–4–5.
      </p>
      <p>
        Between hands, players can sit out or return. Players who run out of
        playpoints sit out for the rest of the session.
      </p>
      <h4>Hand rankings · strongest first</h4>
      <ol className="poker-reference">
        {handNames
          .map((_, index) => handNames.length - 1 - index)
          .map((i) => (
            <li key={i}>
              <strong>{handNames[i]}</strong> <span>{handExamples[i]}</span>
            </li>
          ))}
      </ol>
    </div>
  );
}

const lesson = [
  {
    title: 'Pre-Flop',
    board: 'No community cards yet',
    cards: 'A♠ K♠',
    prompt:
      'The opening call is 100 and you have contributed zero. Can you check?',
    answers: ['Yes', 'No'],
    correct: 1,
    explanation:
      'Checking is only legal when there is no outstanding contribution. You may call 100, raise, fold, or go all-in.',
  },
  {
    title: 'Flop',
    board: 'Q♠ J♠ 2♦',
    cards: 'A♠ K♠',
    prompt: 'Nobody has opened this stage. Can you check?',
    answers: ['Yes', 'No'],
    correct: 0,
    explanation:
      'Yes. The contribution resets at each stage and nobody has bet yet.',
  },
  {
    title: 'Turn',
    board: 'Q♠ J♠ 2♦ 9♣',
    cards: 'A♠ K♠',
    prompt: 'An opponent bets 100. What is the minimum full raise-to?',
    answers: ['150', '200'],
    correct: 1,
    explanation:
      'The opening bet was 100. Raise by at least 100 more, to a total of 200.',
  },
  {
    title: 'River',
    board: 'Q♠ J♠ 2♦ 9♣ 10♠',
    cards: 'A♠ K♠',
    prompt: 'What is your strongest five-card hand?',
    answers: ['Ace-high straight', 'Royal flush'],
    correct: 1,
    explanation: 'Your A♠ and K♠ join Q♠, J♠ and 10♠ to make a royal flush.',
  },
];
export function PokerTutorial() {
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const item = lesson[step];
  return (
    <details className="poker-lesson">
      <summary>Practice a hand</summary>
      <h4>{item.title}</h4>
      <p>
        Your cards <strong>{item.cards}</strong>
      </p>
      <p>
        Board <strong>{item.board}</strong>
      </p>
      <p>{item.prompt}</p>
      <div className="actions">
        {item.answers.map((text, i) => (
          <button
            key={text}
            className="button outline compact"
            aria-pressed={answer === i}
            onClick={() => setAnswer(i)}
          >
            {text}
          </button>
        ))}
      </div>
      {answer !== null && (
        <p role="status">
          {answer === item.correct ? 'Correct. ' : 'Try again. '}
          {item.explanation}
        </p>
      )}
      {answer === item.correct && (
        <button
          className="button primary compact"
          onClick={() => {
            setStep((step + 1) % lesson.length);
            setAnswer(null);
          }}
        >
          {step === lesson.length - 1 ? 'Restart practice' : 'Next stage'}
        </button>
      )}
    </details>
  );
}

export function PokerOptions() {
  return (
    <>
      <label>
        Starting playpoints
        <select name="points" defaultValue={10000}>
          {startingStacks.map((points) => (
            <option key={points} value={points}>
              {points.toLocaleString('en-US')}
            </option>
          ))}
        </select>
      </label>
      <p>{openingCall} to call before the flop · 30 seconds per turn</p>
      <p>Playpoints are virtual and have no monetary value.</p>
    </>
  );
}
