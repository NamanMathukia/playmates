import { describe, expect, test } from 'vitest';
import { seededIndex, shuffled } from '@/core/bots/random';
import type { Card, Rank, Suit } from '@/engines/card-engine/cards';
import { createRummy, type Action, type State } from '@/games/rummy/definition';
import { classify, handSolver, validateGroups } from '@/games/rummy/rules';
import { decideRummy } from '@/games/rummy/strategy';

const c = (rank: Rank, suit: Suit = 'hearts', deck = 0): Card => ({
  id: crypto.randomUUID(),
  rank,
  suit,
  deck,
});
const joker = (): Card => ({
  id: crypto.randomUUID(),
  rank: 'joker',
  suit: null,
  deck: 0,
});
const run = (suit: Suit, ...ranks: Rank[]) =>
  ranks.map((rank) => c(rank, suit));
const players = (n: number) => Array.from({ length: n }, (_, i) => 'seat-' + i);
let now = 0;
const game = createRummy({
  shuffle: (cards) => [...cards],
  index: () => 0,
  now: () => now,
});
function start(n = 2, rounds: State['settings']['rounds'] = 1) {
  now = 0;
  return game.initial({ rounds, seconds: 30 }, { players: players(n) });
}
const actor = (s: State) => s.controllers[s.activeSeat];
function apply(s: State, a: Action, id = actor(s)) {
  const next = game.apply(s, a, { actor: id, players: s.controllers });
  expect(next).not.toBeNull();
  return next!;
}
const reject = (s: State, a: Action, id = actor(s)) =>
  expect(game.apply(s, a, { actor: id, players: s.controllers })).toBeNull();
function conserve(s: State) {
  const cards = [...s.closed, ...s.discard, ...s.hands.flat()];
  expect(cards).toHaveLength(106);
  expect(new Set(cards.map((c) => c.id)).size).toBe(106);
}
const winningGroups = () => [
  run('hearts', 'A', '2', '3'),
  run('spades', 'Q', 'K', 'A'),
  run('diamonds', '5', '6', '7', '8'),
  [c('9'), c('9', 'clubs'), c('9', 'spades')],
];
const ids = (groups: Card[][]) => groups.map((group) => group.map((c) => c.id));

describe('Rummy rules', () => {
  test('supports both Ace intervals and natural use of a wild card, with no wraparound', () => {
    expect(classify(run('hearts', 'A', '2', '3'), '2')).toBe('pure');
    expect(classify(run('spades', 'Q', 'K', 'A'), 'K')).toBe('pure');
    expect(classify(run('hearts', 'K', 'A', '2'), '5')).toBeNull();
    expect(classify(run('hearts', 'Q', 'K', 'A', '2'), '5')).toBeNull();
    expect(classify([c('Q', 'clubs'), c('A', 'clubs'), joker()], '5')).toBe(
      'sequence',
    );
    expect(
      classify([c('Q', 'clubs'), c('A', 'spades'), joker()], '5'),
    ).toBeNull();
  });

  test('sets reject duplicate faces, oversized sets and all-joker groups', () => {
    expect(
      classify([c('7'), c('7', 'spades'), c('7', 'clubs'), joker()], '2'),
    ).toBe('set');
    expect(
      classify([c('7'), c('7', 'hearts', 1), c('7', 'clubs')], '2'),
    ).toBeNull();
    expect(
      classify(
        [
          c('7'),
          c('7', 'spades'),
          c('7', 'clubs'),
          c('7', 'diamonds'),
          joker(),
        ],
        '2',
      ),
    ).toBeNull();
    expect(classify([c('2'), c('2', 'clubs'), joker()], '2')).toBeNull();
    expect(classify([joker(), joker(), joker()], '2')).toBeNull();
  });

  test('validates the submitted arrangement and separately finds an exact winning arrangement', () => {
    const groups = winningGroups(),
      hand = groups.flat();
    expect(validateGroups(hand, ids(groups), 'K')).toMatchObject({
      valid: true,
      pure: 3,
      sequences: 3,
    });
    expect(handSolver(hand, 'K').solve()).toMatchObject({
      valid: true,
      points: 0,
    });
    expect(validateGroups(hand, [hand.map((c) => c.id)], 'K').valid).toBe(
      false,
    );
    expect(
      validateGroups(hand, [...ids(groups), [hand[0].id]], 'K').valid,
    ).toBe(false);
    const onlyOne = [
      run('clubs', '3', '4', '5'),
      [c('6'), c('6', 'clubs'), c('6', 'spades'), c('6', 'diamonds')],
      [c('8'), c('8', 'clubs'), c('8', 'spades')],
      [c('10'), c('10', 'clubs'), c('10', 'spades')],
    ];
    expect(validateGroups(onlyOne.flat(), ids(onlyOne), 'A')).toMatchObject({
      valid: false,
      complete: true,
      pure: 1,
      sequences: 1,
    });
    const noPure = [
      [c('3', 'clubs'), c('5', 'clubs'), joker()],
      [c('6', 'spades'), c('8', 'spades'), joker()],
      [c('9'), c('9', 'clubs'), c('9', 'spades')],
      [c('K'), c('K', 'clubs'), c('K', 'spades'), c('K', 'diamonds')],
    ];
    expect(validateGroups(noPure.flat(), ids(noPure), 'A')).toMatchObject({
      valid: false,
      complete: true,
      pure: 0,
      sequences: 2,
    });
  });

  test('uses exact non-overlapping scoring and caps unprotected points', () => {
    const cards = [
      ...run('hearts', '3', '4', '5', '6'),
      ...run('clubs', '8', '9', '10'),
      c('6', 'spades'),
      c('6', 'clubs'),
      c('K', 'diamonds'),
      c('A', 'clubs'),
      c('Q', 'diamonds'),
      c('K', 'spades'),
    ];
    const score = handSolver(cards, '2').solve();
    expect(score.points).toBe(40);
    expect(new Set(score.exempt).size).toBe(9);
    const only = [
      ...run('hearts', '3', '4', '5'),
      c('A'),
      c('A', 'clubs'),
      c('A', 'diamonds'),
    ];
    expect(handSolver(only, '2').solve().uncapped).toBe(30);
    const dead = Array.from({ length: 13 }, (_, i) =>
      c(i % 2 ? 'K' : 'A', 'clubs', i % 2),
    );
    expect(handSolver(dead, '2').solve().points).toBe(80);
  });
});

