import { describe, expect, test } from 'vitest';
import { makeDeck } from '@/engines/card-engine/cards';
import { seededIndex } from '@/core/bots/random';
import { createPoker, type Action, type State } from '@/games/poker/definition';
import { decidePoker } from '@/games/poker/bot';
import {
  compareHands,
  config,
  evaluate,
  splitPots,
  type Card,
} from '@/games/poker/rules';

const deck = makeDeck().filter((c): c is Card => c.suit !== null);
const hand = (...faces: string[]) =>
  faces.map((f) =>
    deck.find((c) => c.rank === f.slice(0, -1) && c.suit[0] === f.at(-1))!,
  );
function table(count = 3, seed = 42, overrides = {}) {
  const players = Array.from({ length: count }, (_, i) => 'p' + i);
  const context = { actor: players[0], players, capacity: count };
  let time = 100;
  const game = createPoker({ index: seededIndex(seed), now: () => time });
  const initial = game.initial(config.parse(overrides), context);
  function apply(s: State, action: Action, actor = players[s.activeSeat ?? 0]) {
    const result = game.apply(s, action, { ...context, actor });
    expect(result).not.toBeNull();
    return result!;
  }
  function tick(s: State) {
    time = s.deadline ?? time;
    return apply(s, { type: 'tick' });
  }
  return { game, initial, context, apply, tick, players };
}

describe('Hold’em hand evaluation', () => {
  test.each([
    ['Royal Flush', 'As', 'Ks', 'Qs', 'Js', '10s'],
    ['Straight Flush', '9s', '8s', '7s', '6s', '5s'],
    ['Four of a Kind', 'As', 'Ah', 'Ad', 'Ac', 'Ks'],
    ['Full House', 'As', 'Ah', 'Ad', 'Kh', 'Ks'],
    ['Flush', 'As', 'Ks', 'Js', '7s', '5s'],
    ['Straight', '9s', '8s', '7d', '6s', '5s'],
    ['Three of a Kind', 'As', 'Ah', 'Ad', 'Ks', 'Qh'],
    ['Two Pair', 'As', 'Ah', 'Kd', 'Ks', 'Qh'],
    ['One Pair', 'As', 'Ah', 'Kd', 'Js', 'Qh'],
    ['High Card', 'As', '8h', 'Kd', 'Js', 'Qh'],
  ])('ranks %s', (category, ...cards) =>
    expect(evaluate(hand(...cards)).category).toBe(category),
  );
  test('wheel loses to Six high, board ties ignore suit, and two trips pick the highest full house', () => {
    expect(
      compareHands(
        evaluate(hand('6s', '5h', '4d', '3s', '2h')).key,
        evaluate(hand('As', '5s', '4d', '3s', '2h')).key,
      ),
    ).toBeGreaterThan(0);
    const board = hand('Ah', 'Kh', 'Qh', 'Jh', '10h');
    expect(
      compareHands(
        evaluate([...board, ...hand('4s', '9d')]).key,
        evaluate([...board, ...hand('2s', '9c')]).key,
      ),
    ).toBe(0);
    expect(
      evaluate(hand('As', 'Ah', 'Ad', 'Ks', 'Kh', 'Kd', '2h')).key,
    ).toEqual([6, 14, 13]);
    expect(evaluate(hand('As', 'Kh', '2s', '3d', '4h')).category).toBe(
      'High Card',
    );
    expect(
      compareHands(
        evaluate(hand('As', 'Ah', 'Kd', 'Js', 'Qh')).key,
        evaluate(hand('Ad', 'Ac', 'Kd', '10s', 'Qh')).key,
      ),
    ).toBeGreaterThan(0);
  });
  test('layers pots, awards odd points clockwise, and refunds unmatched excess', () => {
    const result = splitPots(
      [100, 300, 500, 500],
      [0, 1, 2, 3],
      new Map([
        [0, [3]],
        [1, [2]],
        [2, [1]],
        [3, [1]],
      ]),
      0,
    );
    expect(result.pots.map((p) => p.amount)).toEqual([400, 600, 400]);
    expect(result.awards).toEqual([400, 600, 200, 200]);
    expect(splitPots([2, 2, 8], [0, 1], new Map(), 0)).toMatchObject({
      awards: [3, 3, 0],
      refunds: [0, 0, 6],
    });
    expect(splitPots([1, 1, 1], [0, 1], new Map(), 0).awards).toEqual([
      1, 2, 0,
    ]);
  });
});

