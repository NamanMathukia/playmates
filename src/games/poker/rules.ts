import { z } from 'zod';
import { ranks, suits } from '@/engines/card-engine/cards';

export const card = z.object({
  id: z.uuid(),
  deck: z.number().int(),
  rank: z.enum(ranks),
  suit: z.enum(suits),
});
export type Card = z.infer<typeof card>;
export const config = z
  .strictObject({
    points: z.number().int().min(2).max(1000000).default(1000),
    small: z.number().int().min(1).max(999999).default(5),
    big: z.number().int().min(2).max(1000000).default(10),
    bots: z.boolean().default(true),
    spectators: z.boolean().default(true),
    refill: z.boolean().default(true),
  })
  .refine(
    (c) => c.small < c.big && c.big <= c.points,
    'Blinds must increase and fit within the starting balance.',
  );
export type Config = z.infer<typeof config>;

export const handNames = [
  'High Card',
  'One Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
  'Royal Flush',
];
export const handExamples = [
  'A♠ J♥ 8♦ 5♣ 2♠',
  'Q♠ Q♥ 9♦ 7♣ 2♠',
  'K♠ K♥ 8♦ 8♣ 2♠',
  '7♠ 7♥ 7♦ J♣ 2♠',
  '9♠ 8♥ 7♦ 6♣ 5♠',
  'K♠ J♠ 9♠ 6♠ 3♠',
  'A♠ A♥ A♦ 9♣ 9♠',
  '8♠ 8♥ 8♦ 8♣ A♠',
  '9♦ 8♦ 7♦ 6♦ 5♦',
  'A♥ K♥ Q♥ J♥ 10♥',
];

export function compareHands(a: number[], b: number[]) {
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

function five(cards: Card[]) {
  const values = cards
    .map((c) => ranks.indexOf(c.rank) + 2)
    .sort((a, b) => b - a);
  const unique = [...new Set(values)];
  const groups = unique
    .map((value) => ({
      value,
      count: values.filter((v) => v === value).length,
    }))
    .sort((a, b) => b.count - a.count || b.value - a.value);
  const ordered = groups.map((g) => g.value);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const straight =
    unique.length !== 5
      ? 0
      : unique[0] - unique[4] === 4
        ? unique[0]
        : unique.join(',') === '14,5,4,3,2'
          ? 5
          : 0;
  if (flush && straight) return [straight === 14 ? 9 : 8, straight];
  if (groups[0].count === 4) return [7, ...ordered];
  if (groups[0].count === 3 && groups[1].count === 2) return [6, ...ordered];
  if (flush) return [5, ...values];
  if (straight) return [4, straight];
  if (groups[0].count === 3) return [3, ...ordered];
  if (groups[1].count === 2) return [2, ...ordered];
  if (groups[0].count === 2) return [1, ...ordered];
  return [0, ...values];
}

export function evaluate(cards: Card[]) {
  if (cards.length < 5 || cards.length > 7)
    throw new RangeError('Poker evaluation requires five to seven cards.');
  let best: { key: number[]; cards: Card[]; category: string } | null = null;
  for (let a = 0; a < cards.length - 4; a++)
    for (let b = a + 1; b < cards.length - 3; b++)
      for (let c = b + 1; c < cards.length - 2; c++)
        for (let d = c + 1; d < cards.length - 1; d++)
          for (let e = d + 1; e < cards.length; e++) {
            const selected = [cards[a], cards[b], cards[c], cards[d], cards[e]];
            const key = five(selected);
            if (!best || compareHands(key, best.key) > 0)
              best = { key, cards: selected, category: handNames[key[0]] };
          }
  return best!;
}

export const ledger = z.object({
  pots: z.array(
    z.object({
      amount: z.number(),
      eligible: z.array(z.number()),
      winners: z.array(z.number()),
    }),
  ),
  awards: z.array(z.number()),
  refunds: z.array(z.number()),
});
export function splitPots(
  contributions: number[],
  live: number[],
  scores: Map<number, number[]>,
  dealer: number,
) {
  const pots: z.infer<typeof ledger>['pots'] = [];
  const awards = contributions.map(() => 0),
    refunds = contributions.map(() => 0);
  let previous = 0;
  for (const level of [...new Set(contributions)]
    .filter((v) => v > 0)
    .sort((a, b) => a - b)) {
    const funded = contributions.flatMap((v, i) => (v >= level ? [i] : []));
    const amount = (level - previous) * funded.length;
    previous = level;
    if (funded.length === 1) {
      refunds[funded[0]] += amount;
      continue;
    }
    const qualified = funded.filter((i) => live.includes(i));
    if (!qualified.length && pots.length)
      pots[pots.length - 1].amount += amount;
    else
      pots.push({
        amount,
        eligible: qualified.length ? qualified : live,
        winners: [],
      });
  }
  for (const pot of pots) {
    const ordered = pot.eligible
      .slice()
      .sort(
        (a, b) =>
          compareHands(scores.get(b) ?? [], scores.get(a) ?? []) ||
          ((a - dealer - 1 + contributions.length) % contributions.length) -
            ((b - dealer - 1 + contributions.length) % contributions.length),
      );
    pot.winners = ordered.filter(
      (i) =>
        compareHands(scores.get(i) ?? [], scores.get(ordered[0]) ?? []) === 0,
    );
    pot.winners.forEach(
      (i, j) =>
        (awards[i] +=
          Math.floor(pot.amount / pot.winners.length) +
          Number(j < pot.amount % pot.winners.length)),
    );
  }
  return { pots, awards, refunds };
}
