import type { Difficulty } from '@/core/bots/config';
import { randomIndex } from '@/core/bots/random';
import {
  cards,
  effectiveSuit,
  ranks,
  suits,
  winner,
} from '../do-teen-panch/rules';
import type { Action, PrivateState, PublicState } from './definition';

export function decideSattiAtthi(
  state: PublicState,
  mine: PrivateState,
  difficulty: Difficulty,
  index = randomIndex,
): Action | null {
  const pick = <T>(options: T[]) => options[index(options.length)];
  if (state.phase === 'vote')
    return state.votes.includes(mine.id) ? null : { type: 'continue_round' };
  if (state.active !== mine.id) return null;
  const visible = [
    ...mine.hand,
    ...(state.players.find((p) => p.id === mine.id)?.table ?? []),
  ];
  const strength = (id: number) => {
    const value = visible.find((x) => x.id === id)?.card;
    if (!value || !state.trump) return 0;
    const rank = cards.get(value)?.rank ?? '';
    if (rank === '7') return value === 'HEARTS_7' ? 22 : 21;
    return (
      ranks.findIndex((r) => r === rank) +
      (effectiveSuit(value, state.trump) === state.trump ? 12 : 0)
    );
  };
  if (state.phase === 'trump') {
    const weight = (suit: (typeof suits)[number]) =>
      mine.hand.reduce((sum, x) => {
        const card = x.card && cards.get(x.card);
        return card && card.rank !== '7' && card.suit === suit
          ? sum + 8 + ranks.findIndex((r) => r === card.rank)
          : sum;
      }, 0);
    return {
      type: 'select_trump',
      suit:
        difficulty === 'easy'
          ? pick([...suits])
          : [...suits].sort((a, b) => weight(b) - weight(a))[0],
    };
  }
  if (state.phase === 'fetch' && mine.fetch.length)
    return { type: 'fetch_card', position: pick(mine.fetch) };
  if (state.phase === 'return' && mine.returns.length)
    return {
      type: 'return_card',
      position:
        difficulty === 'easy'
          ? pick(mine.returns)
          : [...mine.returns].sort(
              (a, b) => strength(a ?? -1) - strength(b ?? -1),
            )[0],
    };
  if (state.phase !== 'play' || !mine.legal.length || !state.trump) return null;
  if (difficulty === 'easy')
    return { type: 'play_card', position: pick(mine.legal) };
  const trump = state.trump;
  const ordered = [...mine.legal].sort((a, b) => strength(a) - strength(b));
  if (state.trick.length) {
    const winning = ordered.find((id) => {
      const card = visible.find((x) => x.id === id)?.card;
      return (
        card &&
        winner([...state.trick, { player: mine.id, card }], trump) === mine.id
      );
    });
    return { type: 'play_card', position: winning ?? ordered[0] };
  }
  // Hard leads an exposed top card when possible to unlock the covered card.
  const top =
    difficulty === 'hard'
      ? ordered.find((id) => id >= 5 && id < 10)
      : undefined;
  return { type: 'play_card', position: top ?? ordered.at(-1)! };
}
