import { ranks, suits } from '@/engines/card-engine/cards';
import type { Card } from './modes';

const faces = ranks.flatMap((rank) => suits.map((suit) => ({ rank, suit })));
type Face = (typeof faces)[number];
const sequences = [
  [2, 1, 0],
  [3, 2, 1],
  [4, 3, 2],
  [5, 4, 3],
  [6, 5, 4],
  [7, 6, 5],
  [8, 7, 6],
  [9, 8, 7],
  [10, 9, 8],
  [11, 10, 9],
  [12, 1, 0],
  [12, 11, 10],
];
export const categories = [
  'High Card',
  'Pair',
  'Colour',
  'Sequence',
  'Pure Sequence',
  'Trail',
];

export const compare = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
};

export function wildCards(mode: number, hand: Card[], indicators: Card[]) {
  const values = hand.map((c) => ranks.indexOf(c.rank));
  const personal = mode === 3 ? Math.min(...values) : Math.max(...values);
  return hand.map((c, i) =>
    mode === 2
      ? ['A', 'K', '4', '7'].includes(c.rank)
      : mode === 3 || mode === 4
        ? values[i] === personal
        : [1, 5, 6, 7].includes(mode) &&
          indicators.some((x) => x.rank === c.rank),
  );
}
function evaluateHand(mode: number, hand: Card[], indicators: Card[]) {
  if (mode === 10)
    return {
      key: [ranks.indexOf(hand[0].rank), suits.indexOf(hand[0].suit)],
      label: 'Single card',
      cards: hand,
      faces: hand.map(({ rank, suit }) => ({ rank, suit })),
    };
  const wild = wildCards(mode, hand, indicators);
  let best:
    { key: number[]; label: string; cards: Card[]; faces: Face[] } | undefined;
  for (const omitted of hand.length === 4 ? [0, 1, 2, 3] : [-1]) {
    const cards = hand.filter((_, i) => i !== omitted);
    const jokers = wild.filter((_, i) => i !== omitted);
    const values: Face[] = [...cards];
    const count = jokers.filter(Boolean).length;
    function visit(i: number) {
      if (i < 3) {
        if (!jokers[i]) return visit(i + 1);
        for (const face of count === 3 ? faces.slice(-4) : faces) {
          if (
            values.some(
              (v, j) =>
                j !== i &&
                (j < i || !jokers[j]) &&
                v.rank === face.rank &&
                v.suit === face.suit,
            )
          )
            continue;
          values[i] = face;
          visit(i + 1);
        }
        return;
      }
      const rank = values.map((v) => ranks.indexOf(v.rank));
      const physical = cards.map((c) => suits.indexOf(c.suit));
      const order = [0, 1, 2].sort(
        (a, b) => rank[b] - rank[a] || physical[b] - physical[a],
      );
      const sorted = order.map((j) => rank[j]);
      const sequence = sequences.findIndex((s) => compare(s, sorted) === 0);
      const flush = values.every((v) => v.suit === values[0].suit);
      const pair =
        sorted[0] === sorted[1]
          ? sorted[0]
          : sorted[1] === sorted[2]
            ? sorted[1]
            : -1;
      const kind =
        sorted[0] === sorted[2]
          ? 5
          : sequence >= 0
            ? flush
              ? 4
              : 3
            : flush
              ? 2
              : pair >= 0
                ? 1
                : 0;
      if (kind === 1)
        order.sort(
          (a, b) => Number(rank[b] === pair) - Number(rank[a] === pair),
        );
      if (sequence === 10) order.splice(1, 2, order[2], order[1]);
      const strength =
        kind === 5
          ? [sorted[0]]
          : sequence >= 0
            ? [sequence]
            : order.map((j) => rank[j]);
      const key = [kind, ...strength]
        .map((x) => (mode === 8 ? -x : x))
        .concat(
          -count,
          order.map((j) => physical[j]),
        );
      if (!best || compare(key, best.key) > 0)
        best = {
          key,
          label: categories[kind],
          cards: order.map((j) => cards[j]),
          faces: order.map((j) => values[j]),
        };
    }
    visit(0);
  }
  return best!;
}

const evaluations = new Map<string, ReturnType<typeof evaluateHand>>();

export function evaluate(mode: number, hand: Card[], indicators: Card[]) {
  const key = JSON.stringify([
    mode,
    hand.map((c) => [c.id, c.rank, c.suit]),
    indicators.map((c) => c.rank),
  ]);
  const cached = evaluations.get(key);
  if (cached) return cached;
  const result = evaluateHand(mode, hand, indicators);
  if (evaluations.size >= 256)
    evaluations.delete(evaluations.keys().next().value!);
  evaluations.set(key, result);
  return result;
}

export function settleLedger(
  contributions: number[],
  eligible: number[],
  strength: Map<number, number[]>,
  dealer: number,
) {
  const winnings = contributions.map(() => 0);
  const refunds = contributions.map(() => 0);
  const pots: { amount: number; candidates: number[]; winners: number[] }[] =
    [];
  let previous = 0;
  for (const level of [...new Set(contributions)]
    .filter((v) => v > 0)
    .sort((a, b) => a - b)) {
    const funded = contributions.flatMap((v, i) => (v >= level ? [i] : []));
    const amount = (level - previous) * funded.length;
    previous = level;
    if (funded.length === 1) refunds[funded[0]] += amount;
    else {
      const candidates = funded.filter((i) => eligible.includes(i));
      if (!candidates.length && pots.length)
        pots[pots.length - 1].amount += amount;
      else
        pots.push({
          amount,
          candidates:
            eligible.length === 1 || !candidates.length ? eligible : candidates,
          winners: [],
        });
    }
  }
  for (const pot of pots) {
    const candidates = [...pot.candidates].sort(
      (a, b) =>
        compare(strength.get(b) ?? [], strength.get(a) ?? []) ||
        ((a - dealer - 1 + contributions.length) % contributions.length) -
          ((b - dealer - 1 + contributions.length) % contributions.length),
    );
    pot.winners = candidates.filter(
      (i) =>
        compare(strength.get(i) ?? [], strength.get(candidates[0]) ?? []) === 0,
    );
    pot.winners.forEach(
      (i, j) =>
        (winnings[i] +=
          Math.floor(pot.amount / pot.winners.length) +
          Number(j < pot.amount % pot.winners.length)),
    );
  }
  return { winnings, refunds, pots };
}
