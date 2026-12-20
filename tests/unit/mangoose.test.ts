import { describe, expect, test } from 'vitest';
import { seededIndex, shuffled } from '@/core/bots/random';
import {
  createMangoose,
  introMs,
  type Action,
  type State,
} from '@/games/mangoose/definition';
import { decideMangoose, observeMangoose } from '@/games/mangoose/bot';
import {
  destinations,
  openingStrength,
  type Card,
} from '@/games/mangoose/rules';

const players = (n: number) =>
  Array.from({ length: n }, (_, i) => 'player-' + i);
let now = 0;
const game = createMangoose({
  shuffle: (items) => [...items],
  index: (length) => length - 1,
  now: () => now,
});
const card = (rank: Card['rank'], suit: Card['suit'] = 'hearts'): Card => ({
  id: crypto.randomUUID(),
  rank,
  suit,
});
function apply(s: State, action: Action, seat = s.activeSeat) {
  const next = game.apply(s, action, {
    actor: s.controllers[seat],
    players: s.controllers,
  });
  expect(next).not.toBeNull();
  return next!;
}
const reject = (s: State, action: Action, seat = s.activeSeat) =>
  expect(
    game.apply(s, action, {
      actor: s.controllers[seat],
      players: s.controllers,
    }),
  ).toBeNull();
function layout(n = 3) {
  now = 0;
  const s = game.initial({}, { players: players(n) });
  now = introMs;
  return { ...apply(s, { type: 'advance_intro' }), activeSeat: 0 };
}
const transfer = (to: number, source: 'played' | 'revealed' = 'revealed') => ({
  type: 'transfer_card' as const,
  to,
  source,
});
const goCenter = (
  suit: Card['suit'],
  source: 'played' | 'revealed' = 'revealed',
) => ({ type: 'place_central' as const, suit, source });
const call = (s: State, seat: number) =>
  apply(s, { type: 'call_mangoose', window: s.window!.id }, seat);
function conserve(s: State) {
  const cards = [
    ...s.hidden.flat(),
    ...s.played.flat(),
    ...Object.values(s.center).flat(),
    ...(s.revealed ? [s.revealed] : []),
  ];
  expect(cards).toHaveLength(52);
  expect(new Set(cards.map((x) => x.id)).size).toBe(52);
}

