import type { Difficulty } from '@/core/bots/config';
import { seededIndex } from '@/core/bots/random';
import { destinations, hasDestination, type Card } from './rules';
import type {
  Action,
  Observation,
  PrivateState,
  PublicState,
} from './definition';

const chances = {
  easy: { miss: 19, observe: 55, falseCall: 9 },
  medium: { miss: 10, observe: 74, falseCall: 5 },
  hard: { miss: 4, observe: 88, falseCall: 2 },
};
function indexFor(id: string, move: number) {
  return seededIndex(
    [...id].reduce(
      (hash, char) => Math.imul(hash, 31) + char.charCodeAt(0),
      move,
    ),
  );
}
export function observeMangoose(
  state: PublicState,
  mine: PrivateState,
  visiblePast: Observation[],
  difficulty: Difficulty,
): Action | null {
  if (
    state.phase !== 'play' ||
    !state.window ||
    state.window.seat === mine.seat
  )
    return null;
  const missed = visiblePast.some((o) =>
    hasDestination(destinations(o.card, o.center, o.tops, state.window!.seat)),
  );
  const roll = indexFor(mine.id, state.window.id + state.round * 10_000)(100);
  if (
    roll <
    (missed ? chances[difficulty].observe : chances[difficulty].falseCall)
  )
    return { type: 'call_mangoose', window: state.window.id };
  return null;
}
export function decideMangoose(
  state: PublicState,
  mine: PrivateState,
  difficulty: Difficulty,
): Action | null {
  if (state.phase === 'vote')
    return state.votes.includes(mine.id) ? null : { type: 'continue_round' };
  if (state.phase !== 'play' || state.active !== mine.id) return null;
  const choose = indexFor(
    mine.id,
    (state.notice?.move ?? 0) + state.round * 10_000,
  );
  const mistake = choose(100) < chances[difficulty].miss;
  const move = (
    card: Card | null,
    source: 'played' | 'revealed',
  ): Action | null => {
    if (!card) return null;
    const legal = destinations(card, state.center, state.played, mine.seat);
    if (legal.central)
      return { type: 'place_central', source, suit: card.suit };
    if (legal.opponents.length)
      return {
        type: 'transfer_card',
        source,
        to: legal.opponents[choose(legal.opponents.length)],
      };
    return null;
  };
  if (state.revealed)
    return (
      (mistake ? null : move(state.revealed, 'revealed')) ?? {
        type: 'place_own',
      }
    );
  const priority = move(state.played[mine.seat], 'played');
  if (priority && !mistake) return priority;
  return { type: 'reveal_card' };
}
