'use client';
import { useState } from 'react';
import Link from 'next/link';
import { classify } from './rules';
import { RummyFace } from './cards';
import type { Card, Rank, Suit } from '@/engines/card-engine/cards';
import '../do-teen-panch/table.css';
import './table.css';

const c = (rank: Rank, suit: Suit): Card => ({
  id: rank + suit,
  rank,
  suit,
  deck: 0,
});
const starter = [c('5', 'hearts'), c('6', 'hearts'), c('K', 'clubs')];
const draw = c('7', 'hearts');
const printed: Card = {
  id: 'lesson-joker',
  rank: 'joker',
  suit: null,
  deck: 0,
};
const impure = [c('Q', 'spades'), printed, c('A', 'spades')];
const set = [c('9', 'hearts'), c('9', 'diamonds'), c('9', 'clubs')];
const lessons = [
  {
    name: 'The goal',
    prompt: 'Which player wins a Points Rummy match?',
    choices: ['The highest score', 'The lowest score'],
    correct: 1,
    tip: 'Penalty points add up across rounds. Aim for the lowest total.',
  },
  {
    name: 'Draw once',
    prompt: 'Draw the next card from the closed deck.',
    choices: ['Draw Closed'],
    correct: 0,
    tip: 'You drew the 7 of hearts. It completes your heart sequence.',
  },
  {
    name: 'Discard once',
    prompt: 'Which card can you discard to keep 5♥, 6♥ and 7♥ together?',
    choices: ['King of clubs', '6 of hearts'],
    correct: 0,
    tip: 'The king is unrelated to the sequence. An open-pile draw cannot be discarded immediately.',
  },
  {
    name: 'Pure sequence',
    prompt: 'Select the three same-suit cards in consecutive order.',
    choices: [],
    correct: 0,
    tip: '5♥, 6♥ and 7♥ form a pure sequence, with no substitutions.',
  },
  {
    name: 'Impure sequence',
    prompt: 'What rank must the joker substitute between Q♠ and A♠?',
    choices: ['King', 'Ten'],
    correct: 0,
    tip: 'Ace can follow king at the high end. The joker supplies K♠.',
  },
  {
    name: 'Sets',
    prompt: 'Are three nines in three different suits a valid set?',
    choices: ['Yes', 'No'],
    correct: 0,
    tip: 'A set uses one rank with distinct natural suits.',
  },
  {
    name: 'Wild jokers',
    prompt: 'With 2 wild, which cards can substitute?',
    choices: ['Printed jokers and every natural 2', 'Only printed jokers'],
    correct: 0,
    tip: 'A natural wild joker can also keep its face in a pure sequence.',
  },
  {
    name: 'Grouping',
    prompt: 'Why group cards before declaring?',
    choices: ['To assign each card to one meld', 'To change the cards dealt'],
    correct: 0,
    tip: 'Grouping is local to you. It never changes shared card ownership.',
  },
  {
    name: 'Declare',
    prompt: 'All 13 cards are grouped, with just one sequence. Is that enough?',
    choices: ['Yes', 'No'],
    correct: 1,
    tip: 'You need at least two sequences, including one pure sequence.',
  },
  {
    name: 'Scoring and dropping',
    prompt: 'How many points does a first drop cost before your first draw?',
    choices: ['20', '40', '80'],
    correct: 0,
    tip: 'A middle drop costs 40. An invalid declaration costs 80.',
  },
];
export function RummyTutorial() {
  const [step, setStep] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [passed, setPassed] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const lesson = lessons[step];
  function check(ok: boolean) {
    setPassed(ok);
    setFeedback(ok ? lesson.tip : 'Try again. ' + lesson.prompt);
  }
  function goto(next: number) {
    setStep(next);
    setFeedback('');
    setPassed(false);
    setPicked([]);
  }
  const shown =
    step === 1
      ? passed
        ? [...starter, draw]
        : starter
      : step === 2
        ? passed
          ? [...starter.slice(0, 2), draw]
          : [...starter, draw]
        : step === 3
          ? [...starter, draw]
          : step === 4
            ? impure
            : step === 5
              ? set
              : step === 6
                ? [c('2', 'clubs'), c('2', 'spades'), printed]
                : [];
  return (
    <section className="wrap section panch rummy-lesson">
      <header>
        <h1>Learn 13-card Rummy</h1>
        <Link className="text-link" href="/games/rummy">
          Exit Tutorial
        </Link>
      </header>
      {lesson ? (
        <div className="form-panel form-stack">
          <p>
            {step + 1}/{lessons.length} · {lesson.name}
          </p>
          <h2>{lesson.prompt}</h2>
          {shown.length > 0 && (
            <div className="panch-hand">
              {shown.map((card) =>
                step === 3 ? (
                  <button
                    key={card.id}
                    className="panch-card"
                    aria-pressed={picked.includes(card.id)}
                    disabled={passed}
                    onClick={() =>
                      setPicked((ids) =>
                        ids.includes(card.id)
                          ? ids.filter((id) => id !== card.id)
                          : [...ids, card.id],
                      )
                    }
                  >
                    <RummyFace card={card} wild="2" />
                  </button>
                ) : (
                  <div key={card.id} className="panch-card">
                    <RummyFace card={card} wild="2" />
                  </div>
                ),
              )}
            </div>
          )}
          <div className="actions">
            {lesson.choices.map((choice, i) => (
              <button
                key={choice}
                className="button outline"
                disabled={passed}
                onClick={() => check(i === lesson.correct)}
              >
                {choice}
              </button>
            ))}
            {step === 3 && (
              <button
                className="button outline"
                disabled={passed || !picked.length}
                onClick={() =>
                  check(
                    classify(
                      shown.filter((card) => picked.includes(card.id)),
                      '2',
                    ) === 'pure',
                  )
                }
              >
                Group Selected
              </button>
            )}
          </div>
          {feedback && <p role="status">{feedback}</p>}
          <div className="actions">
            {passed && (
              <button className="button primary" onClick={() => goto(step + 1)}>
                Continue
              </button>
            )}
            <button className="button outline" onClick={() => goto(step + 1)}>
              Skip Step
            </button>
            <button className="button outline" onClick={() => goto(0)}>
              Restart
            </button>
          </div>
        </div>
      ) : (
        <div className="form-panel form-stack">
          <h2>Tutorial complete</h2>
          <Link className="button primary" href="/games/rummy">
            Go to Rummy
          </Link>
          <button className="button outline" onClick={() => goto(0)}>
            Restart Tutorial
          </button>
        </div>
      )}
    </section>
  );
}
