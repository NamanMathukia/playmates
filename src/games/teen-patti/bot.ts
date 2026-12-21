import type { Difficulty } from '@/core/bots/config';
import { randomIndex } from '@/core/bots/random';
import type { Action, PrivateState, PublicState } from './definition';
import { ranks } from '@/engines/card-engine/cards';

export function decideTeenPatti(
  s: PublicState,
  mine: PrivateState,
  difficulty: Difficulty,
  index = randomIndex,
): Action | null {
  const p = s.seats[mine.seat];
  if (!p || (!mine.turn && !mine.respond)) return null;
  const live = s.seats.filter((seat) => !seat.packed);
  const funded = live.filter(
    (seat) => seat.contribution >= p.contribution,
  ).length;
  const cobraRanks = mine.cobra.flat().map((c) => ranks.indexOf(c.rank));
  const strength = mine.best
    ? s.mode === 8
      ? 68 + mine.best.key[0] * 12
      : 25 + mine.best.key[0] * 13
    : s.mode === 10
      ? Math.max(7, 72 - Math.max(0, ...cobraRanks) * 5)
      : s.mystery
        ? 49
        : 42;
  const risk = p.balance
    ? Math.min(28, Math.floor((100 * mine.fee) / p.balance))
    : 28;
  const confidence = strength - risk + (funded < live.length ? 5 : 0);
  if (mine.respond) return { type: 'respond', accept: index(100) < confidence };
  if (mine.view && index(100) < (difficulty === 'easy' ? 30 : 55))
    return { type: 'view' };
  if (
    mine.show &&
    (confidence > 65 || 3 * s.pot > 2 * s.limit || index(100) < 9)
  )
    return { type: 'show' };
  if (mine.request && confidence > 42 && index(100) < 17)
    return { type: 'request_sideshow' };
  if (p.acted && index(100) >= Math.max(45, confidence + 35))
    return { type: 'pack' };
  if (mine.allIn) return { type: 'all_in' };
  const raise = confidence > 55 && index(100) < 24;
  return { type: 'play', points: raise ? mine.maximum : mine.fee };
}
