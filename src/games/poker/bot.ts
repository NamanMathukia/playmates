import { openingCall } from './rules';
import { ranks, suits } from '@/engines/card-engine/cards';
import { randomIndex, shuffled } from '@/core/bots/random';
import type { Difficulty } from '@/core/bots/config';
import type { Action, PublicState, PrivateState } from './definition';
import { compareHands, evaluate, type Card } from './rules';

const faces: Card[] = ranks.flatMap((rank) =>
  suits.map((suit) => ({ id: rank + suit, deck: 0, rank, suit })),
);
export function estimateEquity(
  s: PublicState,
  mine: PrivateState,
  opponents: number,
  index = randomIndex,
) {
  const seen = [...mine.hole, ...s.board];
  const cards = faces.filter(
    (c) =>
      !seen.some((other) => other.rank === c.rank && other.suit === c.suit),
  );
  let equity = 0;
  const samples = 20;
  for (let sample = 0; sample < samples; sample++) {
    const draw = shuffled(cards, index);
    const board = [...s.board, ...draw.splice(0, 5 - s.board.length)];
    const score = evaluate([...mine.hole, ...board]).key;
    let tied = 1,
      beaten = false;
    for (let i = 0; i < opponents; i++) {
      const difference = compareHands(
        score,
        evaluate([...board, ...draw.splice(0, 2)]).key,
      );
      if (difference < 0) {
        beaten = true;
        break;
      }
      if (!difference) tied++;
    }
    if (!beaten) equity += 1 / tied;
  }
  return equity / samples;
}
export function decidePoker(
  s: PublicState,
  mine: PrivateState,
  difficulty: Difficulty,
  index = randomIndex,
): Action | null {
  const legal = mine.legal;
  if (!legal) return null;
  const ranksInHand = mine.hole.map((c) => ranks.indexOf(c.rank));
  const opponents = s.seats.filter(
    (p, i) => p?.dealt && !p.folded && i !== mine.seat,
  ).length;
  const base = mine.strength
    ? (evaluate([...mine.hole, ...s.board]).key[0] + 2) / 12
    : (ranksInHand[0] +
        ranksInHand[1] +
        (ranksInHand[0] === ranksInHand[1] ? 11 : 0) +
        (mine.hole[0].suit === mine.hole[1].suit ? 3 : 0) +
        4) /
      40;
  const late = (mine.seat - s.dealer + s.seats.length) % s.seats.length;
  const position = late === 0 ? 0.07 : (late / s.seats.length) * 0.055;
  const equity =
    difficulty === 'hard'
      ? estimateEquity(s, mine, opponents, index)
      : base / Math.max(1, Math.sqrt(opponents));
  const unopened =
    s.phase === 'preflop' && s.pot === 0 && legal.cost <= openingCall;
  const cost = unopened ? 0.22 : legal.cost / (s.pot + legal.cost || 1);
  const raises = s.events.filter((e) =>
    ['raise', 'all_in'].includes(e.action),
  ).length;
  const player = s.seats[mine.seat]!;
  const effective = Math.min(
    player.balance,
    Math.max(
      ...s.seats.map((p, i) =>
        p?.dealt && !p.folded && i !== mine.seat ? p.balance : 0,
      ),
    ),
  );
  const bluff =
    difficulty === 'hard' &&
    opponents === 1 &&
    effective > legal.cost * 3 &&
    index(100) < 8;
  if (
    (legal.bet || legal.raise) &&
    (bluff || equity + position - raises * 0.02 > 0.62) &&
    index(100) < (difficulty === 'easy' ? 24 : 60)
  ) {
    const target =
      difficulty === 'easy'
        ? legal.min
        : Math.min(
            legal.max,
            Math.max(legal.min, player.stage + Math.floor(s.pot * 0.55)),
          );
    return legal.bet
      ? { type: 'bet', to: target }
      : { type: 'raise', to: target };
  }
  if (legal.check) return { type: 'check' };
  if (
    equity + position + (index(21) - 10) / 100 >= cost &&
    (difficulty !== 'easy' ||
      legal.cost <= Math.max(openingCall, Math.floor(player.balance / 5)))
  )
    return { type: 'call' };
  return { type: 'fold' };
}
