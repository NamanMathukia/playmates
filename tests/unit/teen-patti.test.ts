import { describe, expect, test } from 'vitest';
import { seededIndex } from '@/core/bots/random';
import { makeDeck } from '@/engines/card-engine/cards';
import {
  createTeenPatti,
  type Action,
  type State,
} from '@/games/teen-patti/definition';
import { decideTeenPatti } from '@/games/teen-patti/bot';
import {
  boot,
  config,
  limit,
  modes,
  type Card,
} from '@/games/teen-patti/modes';
import {
  compare,
  evaluate,
  settleLedger,
  wildCards,
} from '@/games/teen-patti/rules';

const players = ['host', 'guest', 'third'];
const deck = makeDeck().filter((c): c is Card => c.suit !== null);
const hand = (...faces: string[]) =>
  faces.map((face) =>
    deck.find(
      (c) => c.rank === face.slice(0, -1) && c.suit[0] === face.at(-1),
    )!,
  );
const power = (...cards: string[]) => evaluate(0, hand(...cards), []);

function fixture(overrides: Partial<State['cfg']> = {}, seed = 17) {
  let now = 1000;
  const game = createTeenPatti({ index: seededIndex(seed), now: () => now });
  const context = { actor: players[0], players, host: players[0] };
  const initial = game.initial(config.parse(overrides), context);
  function apply(s: State, a: Action, actor = s.controllers[s.activeSeat]) {
    const next = game.apply(s, a, { ...context, actor });
    expect(next).not.toBeNull();
    return next!;
  }
  function tick(s: State) {
    now = s.deadline!;
    return apply(s, { type: 'tick' }, players[0]);
  }
  return { game, apply, tick, initial, context };
}

describe('Teen Patti hands', () => {
  test.each([
    ['Trail', 'As', 'Ah', 'Ad'],
    ['Pure Sequence', 'As', 'Ks', 'Qs'],
    ['Sequence', 'As', 'Kh', 'Qd'],
    ['Colour', 'As', 'Js', '8s'],
    ['Pair', 'As', 'Ah', '8d'],
    ['High Card', 'As', '2h', 'Kd'],
  ])('finds %s', (category, ...cards) => {
    expect(power(...cards).label).toBe(category);
  });
  test('ranks the sequence table and compares pair kickers and physical suits', () => {
    const ranks = [
      'AKQ',
      'A23',
      'KQJ',
      'QJT',
      'JT9',
      'T98',
      '987',
      '876',
      '765',
      '654',
      '543',
      '432',
    ];
    const evaluated = ranks.map((r) =>
      power(...[...r].map((v, i) => (v === 'T' ? '10' : v) + 'shd'[i])),
    );
    evaluated.forEach((v, i) => {
      expect(v.label).toBe('Sequence');
      if (i > 0)
        expect(compare(evaluated[i - 1].key, v.key)).toBeGreaterThan(0);
    });
    expect(
      compare(power('As', 'Ah', 'Kd').key, power('Ac', 'Ad', 'Qd').key),
    ).toBeGreaterThan(0);
    expect(
      compare(power('As', 'Kd', '8d').key, power('Ah', 'Kd', '8d').key),
    ).toBeGreaterThan(0);
  });
  test('uses exact virtual cards and natural hands beat equally ranked wild hands', () => {
    const wild = evaluate(1, hand('Qs', 'Qh', '8d'), hand('8c'));
    expect(wild.label).toBe('Trail');
    expect(new Set(wild.faces.map((c) => c.rank + c.suit)).size).toBe(3);
    expect(compare(power('Qs', 'Qh', 'Qd').key, wild.key)).toBeGreaterThan(0);
    expect(
      evaluate(2, hand('As', '4h', '7d'), []).faces.map((c) => c.rank),
    ).toEqual(['A', 'A', 'A']);
    expect(wildCards(3, hand('Qs', '4h', '4d'), [])).toEqual([
      false,
      true,
      true,
    ]);
    expect(wildCards(4, hand('Qs', 'Qh', '4d'), [])).toEqual([
      true,
      true,
      false,
    ]);
    expect(evaluate(9, hand('As', 'Ah', 'Ad', '5c'), []).label).toBe('Trail');
    expect(
      compare(
        evaluate(8, hand('7s', '4h', '2c'), []).key,
        evaluate(8, hand('As', 'Ah', 'Ad'), []).key,
      ),
    ).toBeGreaterThan(0);
  });
  test('settles layered pots, dead layers, split remainders and unmatched refunds', () => {
    const s = settleLedger(
      [1, 3, 3, 5],
      [0, 1, 2],
      new Map([
        [0, [3]],
        [1, [2]],
        [2, [2]],
      ]),
      0,
    );
    expect(s.winnings).toEqual([4, 3, 3, 0]);
    expect(s.refunds).toEqual([0, 0, 0, 2]);
    const dead = settleLedger([2, 4, 4], [0], new Map(), 0);
    expect(dead.winnings).toEqual([10, 0, 0]);
    const tied = settleLedger([1, 1, 1], [0, 1], new Map(), 0);
    expect(tied.winnings).toEqual([1, 2, 0]);
    const side = settleLedger(
      [1, 3, 3],
      [0, 1, 2],
      new Map([
        [0, [3]],
        [1, [2]],
        [2, [1]],
      ]),
      0,
    );
    expect(side.pots.map((p) => p.winners)).toEqual([[0], [1]]);
  });
});

