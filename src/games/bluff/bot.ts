import { randomIndex } from '@/core/bots/random';
import {
  bluffRanks,
  type Action,
  type PrivateState,
  type PublicState,
} from './definition';
import type { Difficulty } from '@/core/bots/config';

export function decideBluff(
  s: PublicState,
  mine: PrivateState,
  difficulty: Difficulty,
  index = randomIndex,
): Action | null {
  if (s.phase === 'vote')
    return s.votes.includes(mine.id) ? null : { type: 'continue_round' };
  if (
    s.phase === 'challenge_select' &&
    s.active === mine.id &&
    s.challenge &&
    mine.challengeTokens.length
  ) {
    return {
      type: 'select_challenge_card',
      challengeId: s.challenge.id,
      token: mine.challengeTokens[index(mine.challengeTokens.length)],
    };
  }
  if (s.phase !== 'play' || s.active !== mine.id || !mine.hand.length)
    return null;
  const latest = s.latest;
  if (latest && latest.seat !== mine.seat) {
    const mineOfRank = mine.hand.filter((c) => c.rank === latest.rank).length;
    const impossible = latest.count > 4 * s.decks - mineOfRank;
    const pressure = s.pending === latest.seat ? 38 : 15;
    const pressureLimit =
      difficulty === 'hard' ? pressure : Math.floor(pressure / 2);
    if (
      impossible ||
      index(100) < Math.max(4, pressureLimit - Math.floor(s.pile / 3))
    )
      return { type: 'challenge' };
  }
  const rank =
    latest?.rank ??
    [...bluffRanks].sort(
      (a, b) =>
        mine.hand.filter((c) => c.rank === b).length -
        mine.hand.filter((c) => c.rank === a).length,
    )[0];
  const matching = mine.hand.filter((c) => c.rank === rank);
  const other = mine.hand.filter((c) => c.rank !== rank);
  const risk = s.pile < 10 ? 35 : 14;
  if (!matching.length && latest && index(100) >= risk) return { type: 'pass' };
  const selected = matching.length
    ? [...matching]
    : [other[index(other.length)]];
  const room = 4 * s.decks - selected.length;
  if (matching.length && other.length && room > 0 && index(100) < risk)
    selected.push(other[index(other.length)]);
  return { type: 'play_cards', rank, ids: selected.map((c) => c.id) };
}
