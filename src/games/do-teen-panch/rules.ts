import { z } from 'zod';
export const suits = ['hearts', 'spades', 'diamonds', 'clubs'] as const;
export const ranks = ['8', '9', '10', 'J', 'Q', 'K', 'A'] as const;
export const suitSchema = z.enum(suits);
export type Suit = z.infer<typeof suitSchema>;
export const deck = suits.flatMap((suit) =>
  [...ranks, ...(suit === 'hearts' || suit === 'spades' ? ['7'] : [])].map(
    (rank) => ({ id: suit.toUpperCase() + '_' + rank, suit, rank }),
  ),
);
export const cards = new Map(deck.map((card) => [card.id, card]));
export const effectiveSuit = (id: string, trump: Suit) =>
  cards.get(id)?.rank === '7' ? trump : cards.get(id)?.suit;
export function legalCards(
  hand: string[],
  lead: string | undefined,
  trump: Suit,
) {
  if (!lead) return hand;
  const matching = hand.filter(
    (id) => effectiveSuit(id, trump) === effectiveSuit(lead, trump),
  );
  return matching.length ? matching : hand;
}
export function returnCards(hand: string[], fetched: string, trump: Suit) {
  if (effectiveSuit(fetched, trump) !== trump) return [...hand, fetched];
  const eligible = hand.filter((id) => effectiveSuit(id, trump) === trump);
  return eligible.length ? [...eligible, fetched] : [fetched];
}
export type Play = { player: string; card: string };
export function winner(trick: Play[], trump: Suit) {
  const lead = effectiveSuit(trick[0].card, trump);
  function strength(id: string) {
    if (id === 'HEARTS_7') return 30;
    if (id === 'SPADES_7') return 29;
    const suit = effectiveSuit(id, trump);
    const rank = ranks.findIndex((r) => r === cards.get(id)?.rank);
    return suit === trump ? 20 + rank : suit === lead ? 10 + rank : 0;
  }
  return trick.reduce((best, play) =>
    strength(play.card) > strength(best.card) ? play : best,
  ).player;
}
export type Target = 5 | 3 | 2;
export const rotate = (target: Target): Target =>
  target === 5 ? 3 : target === 3 ? 2 : 5;
export function exchangeQueue(order: string[], scores: Record<string, number>) {
  const remaining = { ...scores };
  const queue: { from: string; to: string }[] = [];
  for (const to of order)
    for (const from of order) {
      while (remaining[to] > 0 && remaining[from] < 0) {
        queue.push({ from, to });
        remaining[to]--;
        remaining[from]++;
      }
    }
  return queue;
}