describe('Teen Patti rounds', () => {
  test.each(modes.map((mode, i) => [mode.name, i] as const))(
    'plays %s with bounded restricted bots',
    (_, mode) => {
      const { game, tick, apply, initial } = fixture({ mode, rounds: 5 });
      const index = seededIndex(23);
      let s = initial;
      for (let i = 0; s.phase !== 'complete' && i < 1600; i++) {
        if (s.phase === 'play' || s.phase === 'sideshow') {
          const actor =
            s.controllers[s.phase === 'sideshow' ? s.response! : s.activeSeat];
          const bot = decideTeenPatti(
            game.publicState(s),
            game.privateState(s, actor),
            'medium',
            index,
          );
          expect(bot).not.toBeNull();
          s = apply(s, bot!, actor);
        } else s = tick(s);
        if (s.seats.length) {
          expect(s.seats.reduce((sum, p) => sum + p.balance, s.pot)).toBe(
            30000,
          );
          expect(s.pot).toBeLessThanOrEqual(15000);
          const located = [
            ...s.hands.flat(),
            ...s.stock,
            ...s.indicators,
            ...s.retired,
            ...(s.hidden ? [s.hidden] : []),
          ];
          expect(located).toHaveLength(52);
          expect(new Set(located.map((c) => c.id)).size).toBe(52);
        }
      }
      expect(s.phase).toBe('complete');
      expect(s.results).toHaveLength(5);
      expect(
        s.results.every((r) => r.net.reduce((sum, net) => sum + net, 0) === 0),
      ).toBe(true);
    },
  );
  test('starts blind, caps contributions and limits sideshow visibility', () => {
    const { game, tick, apply, initial, context } = fixture();
    let s = tick(initial);
    const i = s.activeSeat;
    const previous = (i + players.length - 1) % players.length;
    const by = (seat: number) => players[seat];
    const hidden = s.hands[i][0].id;
    expect(s.pot).toBe(300);
    expect(boot(5001)).toBe(51);
    expect(limit(5001, 3)).toBe(7501);
    expect(
      JSON.stringify([
        game.publicState(s),
        ...players.map((player) => game.privateState(s, player)),
      ]),
    ).not.toContain(hidden);
    expect(
      game.apply(s, { type: 'play', points: -1 }, { ...context, actor: by(i) }),
    ).toBeNull();
    expect(
      game.apply(
        s,
        { type: 'play', points: 100 },
        { ...context, actor: by(previous) },
      ),
    ).toBeNull();
    s = apply(s, { type: 'view' }, by(i));
    s = apply(s, { type: 'view' }, by(previous));
    expect(game.privateState(s, by(i)).hand[0].id).toBe(hidden);
    s = apply(s, { type: 'request_sideshow' });
    expect(game.privateState(s, by(previous)).respond).toBe(true);
    const pot = s.pot;
    s = tick(s);
    expect(s.pot).toBe(pot);
    expect(game.privateState(s, by(i)).request).toBe(false);
    s = apply(s, { type: 'play', points: 100 });
    s = apply(s, { type: 'view' });
    s = apply(s, { type: 'request_sideshow' });
    const outsider = players.find(
      (id) => id !== by(i) && id !== by(s.activeSeat),
    )!;
    s = apply(s, { type: 'respond', accept: true }, by(i));
    expect(s.pot).toBe(pot + 200);
    expect(game.privateState(s, outsider).comparison).toBeNull();
    expect(game.publicState(s).results).toEqual([]);
  });
  test('Cobra hides the viewer’s card, Zandu hides its indicator until everyone acts', () => {
    const cobra = fixture({ mode: 10 });
    const c = cobra.tick(cobra.initial);
    expect(cobra.game.privateState(c, players[0]).cobra[0]).toEqual([]);
    expect(cobra.game.privateState(c, players[0]).cobra[1]).toEqual(c.hands[1]);
    expect(cobra.game.privateState(c, players[0]).view).toBe(false);
    const zandu = fixture({ mode: 6 });
    let z = zandu.tick(zandu.initial);
    const hidden = z.hidden!.id;
    expect(JSON.stringify(zandu.game.publicState(z))).not.toContain(hidden);
    for (let i = 0; i < 3; i++)
      z = zandu.apply(z, { type: 'play', points: 100 });
    expect(z.indicators[0].id).toBe(hidden);
  });
  test('an early capped Show reveals Zandu before the comparison', () => {
    const { initial, tick, apply } = fixture({ mode: 6 });
    let s = tick(initial);
    const hidden = s.hidden!.id;
    s.minimum = 3000;
    for (const seat of s.seats) {
      seat.balance = 5100;
      seat.contribution = 4900;
    }
    s.pot = 14700;
    const active = s.activeSeat;
    s = apply(s, { type: 'play', points: 3000 });
    expect(s.phase).toBe('round_result');
    expect(s.indicators[0].id).toBe(hidden);
    expect(s.results[0].contributions[active]).toBe(5200);
    expect(s.minimum).toBe(3000);
    expect(s.results[0].net.reduce((sum, n) => sum + n, 0)).toBe(0);
  });
  test('one short all-in keeps its funded pot eligibility and play continues', () => {
    const { initial, tick, apply, game, context } = fixture();
    let s = tick(initial);
    const active = s.activeSeat;
    s.minimum = 500;
    s.seats[active].contribution = 9700;
    s.seats[active].balance = 300;
    s.pot = 9900;
    expect(
      game.apply(
        s,
        { type: 'play', points: 300 },
        { ...context, actor: players[active] },
      ),
    ).toBeNull();
    s = apply(s, { type: 'all_in' });
    expect(s.phase).toBe('play');
    expect(s.minimum).toBe(500);
    expect(s.seats[active]).toMatchObject({
      balance: 0,
      packed: false,
      contribution: 10000,
    });
    expect(s.activeSeat).not.toBe(active);
    expect(s.stats[active].allIns).toBe(1);
  });
  test('a permanent departure packs the seat and changes Revolving Joker indicators', () => {
    const { initial, tick, game, context } = fixture({ mode: 5 });
    const s = tick(initial);
    const before = s.indicators.map((c) => c.id);
    s.departures = [s.activeSeat];
    const next = game.apply(s, { type: 'tick' }, context)!;
    expect(next.seats[s.activeSeat].packed).toBe(true);
    expect(next.indicators.every((c) => !before.includes(c.id))).toBe(true);
    expect(next.departures).toEqual([]);
  });
  test('twenty rounds rotate dealers and host selection can fall back', () => {
    const { initial, apply, tick } = fixture({
      strategy: 2,
      rounds: 20,
      mode: 8,
    });
    let s = initial;
    for (let round = 1; round <= 20; round++) {
      expect(s.round).toBe(round);
      expect(s.dealer).toBe((initial.dealer + round - 1) % 3);
      expect(s.mode).toBe(round === 1 ? 8 : 0);
      s = tick(s);
      expect(s.seats.every((p) => p.balance === 9900)).toBe(true);
      s = tick(s);
      s = apply(s, { type: 'pack' });
      expect(s.phase).toBe('round_result');
      s = tick(s);
      if (round < 20)
        s =
          round === 1
            ? apply(s, { type: 'choose_mode', mode: 0 }, 'host')
            : tick(s);
    }
    expect(s.phase).toBe('complete');
    expect(s.results).toHaveLength(20);
    s = apply(s, { type: 'restart' }, 'host');
    expect(s.results).toEqual([]);
    expect(s.stats.every((row) => row.score === 0)).toBe(true);
  });
  test('random selection remains inside the configured pool', () => {
    const { initial, tick, apply } = fixture({
      strategy: 1,
      pool: (1 << 8) | (1 << 9),
      rounds: 5,
    });
    let s = initial;
    for (let i = 0; i < 5; i++) {
      expect([8, 9]).toContain(s.mode);
      s = tick(s);
      s = apply(s, { type: 'pack' });
      s = apply(s, { type: 'pack' });
      s = tick(s);
    }
    expect(s.phase).toBe('complete');
  });
});
