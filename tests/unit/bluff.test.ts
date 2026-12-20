import { describe, expect, test } from 'vitest';
import { seededIndex, shuffled } from '@/core/bots/random';
import {
  createBluff,
  revealMs,
  type Action,
  type Rank,
  type State,
} from '@/games/bluff/definition';
import { decideBluff } from '@/games/bluff/bot';
const seats = (n: number) => Array.from({ length: n }, (_, i) => 'player-' + i);
let now = 0;
const game = createBluff({
  shuffle: (cards) => [...cards],
  index: () => 0,
  now: () => now,
});
const start = (n = 4, decks = 1) =>
  game.initial({ decks }, { players: seats(n) });
const actor = (s: State) => s.controllers[s.activeSeat];
function apply(s: State, a: Action, id = actor(s)) {
  const next = game.apply(s, a, { actor: id, players: s.controllers });
  expect(next).not.toBeNull();
  return next!;
}
function play(s: State, count: number, rank: Rank = 'A') {
  return apply(s, {
    type: 'play_cards',
    rank,
    ids: s.hands[s.activeSeat].slice(0, count).map((c) => c.id),
  });
}
function emptyLast(s: State, honest: boolean) {
  const keep = s.hands[0].find((c) => (c.rank === 'A') === honest)!;
  s.discarded.push(...s.hands[0].filter((c) => c.id !== keep.id));
  s.hands[0] = [keep];
  return play(s, 1);
}
function advance(s: State) {
  now = (s.reveal?.until ?? now) + 1;
  return apply(s, { type: 'advance_reveal' });
}
function conserved(s: State) {
  const main = [...s.hands.flat(), ...s.pile, ...s.discarded];
  expect(main).toHaveLength(52 * s.decks);
  expect(new Set(main.map((c) => c.id)).size).toBe(main.length);
}
describe('Bluff', () => {
  test.each([
    [2, 1],
    [2, 4],
    [6, 1],
    [12, 1],
    [12, 4],
  ])('deals equally into %i seats with %i decks', (n, decks) => {
    const s = start(n, decks);
    expect(
      s.hands.every((h) => h.length === Math.floor((52 * decks) / n)),
    ).toBe(true);
    expect(s.discarded.length).toBe((52 * decks) % n);
    conserved(s);
    if (decks > 1) {
      const aces = [...s.hands.flat(), ...s.discarded].filter(
        (c) => c.rank === 'A' && c.suit === 'hearts',
      );
      expect(new Set(aces.map((c) => c.id)).size).toBe(decks);
    }
    const publicView = JSON.stringify(game.publicState(s));
    for (const c of [...s.hands.flat(), ...s.discarded])
      expect(publicView).not.toContain(c.id);
    expect(game.privateState(s, s.controllers[0]).hand).toEqual(s.hands[0]);
  });

  test('rejects duplicate, foreign, out-of-turn, empty and wrong rank actions but accepts impossible counts', () => {
    const s = start(2);
    const [own] = s.hands[0],
      [foreign] = s.hands[1];
    for (const bad of [
      { type: 'pass' },
      { type: 'challenge' },
      { type: 'play_cards', rank: 'A', ids: [] },
      { type: 'play_cards', rank: 'A', ids: [own.id, own.id] },
      { type: 'play_cards', rank: 'A', ids: [foreign.id] },
    ] as Action[])
      expect(
        game.apply(s, bad, { actor: actor(s), players: s.controllers }),
      ).toBeNull();
    expect(
      game.apply(
        s,
        { type: 'play_cards', rank: 'A', ids: [foreign.id] },
        { actor: s.controllers[1], players: s.controllers },
      ),
    ).toBeNull();
    const next = play(s, 10);
    expect(next.latest?.count).toBe(10);
    expect(
      game.apply(
        next,
        { type: 'play_cards', rank: 'K', ids: [foreign.id] },
        { actor: actor(next), players: next.controllers },
      ),
    ).toBeNull();
    expect(next.pile).toHaveLength(10);
    expect(JSON.stringify(game.publicState(next))).not.toContain(own.id);
    expect(game.publicState(next).seats[0].stats).not.toHaveProperty(
      'truthful',
    );
  });

  test('the 12th seat keeps the right to challenge after ten passes', () => {
    let s = play(start(12), 3);
    for (let i = 0; i < 10; i++) s = apply(s, { type: 'pass' });
    expect(s.activeSeat).toBe(11);
    const result = apply(s, { type: 'challenge' });
    expect(result.reveal?.cards).toEqual(s.pile);
    expect(result.reveal?.collected).toBe(3);
    expect(result.phase).toBe('reveal');
    expect(
      game.apply(
        result,
        { type: 'advance_reveal' },
        { actor: actor(result), players: result.controllers },
      ),
    ).toBeNull();
    expect(
      game.apply(
        result,
        { type: 'pass' },
        { actor: actor(result), players: result.controllers },
      ),
    ).toBeNull();
    conserved(result);
  });

  test('only the latest declaration is revealed and the loser takes every card', () => {
    let s = play(start(), 2);
    const early = s.pile.map((c) => c.id);
    s = apply(s, { type: 'pass' });
    s = play(s, 4);
    expect(s.passes).toEqual([]);
    const result = apply(s, { type: 'challenge' });
    expect(result.reveal?.cards).toEqual(s.pile.slice(-4));
    expect(result.reveal?.collected).toBe(6);
    expect(result.hands[result.reveal!.loser]).toHaveLength(15);
    for (const id of early)
      expect(JSON.stringify(game.publicState(result))).not.toContain(id);
    expect(advance(result).latest).toBeNull();
    conserved(result);
  });

  test('everyone passing buries all cards and lets the declarer choose a new rank', () => {
    let s = play(start(), 3);
    const hidden = s.pile;
    for (let i = 0; i < 3; i++) s = apply(s, { type: 'pass' });
    expect(s.activeSeat).toBe(0);
    expect(s.latest).toBeNull();
    expect(s.discarded).toEqual(hidden);
    for (const c of hidden)
      expect(JSON.stringify(game.publicState(s))).not.toContain(c.id);
    expect(play(s, 1, 'K').latest?.rank).toBe('K');
  });

  test('pending finish survives passing and is reversed by a caught bluff', () => {
    let s = emptyLast(start(), false);
    expect(s.pending).toBe(0);
    expect(s.ranking).toEqual([]);
    s = apply(s, { type: 'pass' });
    expect(s.pending).toBe(0);
    const result = apply(s, { type: 'challenge' });
    expect(result.reveal).toMatchObject({
      truthful: false,
      loser: 0,
      winner: 2,
      next: 2,
    });
    expect(result.ranking).toEqual([]);
    expect(result.hands[0]).toHaveLength(1);
    expect(result.stats[0].failed).toBe(1);
    conserved(result);
  });

  test('truthful pending finish survives a failed challenge and finalizes a two-player game', () => {
    const s = emptyLast(start(2), true);
    const result = apply(s, { type: 'challenge' });
    expect(result.reveal).toMatchObject({
      truthful: true,
      loser: 1,
      winner: 0,
      next: null,
    });
    expect(result.ranking).toEqual([0, 1]);
    expect(game.publicState(result).result).toBeNull();
    expect(game.publicState(advance(result)).result?.seats[0].place).toBe(1);
    conserved(result);
  });

  test('a valid successor play confirms the pending rank; an invalid one does not', () => {
    const s = emptyLast(start(), false);
    expect(
      game.apply(
        s,
        { type: 'play_cards', rank: 'K', ids: [s.hands[1][0].id] },
        { actor: actor(s), players: s.controllers },
      ),
    ).toBeNull();
    expect(s.pending).toBe(0);
    const next = play(s, 1);
    expect(next.ranking).toEqual([0]);
    expect(next.latest?.seat).toBe(1);
    expect(next.stats[0].successful).toBe(1);
    const duel = play(emptyLast(start(2), true), 1);
    expect(duel.ranking).toEqual([0, 1]);
    expect(duel.phase).toBe('vote');
    expect(duel.stats[1].played).toBe(1);
    conserved(duel);
  });

  test('all pass confirms a pending finish and replay requires both votes', () => {
    let s = apply(emptyLast(start(2), false), { type: 'pass' });
    expect(s.ranking).toEqual([0, 1]);
    expect(s.phase).toBe('vote');
    expect(game.publicState(s).result?.seats[0].stats.successful).toBe(1);
    const before = s.hands.flat().map((c) => c.id);
    s = apply(s, { type: 'continue_round' }, s.controllers[0]);
    expect(
      game.apply(
        s,
        { type: 'continue_round' },
        { actor: s.controllers[0], players: s.controllers },
      ),
    ).toBeNull();
    s = apply(s, { type: 'continue_round' }, s.controllers[1]);
    expect(s.phase).toBe('play');
    expect(s.stats[0].played).toBe(0);
    expect(s.hands.flat().every((c) => !before.includes(c.id))).toBe(true);
    expect(game.publicState(s).seats[0].total.wins).toBe(1);
    expect(game.publicState(s).result).toBeNull();
    conserved(s);
  });

  test('replacing a controller preserves their seat without retaining authority', () => {
    const s = play(start(), 2);
    const old = s.controllers[s.activeSeat];
    s.controllers[s.activeSeat] = 'replacement';
    expect(game.privateState(s, old).hand).toEqual([]);
    expect(game.privateState(s, 'replacement').hand).toEqual(
      s.hands[s.activeSeat],
    );
    expect(
      game.apply(s, { type: 'pass' }, { actor: old, players: s.controllers }),
    ).toBeNull();
    expect(apply(s, { type: 'pass' }).passes).toEqual([1]);
    conserved(s);
  });

  test('seeded simulations finish across every player/deck combination without card loss', () => {
    for (let n = 2; n <= 12; n++)
      for (let decks = 1; decks <= 4; decks++) {
        const index = seededIndex(n * 100 + decks);
        let clock = 0;
        const engine = createBluff({
          shuffle: (cards) => shuffled(cards, index),
          index,
          now: () => clock,
        });
        let s = engine.initial({ decks }, { players: seats(n) });
        for (let step = 0; step < 2800 && s.phase !== 'vote'; step++) {
          if (s.phase === 'reveal') clock += revealMs;
          else {
            expect(s.ranking).not.toContain(s.activeSeat);
            expect(s.pending).not.toBe(s.activeSeat);
          }
          const move =
            s.phase === 'reveal'
              ? { type: 'advance_reveal' as const }
              : decideBluff(
                  engine.publicState(s),
                  engine.privateState(s, actor(s)),
                  'hard',
                  index,
                )!;
          const next = engine.apply(s, move, {
            actor: actor(s),
            players: s.controllers,
          });
          expect(next).not.toBeNull();
          s = next!;
          conserved(s);
        }
        expect(s.phase, n + ' seats, ' + decks + ' decks').toBe('vote');
        expect(new Set(s.ranking).size).toBe(n);
        expect(
          s.stats.every(
            (stats) => stats.successful + stats.failed === stats.bluffs,
          ),
        ).toBe(true);
      }
  }, 90_000);
});
