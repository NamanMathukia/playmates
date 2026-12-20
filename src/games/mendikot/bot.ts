import { ranks, suits } from '@/engines/card-engine/cards';
import { randomIndex } from '@/core/bots/random';
import type { Difficulty } from '@/core/bots/config';
import {
  teamForSeat,
  trickWinner,
  type Action,
  type PrivateState,
  type PublicState,
} from './definition';

export function decideMendikot(
  s: PublicState,
  mine: PrivateState,
  difficulty: Difficulty,
): Action | null {
  if (s.phase === 'vote')
    return s.votes.includes(mine.id) ? null : { type: 'continue_round' };
  if (s.active !== mine.id) return null;
  if (s.phase === 'trump') {
    const strength = (suit: (typeof suits)[number]) =>
      mine.hand.reduce(
        (sum, card) =>
          sum + (card.suit === suit ? 4 + ranks.indexOf(card.rank) / 3 : 0),
        0,
      );
    return {
      type: 'select_trump',
      suit: [...suits].sort((a, b) => strength(b) - strength(a))[0],
    };
  }
  const legal = mine.hand.filter((card) => mine.legal.includes(card.id));
  if (!legal.length) return null;
  if (difficulty === 'easy' && randomIndex(3) === 0)
    return { type: 'play_card', card: legal[randomIndex(legal.length)].id };
  const team = teamForSeat(s.activeSeat);
  const opponent = s.roundTeams[1 - team];
  const sweepPossible = opponent.tens.length === 0;
  const currentTens = s.trick.filter((p) => p.card.rank === '10').length;
  const visible = [...s.completed.flatMap((t) => t.plays), ...s.trick].map(
    (p) => p.card,
  );
  const score = (card: (typeof legal)[number]) => {
    const cutting =
      !s.trump && s.trick.length > 0 && card.suit !== s.trick[0].card.suit;
    const trump = cutting ? card.suit : s.trump;
    const futureTrump = mine.hand.filter((c) => c.suit === trump).length;
    const winning = trickWinner(
      [...s.trick, { seat: s.activeSeat, card }],
      trump,
    );
    const ours = teamForSeat(winning) === team;
    const leading = s.trick.length === 0;
    const last = s.trick.length === s.counts.length - 1;
    const rank = ranks.indexOf(card.rank);
    const winningCard =
      winning === s.activeSeat
        ? card
        : s.trick.find((p) => p.seat === winning)!.card;
    const higher = ranks
      .slice(ranks.indexOf(winningCard.rank) + 1)
      .filter(
        (r) =>
          !visible.some((c) => c.suit === winningCard.suit && c.rank === r) &&
          !mine.hand.some((c) => c.suit === winningCard.suit && c.rank === r),
      ).length;
    const secure = last || (higher === 0 && winningCard.suit === trump);
    const stakes = sweepPossible ? 16 : 11;
    return (
      (ours ? currentTens * stakes + (secure ? 4 : 0) : -currentTens * stakes) +
      (card.rank === '10' ? (ours && secure ? stakes : -22) : 0) +
      (cutting ? futureTrump * 3 : 0) -
      (card.suit === trump ? 5 : 0) +
      (leading && higher === 0 ? (difficulty === 'hard' ? 8 : 5) : -rank * 0.35)
    );
  };
  return {
    type: 'play_card',
    card: [...legal].sort((a, b) => score(b) - score(a))[0].id,
  };
}