describe('Mangoose', () => {
  test.each([
    [2, [26, 26]],
    [3, [17, 17, 18]],
    [4, [13, 13, 13, 13]],
  ] as const)(
    'deals the full deck with %i seats and keeps opening cards in place',
    (n, sizes) => {
      now = 0;
      const s = game.initial({}, { players: players(n) });
      expect(s.hidden.map((p) => p.length)).toEqual(sizes);
      const opening = game.publicState(s).opening;
      expect(opening).toEqual(s.hidden.map((p) => p.at(-1)));
      expect(s.starter).toBe(
        opening.indexOf(
          [...opening].sort(
            (a, b) => openingStrength(b) - openingStrength(a),
          )[0],
        ),
      );
      reject(s, { type: 'advance_intro' });
      now = introMs;
      const live = apply(s, { type: 'advance_intro' }, (s.starter + 1) % n);
      expect(live.hidden).toEqual(s.hidden);
      expect(game.publicState(live).opening).toEqual([]);
      const payload = JSON.stringify(game.publicState(live));
      for (const card of s.hidden.flat())
        expect(payload).not.toContain(card.id);
      expect(payload).not.toMatch(
        /hiddenCount|playedCount|observations|payments/,
      );
      conserve(live);
    },
  );

  test('uses ace high for starting and spades above hearts above diamonds above clubs', () => {
    expect(openingStrength(card('A', 'clubs'))).toBeGreaterThan(
      openingStrength(card('K', 'spades')),
    );
    expect(
      ['clubs', 'diamonds', 'hearts', 'spades'].map((x) =>
        openingStrength(card('A', x as Card['suit'])),
      ),
    ).toEqual([48, 49, 50, 51]);
  });

  test('builds matching-suit centers in exact order and keeps a continuous turn', () => {
    let s = layout();
    s.hidden[0] = [card('A'), card('2'), card('K', 'spades'), card('4')];
    s = apply(s, { type: 'reveal_card' });
    reject(s, { type: 'reveal_card' });
    reject(s, goCenter('clubs'));
    reject(s, transfer(1));
    s = apply(s, goCenter('hearts'));
    expect(s.activeSeat).toBe(0);
    s = apply(s, { type: 'reveal_card' });
    s = apply(s, goCenter('hearts'));
    expect(s.center.hearts.map((p) => p.rank)).toEqual(['A', '2']);
    expect(s.activeSeat).toBe(0);
    expect(s.stats[0].longest).toBe(2);
    s = apply(s, { type: 'reveal_card' });
    reject(s, goCenter('spades'));
    s.center.spades = [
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
    ].map((r) => card(r as Card['rank'], 'spades'));
    s = apply(s, goCenter('spades'));
    expect(s.center.spades.at(-1)?.rank).toBe('K');
    s = apply(s, { type: 'reveal_card' });
    reject(s, goCenter('hearts'));
    reject(s, goCenter('spades'));
    s = apply(s, { type: 'place_own' });
    expect(s.activeSeat).toBe(1);
    expect(s.stats[0].longest).toBe(4);
    expect(game.action.safeParse({ type: 'pass' }).success).toBe(false);
    expect(game.action.safeParse({ type: 'end_turn' }).success).toBe(false);
  });

  test('permits either legal destination and cross-suit ascending transfers to multiple opponents', () => {
    let s = layout(4);
    s.center.hearts = [card('9')];
    s.played[1] = [card('9', 'spades')];
    s.played[2] = [card('9', 'clubs')];
    s.played[3] = [];
    const ten = card('10');
    s.hidden[0] = [
      ten,
      card('J', 'clubs'),
      card('Q', 'diamonds'),
      card('K', 'spades'),
      card('8'),
    ];
    s = apply(s, { type: 'reveal_card' });
    expect(
      destinations(
        ten,
        game.publicState(s).center,
        game.publicState(s).played,
        0,
      ),
    ).toEqual({ central: true, opponents: [1, 2] });
    expect(apply(s, goCenter('hearts')).center.hearts.at(-1)).toEqual(ten);
    reject(s, transfer(3));
    for (let i = 0; i < 4; i++) {
      s = apply(s, transfer(1));
      expect(s.activeSeat).toBe(0);
      if (i < 3) s = apply(s, { type: 'reveal_card' });
    }
    expect(s.played[1].map((c) => c.rank)).toEqual(['9', '10', 'J', 'Q', 'K']);
    s = apply(s, { type: 'reveal_card' });
    reject(s, transfer(1));
    reject(s, transfer(2));
    expect(s.stats[0].sent).toBe(4);
    expect(s.stats[1].received).toBe(4);
  });

  test('records played-pile priority misses without erasing them after an eligible move', () => {
    let s = layout();
    s.played[0] = [card('J', 'clubs'), card('10', 'diamonds')];
    s.played[1] = [card('9', 'spades')];
    s.hidden[0] = [card('A', 'clubs'), card('4')];
    const clean = apply(s, transfer(1, 'played'));
    expect(apply(clean, transfer(1, 'played')).played[1].at(-1)?.rank).toBe(
      'J',
    );
    s = apply(s, { type: 'reveal_card' });
    const window = s.window!.id;
    s = apply(s, goCenter('clubs'));
    expect(s.window?.id).toBe(window);
    expect(game.publicState(s).window).toEqual({ id: window, seat: 0 });
    expect(JSON.stringify(game.publicState(s))).not.toContain('missedBy');
    s = call(s, 2);
    expect(s.lastCall).toMatchObject({ correct: true, penalized: 0 });
    expect(s.activeSeat).toBe(0);
    expect(s.played[0].at(-1)?.rank).toBe('10');
    reject(s, { type: 'call_mangoose', window }, 1);
  });

  test('detects missed Aces and transfers after a turn, rejects a late call, and preserves an already revealed card', () => {
    let s = layout();
    s.hidden[0] = [card('A')];
    s = apply(s, { type: 'reveal_card' });
    s = apply(s, { type: 'place_own' });
    const oldWindow = s.window!.id;
    expect(s.activeSeat).toBe(1);
    const after = call(s, 1);
    expect(after.lastCall).toMatchObject({ correct: true, penalized: 0 });
    expect(after.activeSeat).toBe(1);
    const newTurn = apply(s, { type: 'reveal_card' });
    reject(newTurn, { type: 'call_mangoose', window: oldWindow }, 2);

    s = layout();
    const ten = card('10');
    s.hidden[0] = [ten];
    s.played[1] = [card('9')];
    s = apply(s, { type: 'reveal_card' });
    const wrong = call(s, 2);
    expect(wrong.lastCall).toMatchObject({ correct: false, penalized: 2 });
    expect(wrong.revealed).toEqual(ten);
    expect(wrong.activeSeat).toBe(0);
    s = apply(s, { type: 'place_own' });
    expect(call(s, 1).lastCall).toMatchObject({ correct: true });
  });

  test('locks the played pile while still allowing a call for skipping a compulsory move', () => {
    let s = layout();
    s.played[0] = [card('10', 'clubs')];
    s.played[1] = [card('9')];
    s.revealed = card('4');
    reject(s, transfer(1, 'played'));
    expect(
      decideMangoose(
        game.publicState(s),
        game.privateState(s, s.controllers[0]),
        'hard',
      ),
    ).toEqual({ type: 'place_own' });
    s = apply(s, { type: 'place_own' });
    expect(call(s, 1).lastCall).toMatchObject({ correct: true, penalized: 0 });
  });

  test('flips in physical order, allows transfers before the flip, and does not advance the turn', () => {
    let s = layout();
    const bottom = card('2'),
      middle = card('8'),
      top = card('9');
    s.hidden[1] = [];
    s.played[1] = [bottom, middle, top];
    s.revealed = card('10', 'clubs');
    s = apply(s, transfer(1));
    expect(s.hidden[1]).toEqual([]);
    const changed = [...s.played[1]];
    expect(changed.map((c) => c.rank)).toEqual(['2', '8', '9', '10']);
    reject(s, { type: 'reveal_card' }, 1);
    s = { ...s, activeSeat: 1 };
    s = apply(s, { type: 'reveal_card' });
    expect(s.revealed).toEqual(bottom);
    expect(s.hidden[1]).toEqual(changed.slice(1));
    expect(s.played[1]).toEqual([]);
    expect(s.notice?.type).toBe('recycle');
    expect(s.activeSeat).toBe(1);
  });

  test('penalties pay clockwise from the bottom, keep revealed cards and can yield joint winners', () => {
    let s = layout(4);
    const hiddenBottom = card('2', 'clubs'),
      playedBottom = card('4', 'clubs'),
      last = card('6', 'clubs');
    s.hidden[1] = [card('K'), hiddenBottom];
    s.hidden[2] = [];
    s.played[2] = [playedBottom];
    s.hidden[3] = [last];
    s.revealed = card('A', 'spades');
    s = apply(s, { type: 'place_own' });
    const prior = [...s.hidden[0]];
    reject(s, { type: 'call_mangoose', window: s.window!.id }, 0);
    s = call(s, 1);
    expect(s.hidden[0]).toEqual([...prior, hiddenBottom, playedBottom, last]);
    expect(s.played[2]).toEqual([]);
    expect(s.phase).toBe('vote');
    expect(s.rounds.at(-1)?.winners).toEqual([2, 3]);
    const privateView = game.privateState(s, s.controllers[0]);
    expect(privateView.payment?.cards).toEqual([
      hiddenBottom,
      playedBottom,
      last,
    ]);
    expect(game.privateState(s, s.controllers[1]).payment).toBeNull();
    for (const c of [hiddenBottom, playedBottom, last])
      expect(JSON.stringify(game.publicState(s))).not.toContain(c.id);
    reject(
      s,
      { type: 'call_mangoose', window: privateView.payment!.window },
      2,
    );
  });

  test('empty hidden stack is not victory until the pending reveal and played pile are gone', () => {
    let s = layout();
    s.hidden[0] = [card('A')];
    s.played[0] = [card('10')];
    s.played[1] = [card('9')];
    s = apply(s, { type: 'reveal_card' });
    expect(s.phase).toBe('play');
    reject(s, transfer(1, 'played'));
    s = apply(s, goCenter('hearts'));
    expect(s.phase).toBe('play');
    s = apply(s, transfer(1, 'played'));
    expect(s.phase).toBe('vote');
    expect(s.rounds[0].winners).toEqual([0]);
    let next = apply(s, { type: 'continue_round' }, 0);
    reject(next, { type: 'continue_round' }, 0);
    next = apply(next, { type: 'continue_round' }, 1);
    next = apply(next, { type: 'continue_round' }, 2);
    expect(next.phase).toBe('intro');
    expect(next.round).toBe(2);
    expect(next.move).toBe(s.move);
    expect(next.rounds).toEqual(s.rounds);
    conserve(next);

    const transferWin = layout();
    transferWin.hidden[0] = [];
    transferWin.played[0] = [card('10')];
    transferWin.played[1] = [card('9')];
    expect(apply(transferWin, transfer(1, 'played')).rounds[0].winners).toEqual(
      [0],
    );
  });

  test('bots use only the seat projection and previously public observation data', () => {
    let s = layout();
    s.played[0] = [card('10')];
    s.played[1] = [card('9')];
    const view = game.publicState(s);
    expect(
      decideMangoose(view, game.privateState(s, s.controllers[0]), 'hard'),
    ).toMatchObject({ type: 'transfer_card', to: 1 });
    s = apply(s, { type: 'reveal_card' });
    const observed = s.window!.observations;
    let detected = false;
    for (let i = 1; i < 100; i++) {
      const privateView = {
        ...game.privateState(s, s.controllers[2]),
        id: 'observer-' + i,
      };
      if (
        observeMangoose(game.publicState(s), privateView, observed, 'hard')
          ?.type === 'call_mangoose'
      )
        detected = true;
    }
    expect(detected).toBe(true);
  });

  test('seeded 2-, 3- and 4-seat bot rounds conserve the deck through completion', () => {
    for (const count of [2, 3, 4])
      for (let seed = 1; seed <= 9; seed++) {
        const index = seededIndex(seed);
        let clock = 0;
        const engine = createMangoose({
          shuffle: (items) => shuffled(items, index),
          index,
          now: () => clock,
        });
        const roster = players(count);
        let s = engine.initial({}, { players: roster });
        clock = introMs;
        s = engine.apply(
          s,
          { type: 'advance_intro' },
          { actor: roster[0], players: roster },
        )!;
        for (let step = 0; step < 6000 && s.phase === 'play'; step++) {
          const view = engine.publicState(s);
          const observer = roster.find((actor) =>
            observeMangoose(
              view,
              engine.privateState(s, actor),
              s.window?.observations ?? [],
              'medium',
            ),
          );
          const actor = observer ?? roster[s.activeSeat];
          const privateView = engine.privateState(s, actor);
          const a = observer
            ? observeMangoose(
                view,
                privateView,
                s.window?.observations ?? [],
                'medium',
              )
            : decideMangoose(view, privateView, 'medium');
          expect(a).not.toBeNull();
          const next = engine.apply(s, a!, { actor, players: roster });
          expect(next).not.toBeNull();
          s = next!;
          conserve(s);
        }
        expect(s.phase, count + ' seats, seed ' + seed).toBe('vote');
        expect(s.rounds[0].winners.length).toBeGreaterThan(0);
      }
  }, 60_000);
});
