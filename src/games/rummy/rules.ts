import { ranks, type Card, type Rank } from '@/engines/card-engine/cards';

const low: Rank[] = ['A', ...ranks.slice(0, -1)];
const high: readonly Rank[] = ranks;
export type Meld = 'pure' | 'sequence' | 'set';
export const isJoker = (card: Card, wild: Rank) =>
  card.rank === 'joker' || card.rank === wild;
export const penalty = (card: Card, wild: Rank) =>
  isJoker(card, wild) ? 0 : Math.min(10, ranks.indexOf(card.rank as Rank) + 2);

export function classify(cards: readonly Card[], wild: Rank): Meld | null {
  if (cards.length < 3 || cards.length > 13) return null;
  const natural = cards.filter((c) => !isJoker(c, wild));

  const interval = (faces: readonly Card[]) => {
    if (
      !faces.length ||
      faces.some((c) => c.suit !== faces[0].suit || c.rank === 'joker') ||
      new Set(faces.map((c) => c.rank)).size !== faces.length
    )
      return false;
    return [low, high].some((order) => {
      let min = 13,
        max = -1;
      for (const c of faces) {
        const index = order.indexOf(c.rank as Rank);
        min = Math.min(min, index);
        max = Math.max(max, index);
      }
      return max - min < cards.length;
    });
  };
  if (cards.every((c) => c.rank !== 'joker') && interval(cards)) return 'pure';
  // A natural wild card can retain its face when the other cards supply substitutes.
  if (interval(natural)) return 'sequence';
  const setFaces = natural;
  if (
    cards.length <= 4 &&
    setFaces.length &&
    setFaces.every((c) => c.rank === setFaces[0].rank) &&
    new Set(setFaces.map((c) => c.suit)).size === setFaces.length
  )
    return 'set';
  return null;
}

export function validateGroups(
  hand: readonly Card[],
  groups: string[][],
  wild: Rank,
) {
  const cards = new Map(hand.map((c) => [c.id, c]));
  const used = new Set<string>();
  let sequences = 0,
    pure = 0;
  const classified = groups.map((ids) => {
    const members = ids.flatMap((id) => {
      const c = cards.get(id);
      if (!c || used.has(id)) return [];
      used.add(id);
      return [c];
    });
    const kind = members.length === ids.length ? classify(members, wild) : null;
    if (kind === 'pure') pure++;
    if (kind === 'pure' || kind === 'sequence') sequences++;
    return { ids, kind };
  });
  const complete =
    hand.length === 13 &&
    used.size === 13 &&
    classified.every((g) => g.kind !== null);
  return {
    groups: classified,
    pure,
    sequences,
    complete,
    valid: complete && pure >= 1 && sequences >= 2,
  };
}

type Plan = { points: number; covered: number; groups: number[] };
type Candidate = { mask: number; points: number; count: number; kind: Meld };
const empty: Plan = { points: 0, covered: 0, groups: [] };
const better = (a: Plan, b: Plan | undefined) =>
  !b || a.points > b.points || (a.points === b.points && a.covered > b.covered);
const bitIndex = (mask: number) => 31 - Math.clz32(mask & -mask);

export function handSolver(hand: readonly Card[], wild: Rank) {
  if (hand.length > 14) throw new RangeError('Rummy solves at most 14 cards');
  const full = (1 << hand.length) - 1;
  const points = hand.map((c) => penalty(c, wild));
  const byLowest = Array.from({ length: hand.length }, () => [] as Candidate[]);
  const pure: Candidate[] = [];
  for (let mask = 1; mask <= full; mask++) {
    if ((mask & (mask - 1)) === 0) continue;
    const subset: Card[] = [];
    let value = 0;
    for (let bits = mask; bits; bits &= bits - 1) {
      const i = bitIndex(bits);
      subset.push(hand[i]);
      value += points[i];
    }
    if (subset.length < 3) continue;
    const kind = classify(subset, wild);
    if (!kind) continue;
    const entry = { mask, points: value, count: subset.length, kind };
    byLowest[bitIndex(mask)].push(entry);
    if (kind === 'pure') pure.push(entry);
  }
  // Six buckets capture (0,1,2+) sequences and whether one of them is pure.
  const memo = new Map<number, (Plan | undefined)[]>([[0, [empty]]]);
  function search(mask: number): (Plan | undefined)[] {
    const found = memo.get(mask);
    if (found) return found;
    const lowest = bitIndex(mask);
    const best = [...search(mask & (mask - 1))];
    for (const g of byLowest[lowest]) {
      if ((mask & g.mask) !== g.mask) continue;
      for (const [key, base] of search(mask ^ g.mask).entries()) {
        if (!base) continue;
        const sequences = Math.min(2, (key >> 1) + (g.kind === 'set' ? 0 : 1));
        const count = (sequences << 1) | (key & 1 || g.kind === 'pure' ? 1 : 0);
        const next = {
          points: base.points + g.points,
          covered: base.covered + g.count,
          groups: [g.mask, ...base.groups],
        };
        if (better(next, best[count])) best[count] = next;
      }
    }
    memo.set(mask, best);
    return best;
  }
  return {
    solve(excluded?: string) {
      const index = hand.findIndex((c) => c.id === excluded);
      const mask = index < 0 ? full : full ^ (1 << index);
      const arrangements = search(mask);
      const qualified = arrangements[5];
      const pureOnly = pure
        .filter((g) => (g.mask & mask) === g.mask)
        .reduce<Candidate | undefined>(
          (max, g) => (!max || g.points > max.points ? g : max),
          undefined,
        );
      const saved = qualified?.points ?? pureOnly?.points ?? 0;
      const fallback = arrangements.reduce<Plan>(
        (max, plan) => (plan && better(plan, max) ? plan : max),
        empty,
      );
      const groups = (qualified ?? fallback).groups.map((group) =>
        hand.filter((_, i) => (group & (1 << i)) !== 0).map((c) => c.id),
      );
      const total = points.reduce(
        (sum, p, i) => sum + (mask & (1 << i) ? p : 0),
        0,
      );
      const coverage = qualified?.covered ?? 0;
      return {
        groups,
        points: Math.min(80, total - saved),
        uncapped: total - saved,
        valid: coverage === 13 && hand.length - (index < 0 ? 0 : 1) === 13,
        coverage,
        exempt: qualified
          ? groups.flat()
          : pureOnly
            ? hand
                .filter((_, i) => (pureOnly.mask & (1 << i)) !== 0)
                .map((c) => c.id)
            : [],
      };
    },
  };
}