describe('Hold’em authoritative table', () => {
  test('heads-up dealer acts first before the flop and big blind first after it', () => {
    const { initial, apply, game, players } = table(2);
    expect(initial.small).toBe(initial.dealer);
    expect(initial.activeSeat).toBe(initial.dealer);
    const s = apply(initial, { type: 'call' });
    expect(s.activeSeat).toBe(s.big);
    expect(game.privateState(s, players[s.big]).legal).toMatchObject({
      check: true,
      raise: true,
      min: 20,
    });
    const flop = apply(s, { type: 'check' });
    expect(flop.activeSeat).toBe(initial.big);
    expect(flop.board).toHaveLength(3);
    expect(flop.burns).toHaveLength(1);
  });
  test('short all-ins accumulate and reopen rights only at the full increment', () => {
    const { initial, apply, game, players, context } = table(5);
    const order = Array.from(
      { length: 5 },
      (_, j) => (initial.activeSeat! + j) % 5,
    );
    const [first, second, third, fourth, fifth] = order;
    let s = apply(initial, { type: 'raise', to: 100 });
    s.seats[second]!.balance = 150 - s.seats[second]!.stage;
    s.seats[fourth]!.balance = 190 - s.seats[fourth]!.stage;
    s = apply(s, { type: 'all_in' });
    expect(s.increment).toBe(90);
    expect(game.privateState(s, players[third]).legal?.min).toBe(240);
    s = apply(s, { type: 'call' });
    s = apply(s, { type: 'all_in' });
    expect(s.required).toBe(190);
    s = apply(s, { type: 'call' }, players[fifth]);
    expect(game.privateState(s, players[first]).legal?.raise).toBe(true);
    s = apply(s, { type: 'call' });
    expect(game.privateState(s, players[third]).legal?.raise).toBe(false);
    expect(
      game.apply(
        s,
        { type: 'raise', to: 280 },
        { ...context, actor: players[third] },
      ),
    ).toBeNull();
  });
  test('a single short all-in does not reopen action and the last cover runs out the board', () => {
    const { initial, apply, game, players } = table(2);
    initial.seats[initial.big]!.balance = 15;
    let s = apply(initial, { type: 'raise', to: 20 });
    s = apply(s, { type: 'all_in' });
    expect(game.privateState(s, players[s.dealer]).legal).toMatchObject({
      due: 5,
      raise: false,
      allIn: false,
    });
    s = apply(s, { type: 'call' });
    expect(s.phase).toBe('result');
    expect(s.board).toHaveLength(5);
    expect(s.burns).toHaveLength(3);
    expect(s.history[0].reveals).toHaveLength(2);
  });
  test('fold refunds excess, hides both hands, and permits only the winner to show', () => {
    const { initial, apply, game, tick, players, context } = table(2);
    const actor = initial.activeSeat!;
    const winner = initial.big;
    const s = apply(initial, { type: 'fold' });
    expect(s.board).toEqual([]);
    expect(s.history[0].awards[winner]).toBe(10);
    expect(s.history[0].refunds[winner]).toBe(5);
    expect(s.history[0].reveals).toEqual([]);
    expect(
      game.apply(s, { type: 'reveal' }, { ...context, actor: players[actor] }),
    ).toBeNull();
    const shown = apply(s, { type: 'reveal' }, players[winner]);
    expect(shown.history[0].reveals[0].hole).toEqual(
      initial.seats[winner]!.hole,
    );
    expect(game.privateState(shown, 'spectator').hole).toEqual([]);
    expect(tick(shown).dealer).not.toBe(initial.dealer);
  });
  test('deadlines check or fold and preserve opponents’ hidden cards', () => {
    const { initial, apply, game, tick, players } = table(2);
    const call = apply(initial, { type: 'call' });
    const flop = tick(call);
    expect(flop.phase).toBe('flop');
    expect(flop.events.at(-1)?.action).toContain('Check');
    expect(tick(initial).history[0].showdown).toBe(false);
    for (const id of initial.seats[1]!.hole.map((c) => c.id)) {
      expect(JSON.stringify(game.publicState(initial))).not.toContain(id);
      expect(
        JSON.stringify(game.privateState(initial, players[0])),
      ).not.toContain(id);
    }
    expect(game.privateState(initial, 'spectator')).toMatchObject({
      hole: [],
      legal: null,
    });
  });
  test('sitting out and refills take effect between hands only', () => {
    const { initial, apply, tick, game, players, context } = table(2);
    expect(game.apply(initial, { type: 'sit', out: true }, context)).toBeNull();
    let s = apply(initial, { type: 'fold' });
    s.seats[0]!.balance = 0;
    const history = structuredClone(s.history);
    s = apply(s, { type: 'refill' }, players[0]);
    expect(s.seats[0]!.balance).toBe(1000);
    expect(s.history).toEqual(history);
    expect(game.apply(s, { type: 'refill' }, context)).toBeNull();
    s = apply(s, { type: 'sit', out: true }, players[0]);
    expect(tick(s).phase).toBe('waiting');
  });
  test.each([2, 5, 10])(
    'conserves integer points in legal bot play at %s seats',
    (count) => {
      const { game, initial, apply } = table(count);
      const index = seededIndex(count);
      let s = initial;
      for (let i = 0; i < 150 && s.phase !== 'result'; i++) {
        const actor = s.seats[s.activeSeat!]!.id;
        const a = decidePoker(
          game.publicState(s),
          game.privateState(s, actor),
          i % 3 === 0 ? 'hard' : 'easy',
          index,
        );
        expect(a).not.toBeNull();
        s = apply(s, a!, actor);
        const location = [
          ...s.deck,
          ...s.board,
          ...s.burns,
          ...s.seats.flatMap((p) => p?.hole ?? []),
        ];
        expect(location).toHaveLength(52);
        expect(new Set(location.map((c) => c.id)).size).toBe(52);
        expect(
          s.seats.reduce(
            (sum, p) => sum + (p?.balance ?? 0),
            game.publicState(s).pot,
          ),
        ).toBe(count * 1000);
      }
      expect(s.phase).toBe('result');
      expect(s.history[0].players.reduce((sum, p) => sum + p.net, 0)).toBe(0);
    },
  );
});