describe('Rummy game', () => {
  test.each([2, 3, 4, 5, 6])(
    'deals %i players and preserves private card identities',
    (n) => {
      const s = start(n);
      expect(s.hands.every((h) => h.length === 13)).toBe(true);
      expect(s.discard).toHaveLength(1);
      expect(s.closed).toHaveLength(105 - 13 * n);
      expect(s.wild).toBe('2');
      expect(s.activeSeat).toBe((s.dealer + 1) % n);
      expect(
        s.hands
          .flat()
          .concat(s.closed, s.discard)
          .filter((c) => c.rank === 'joker'),
      ).toHaveLength(2);
      conserve(s);
      const own = game.privateState(s, s.controllers[0]);
      const publicView = JSON.stringify(game.publicState(s));
      expect(own.hand).toEqual(s.hands[0]);
      for (const card of s.closed.concat(s.hands[1]))
        expect(publicView).not.toContain(card.id);
    },
  );

  test('enforces turn and draw order and protects an open-pile draw from discard', () => {
    let s = start();
    const first = actor(s);
    reject(s, { type: 'draw', source: 'closed' }, s.controllers[0]);
    reject(s, { type: 'discard', card: s.hands[1][0].id });
    const top = s.discard.at(-1)!;
    expect(game.publicState(s).canDrawOpen).toBe(true);
    s = apply(s, { type: 'draw', source: 'open' });
    expect(s.hands[1]).toHaveLength(14);
    reject(s, { type: 'draw', source: 'closed' });
    reject(s, { type: 'discard', card: top.id });
    reject(s, { type: 'declare', card: top.id, groups: [] });
    s = apply(s, { type: 'discard', card: s.hands[1][0].id });
    expect(actor(s)).not.toBe(first);
    conserve(s);

    const jokerTop = start();
    jokerTop.discard = [joker()];
    reject(
      { ...jokerTop, initialDiscard: false },
      { type: 'draw', source: 'open' },
    );
    expect(apply(jokerTop, { type: 'draw', source: 'open' }).phase).toBe(
      'discard',
    );
  });

  test('declares valid groups, penalizes invalid submissions and rejects foreign IDs', () => {
    let s = start(3);
    const groups = winningGroups(),
      discard = c('K', 'diamonds');
    s.hands[s.activeSeat] = [...groups.flat(), discard];
    s.phase = 'discard';
    const winner = s.activeSeat;
    reject(s, {
      type: 'declare',
      card: discard.id,
      groups: [[s.hands[0][0].id]],
    });
    const wrong = apply(s, { type: 'declare', card: discard.id, groups: [] });
    expect(wrong.statuses[winner]).toBe('invalid');
    expect(wrong.phase).toBe('draw');
    expect(game.publicState(wrong).result).toBeNull();
    expect(game.privateState(wrong, s.controllers[winner]).invalid?.valid).toBe(
      false,
    );
    s = apply(s, { type: 'declare', card: discard.id, groups: ids(groups) });
    expect(s.phase).toBe('complete');
    expect(s.results[0].winner).toBe(winner);
    expect(s.totals[winner]).toBe(0);
    expect(s.stats[winner].valid).toBe(1);
    reject(s, { type: 'drop' });
    const final = apply(
      wrong,
      { type: 'drop' },
      s.controllers[(winner + 1) % 3],
    );
    expect(final.totals[winner]).toBe(80);
  });

  test('drops before and after drawing, keeps cards, and rotates the dealer after all votes', () => {
    let s = start(3, 3);
    const dealer = s.dealer;
    const left = s.controllers[0],
      middle = actor(s);
    s = apply(s, { type: 'drop' }, left);
    s = apply(s, { type: 'draw', source: 'closed' }, middle);
    s = apply(s, { type: 'drop' }, middle);
    expect(s.phase).toBe('vote');
    expect(s.totals).toEqual([20, 40, 0]);
    expect(s.results[0].winner).toBe(2);
    expect(s.stats[0].first).toBe(1);
    expect(s.stats[1].middle).toBe(1);
    conserve(s);
    reject(s, { type: 'end_game' });
    for (const id of s.controllers)
      s = apply(s, { type: 'continue_round' }, id);
    expect(s.round).toBe(2);
    expect(s.dealer).toBe((dealer + 1) % 3);
    expect(s.totals).toEqual([20, 40, 0]);
    conserve(s);
  });

  test('recycles the closed deck and settles a stalemate without artificially awarding a win', () => {
    let s = start(2);
    s.discard.push(...s.closed);
    s.closed = [];
    const top = s.discard.at(-1);
    s = apply(s, { type: 'draw', source: 'closed' });
    expect(s.discard).toEqual([top]);
    expect(s.closed).toHaveLength(78);
    conserve(s);
    const empty = { ...start(), closed: [], discard: [c('4')] };
    const stalled = apply(empty, { type: 'draw', source: 'closed' });
    expect(stalled.results[0].winner).toBeNull();
    expect(stalled.results[0].seats.every((p) => p.penalty <= 80)).toBe(true);
    expect(stalled.phase).toBe('complete');
  });

  test('timeouts require an expired persisted deadline and discard a legal card', () => {
    let s = start(2);
    reject(s, { type: 'timeout' }, s.controllers[0]);
    now = s.deadline!;
    reject(s, { type: 'draw', source: 'open' });
    s = apply(s, { type: 'timeout' }, s.controllers[0]);
    expect(s.phase).toBe('discard');
    const picked = s.hands[s.activeSeat].at(-1)!;
    s.protectedId = picked.id;
    now = s.deadline!;
    s = game.state.parse(JSON.parse(JSON.stringify(s)));
    s = apply(s, { type: 'timeout' }, s.controllers[0]);
    expect(s.phase).toBe('draw');
    expect(s.discard.at(-1)?.id).not.toBe(picked.id);
    conserve(s);
  });

  test('unlimited matches can finish on decline with tied winners', () => {
    let s = start(2, 0);
    s = apply(s, { type: 'drop' }, s.controllers[0]);
    s = apply(s, { type: 'end_game' });
    expect(game.publicState(s).winners).toEqual([1]);
    expect(game.result(s)?.winners).toEqual([s.controllers[1]]);
    expect(game.publicState({ ...s, totals: [20, 20] }).winners).toEqual([
      0, 1,
    ]);
  });

  test('bot immediately declares a valid hand and never discards the protected draw', () => {
    const s = start(2);
    const groups = winningGroups();
    const disposable = c('J', 'clubs'),
      open = c('K', 'diamonds');
    s.phase = 'discard';
    s.hands[s.activeSeat] = [...groups.flat(), disposable];
    s.protectedId = open.id;
    const view = game.privateState(s, actor(s));
    const action = decideRummy(game.publicState(s), view, 'hard');
    expect(action?.type).toBe('declare');
    expect(apply(s, action!).results[0].winner).toBe(s.activeSeat);
    s.protectedId = disposable.id;
    expect(
      decideRummy(game.publicState(s), game.privateState(s, actor(s)), 'hard'),
    ).not.toMatchObject({ card: disposable.id });
  });

  test.each([2, 4, 6])(
    'seeded %i-player bot games finish while conserving physical cards',
    (n) => {
      const index = seededIndex(n * 23);
      const g = createRummy({
        shuffle: (cards) => shuffled(cards, index),
        index,
        now: () => 0,
      });
      let s = g.initial({ rounds: 1, seconds: 30 }, { players: players(n) });
      for (let step = 0; step < 600 && s.phase !== 'complete'; step++) {
        const id = actor(s);
        const action = decideRummy(
          g.publicState(s),
          g.privateState(s, id),
          'medium',
        );
        expect(action).not.toBeNull();
        const next = g.apply(s, action!, { actor: id, players: s.controllers });
        expect(next).not.toBeNull();
        s = next!;
        conserve(s);
      }
      expect(s.phase).toBe('complete');
      expect(s.results).toHaveLength(1);
    },
    45_000,
  );
});
