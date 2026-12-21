import type { Card, Rank } from '@/engines/card-engine/cards';
import type { Difficulty } from '@/core/bots/config';
import { handSolver, isJoker, penalty } from './rules';
import type { Action, PrivateState, PublicState } from './definition';

function connections(card: Card, hand: Card[], wild: Rank, seen: Card[]) {
  if (isJoker(card, wild)) return 24;
  const order = [
    'A',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    '10',
    'J',
    'Q',
    'K',
  ];
  return (
    hand.reduce((sum, c) => {
      if (c.id === card.id || isJoker(c, wild)) return sum;
      if (c.rank === card.rank && c.suit !== card.suit) return sum + 2;
      const distance = Math.abs(
        order.indexOf(c.rank) - order.indexOf(card.rank),
      );
      return (
        sum +
        (c.suit === card.suit &&
        (distance <= 2 ||
          (distance >= 11 && (c.rank === 'A' || card.rank === 'A')))
          ? distance === 1
            ? 4
            : 2
          : 0)
      );
    }, 0) -
    seen.filter((c) => c.rank === card.rank && c.suit !== card.suit).length
  );
}
export function bestDiscard(
  hand: Card[],
  wild: Rank,
  protectedId: string | null,
  difficulty: Difficulty = 'medium',
  seen: Card[] = [],
) {
  const solver = handSolver(hand, wild);
  let best:
    | { card: Card; groups: string[][]; valid: boolean; gain: number }
    | undefined;
  for (const card of hand) {
    if (card.id === protectedId) continue;
    const arrangement = solver.solve(card.id);
    const value =
      (arrangement.valid ? 10_000 : 0) -
      arrangement.uncapped * 4 +
      arrangement.groups.flat().length * (difficulty === 'easy' ? 1 : 2) -
      connections(card, hand, wild, seen) +
      penalty(card, wild) * 0.2;
    if (!best || value > best.gain)
      best = { card, ...arrangement, gain: value };
  }
  return best;
}
export function decideRummy(
  s: PublicState,
  mine: PrivateState,
  difficulty: Difficulty,
): Action | null {
  if (s.phase === 'vote')
    return s.votes.includes(mine.id) ? null : { type: 'continue_round' };
  if (s.active !== mine.id) return null;
  if (s.phase === 'draw') {
    const top = s.discard;
    if (top && s.canDrawOpen) {
      const before = handSolver(mine.hand, s.wild).solve();
      const after = bestDiscard(
        [...mine.hand, top],
        s.wild,
        top.id,
        difficulty,
        s.recentDiscards,
      );
      if (
        after &&
        (after.valid ||
          after.gain >
            -before.uncapped * 4 + before.groups.flat().length * 2 + 4 ||
          isJoker(top, s.wild) ||
          connections(top, mine.hand, s.wild, s.recentDiscards) >= 8)
      )
        return { type: 'draw', source: 'open' };
    }
    return { type: 'draw', source: 'closed' };
  }
  if (s.phase !== 'discard') return null;
  const best = bestDiscard(
    mine.hand,
    s.wild,
    mine.protectedId,
    difficulty,
    s.recentDiscards,
  );
  if (!best) return null;
  return best.valid
    ? { type: 'declare', card: best.card.id, groups: best.groups }
    : { type: 'discard', card: best.card.id };
}
