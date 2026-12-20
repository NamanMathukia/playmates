import { z } from 'zod';
import { ranks, suits } from '@/engines/card-engine/cards';

export const suit = z.enum(suits);
export const card = z.object({ id: z.uuid(), suit, rank: z.enum(ranks) });
export type Card = z.infer<typeof card>;
export const ascending = [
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
] as const;
export const suitPriority = ['clubs', 'diamonds', 'hearts', 'spades'] as const;
export const rankIndex = (card: Card) => ascending.indexOf(card.rank);
export function openingStrength(card: Card) {
  return (
    ranks.indexOf(card.rank) * suitPriority.length +
    suitPriority.indexOf(card.suit)
  );
}
export function destinations(
  selected: Card,
  center: Record<Card['suit'], Card | null>,
  tops: (Card | null)[],
  seat: number,
) {
  const rank = rankIndex(selected);
  const top = center[selected.suit];
  return {
    central: rank === (top ? rankIndex(top) + 1 : 0),
    opponents:
      rank === 0
        ? []
        : tops.flatMap((other, i) =>
            i !== seat && other && rankIndex(other) + 1 === rank ? [i] : [],
          ),
  };
}
export const hasDestination = (options: ReturnType<typeof destinations>) =>
  options.central || options.opponents.length > 0;
