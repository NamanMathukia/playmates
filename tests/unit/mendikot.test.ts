import { describe, expect, test } from 'vitest';
import { seededIndex, shuffled } from '@/core/bots/random';
import { decideMendikot } from '@/games/mendikot/bot';
import {
  createMendikot,
  teamForSeat,
  trickWinner,
  type Action,
  type Card,
  type State,
} from '@/games/mendikot/definition';

const seats = ['a', 'b', 'c', 'd'];
const game = createMendikot({ shuffle: (items) => [...items], index: () => 0 });
const card = (suit: Card['suit'], rank: Card['rank']): Card => ({
  id: crypto.randomUUID(),
  suit,
  rank,
});
function apply(
  s: State,
  action: Action,
  actor = s.order[s.activeSeat],
  players = seats,
) {
  const value = game.apply(s, action, { actor, players });
  expect(value).not.toBeNull();
  return value!;
}
const play = (s: State, c: Card) => apply(s, { type: 'play_card', card: c.id });

describe('Mendikot', () => {
  test('deals all 52 distinct cards, alternates teams and separates dealer and Open Trump selector', () => {
    const choices = [3, 1];
    const g = createMendikot({
      shuffle: (cards) => [...cards],
      index: () => choices.shift()!,
    });
    const s = g.initial({ mode: 'open' }, { players: seats });
    expect([s.dealer, s.selector, s.activeSeat]).toEqual([3, 1, 1]);
    expect(seats.map((_, i) => teamForSeat(i))).toEqual([0, 1, 0, 1]);
    expect(s.hands.map((hand) => hand.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(s.hands.flat().map((c) => c.id)).size).toBe(52);
    expect(s.teams.map((t) => t.kot)).toEqual([0, 0]);
    const unavailable = (
      ['clubs', 'diamonds', 'hearts', 'spades'] as const
    ).find((suit) => !s.hands[1].some((c) => c.suit === suit));
    // Any of the four suits is allowed regardless of hand composition.
    const choice = unavailable ?? 'hearts';
    expect(
      g.apply(
        s,
        { type: 'select_trump', suit: choice },
        { players: seats, actor: 'a' },
      ),
    ).toBeNull();
    const next = g.apply(
      s,
      { type: 'select_trump', suit: choice },
      { players: seats, actor: 'b' },
    )!;
    expect([next.trump, next.activeSeat]).toEqual([choice, 0]);
    for (const hand of s.hands)
      for (const c of hand)
        expect(JSON.stringify(g.publicState(s))).not.toContain(c.id);
    expect(g.privateState(s, 'b').hand).toEqual(s.hands[1]);
    expect(g.privateState(s, 'outsider').hand).toEqual([]);
    const noClubs = structuredClone(s);
    noClubs.hands[1] = [card('diamonds', '2')];
    expect(
      g.apply(
        noClubs,
        { type: 'select_trump', suit: 'clubs' },
        { players: seats, actor: 'b' },
      )?.trump,
    ).toBe('clubs');
  });

  test('Cut Trump applies the first discard suit to the very same trick and stays fixed', () => {
    let s = game.initial({ mode: 'cut' }, { players: seats });
    expect(s.activeSeat).toBe(1);
    expect(s.trump).toBeNull();
    s.hands = [
      [card('hearts', 'Q')],
      [card('hearts', 'A')],
      [card('hearts', 'K')],
      [card('spades', '2')],
    ];
    for (const i of [1, 2, 3, 0]) s = play(s, s.hands[i][0]);
    expect(s.trump).toBe('spades');
    expect(s.completed[0].winner).toBe(3);
    expect(s.teams[1].tricks).toBe(1);
    expect(s.activeSeat).toBe(3);
    expect(
      game.apply(
        s,
        { type: 'select_trump', suit: 'clubs' },
        { actor: 'd', players: seats },
      ),
    ).toBeNull();
    s.hands[3] = [card('clubs', '2')];
    s.hands[0] = [card('diamonds', '10'), card('spades', 'A')];
    s = play(s, s.hands[3][0]);
    expect(game.privateState(s, 'a').legal).toHaveLength(2);
    s = play(s, s.hands[0][0]);
    expect(s.trump).toBe('spades');
    expect(s.trick[1].card.rank).toBe('10');
  });

  test('enforces follow suit, rejects out-of-turn and foreign cards, and permits lower trump', () => {
    let s = game.initial({ mode: 'cut' }, { players: seats });
    s.trump = 'spades';
    s.hands = [
      [card('spades', '2'), card('clubs', 'A')],
      [card('hearts', '8')],
      [card('hearts', '2'), card('spades', 'A')],
      [card('spades', 'K')],
    ];
    s = play(s, s.hands[1][0]);
    const wrongSuit = { type: 'play_card' as const, card: s.hands[2][1].id };
    expect(game.apply(s, wrongSuit, { players: seats, actor: 'c' })).toBeNull();
    expect(game.apply(s, wrongSuit, { players: seats, actor: 'd' })).toBeNull();
    expect(
      game.apply(
        s,
        { type: 'play_card', card: s.hands[3][0].id },
        { players: seats, actor: 'c' },
      ),
    ).toBeNull();
    s = play(s, s.hands[2][0]);
    s = play(s, s.hands[3][0]);
    expect(game.privateState(s, 'a').legal).toHaveLength(2);
    s = play(s, s.hands[0][0]);
    expect(s.completed[0].winner).toBe(3);
    expect(
      trickWinner(
        [
          { seat: 0, card: card('hearts', '2') },
          { seat: 1, card: card('clubs', 'A') },
        ],
        null,
      ),
    ).toBe(0);
  });

  function sweep(s: State, winningTeam: number) {
    const lead = winningTeam;
    s.phase = 'play';
    s.trump = 'hearts';
    s.activeSeat = (lead + 3) % 4;
    const tens = ['hearts', 'spades', 'diamonds', 'clubs'] as const;
    s.trick = tens
      .slice(0, 3)
      .map((suit, i) => ({ seat: (lead + i) % 4, card: card(suit, '10') }));
    s.hands[s.activeSeat] = [card('clubs', '10')];
    return play(s, s.hands[s.activeSeat][0]);
  }

  test('awards Kot on an early sweep, stacks it, then clears it without transferring', () => {
    let s = game.initial({ mode: 'open' }, { players: seats });
    const kot = [
      [0, 1],
      [0, 2],
      [0, 1],
      [0, 0],
      [1, 0],
    ];
    for (const [round, win] of [0, 0, 1, 1, 1].entries()) {
      s = sweep(s, win);
      expect(s.phase).toBe('vote');
      expect(s.completed).toHaveLength(1);
      expect(s.history.at(-1)).toMatchObject({
        winner: win,
        mendikot: true,
        early: true,
        kot: kot[round],
      });
      expect(s.teams.map((t) => t.kot)).toEqual(kot[round]);
      expect(s.teams.reduce((sum, t) => sum + t.tens, 0)).toBe((round + 1) * 4);
      expect(s.teams.reduce((sum, t) => sum + t.tricks, 0)).toBe(round + 1);
      expect(
        game.apply(
          s,
          { type: 'play_card', card: crypto.randomUUID() },
          { players: seats, actor: s.order[s.activeSeat] },
        ),
      ).toBeNull();
      expect(game.privateState(s, 'b').hand).toHaveLength(0);
      for (const actor of seats)
        s = apply(s, { type: 'continue_round' }, actor);
      expect(teamForSeat(s.dealer)).toBe(1 - win);
      expect(teamForSeat(s.selector!)).toBe(win);
      expect(s.trump).toBeNull();
    }
    expect(s.teams.map((t) => t.achieved)).toEqual([2, 3]);
    expect(s.teams.map((t) => t.conceded)).toEqual([3, 2]);
  });

  test('keeps approved votes with identities and waits for a human or bot replacement', () => {
    let s = sweep(game.initial({ mode: 'cut' }, { players: seats }), 0);
    s = apply(s, { type: 'continue_round' }, 'a');
    s = apply(s, { type: 'continue_round' }, 'b');
    expect(
      game.apply(s, { type: 'continue_round' }, { players: seats, actor: 'a' }),
    ).toBeNull();
    s = apply(s, { type: 'continue_round' }, 'c', ['a', 'c', 'd']);
    s = apply(s, { type: 'continue_round' }, 'd', ['a', 'c', 'd']);
    expect(s.phase).toBe('vote');
    expect(s.votes).toEqual(['a', 'c', 'd']);
    for (const replacement of ['human', 'bot']) {
      const roster = ['a', replacement, 'c', 'd'];
      const action =
        replacement === 'bot'
          ? decideMendikot(
              game.publicState(s),
              game.privateState(s, replacement),
              'medium',
            )!
          : { type: 'continue_round' as const };
      const next = apply(s, action, replacement, roster);
      expect(next.order).toEqual(roster);
      expect(next.round).toBe(2);
      expect(next.teams).toEqual(s.teams);
      expect(next.history).toEqual(s.history);
      expect(next.votes).toHaveLength(0);
      expect(game.privateState(next, 'b').hand).toHaveLength(0);
      expect(game.privateState(next, replacement).hand).toHaveLength(13);
    }
  });

  test.each(['open', 'cut'] as const)(
    'simulates full %s sessions using only public state and the bot hand',
    (mode) => {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 18; seed++) {
        const index = seededIndex(seed);
        const g = createMendikot({
          shuffle: (cards) => shuffled(cards, index),
          index,
        });
        let s = g.initial({ mode }, { players: seats });
        for (let round = 1; round <= 4; round++) {
          const prior = s.teams.map((t) => ({ ...t }));
          let actions = 0;
          while (s.phase !== 'vote') {
            expect(actions++).toBeLessThan(54);
            const actor = s.order[s.activeSeat];
            const a = decideMendikot(
              g.publicState(s),
              g.privateState(s, actor),
              'hard',
            );
            expect(a).toBeTruthy();
            const next = g.apply(s, a!, { actor, players: seats });
            expect(next).not.toBeNull();
            s = next!;
            const all = [
              ...s.hands.flat(),
              ...s.trick.map((p) => p.card),
              ...s.completed.flatMap((t) => t.plays.map((p) => p.card)),
            ];
            expect(new Set(all.map((c) => c.id)).size).toBe(52);
          }
          const r = s.history.at(-1)!;
          seen.add(
            r.mendikot
              ? 'mendikot'
              : r.teams[r.winner].tens.length === 2
                ? 'tie'
                : 'three',
          );
          if (!r.mendikot) {
            expect(s.completed).toHaveLength(13);
            expect(s.teams.map((t) => t.kot)).toEqual(prior.map((t) => t.kot));
            if (r.teams[r.winner].tens.length === 2)
              expect(r.teams[r.winner].tricks).toBeGreaterThan(
                r.teams[r.loser].tricks,
              );
          }
          expect(s.teams.filter((t) => t.kot > 0).length).toBeLessThan(2);
          expect(
            s.completed.every(
              (t) => new Set(t.plays.map((p) => p.seat)).size === 4,
            ),
          ).toBe(true);
          expect(
            s.teams.reduce((n, t, i) => n + t.tricks - prior[i].tricks, 0),
          ).toBe(s.completed.length);
          if (round < 4)
            for (const actor of seats)
              s = g.apply(
                s,
                { type: 'continue_round' },
                { actor, players: seats },
              )!;
        }
      }
      expect(seen).toEqual(new Set(['mendikot', 'tie', 'three']));
    },
  );
});
