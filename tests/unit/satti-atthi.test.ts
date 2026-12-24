import { describe, expect, test } from 'vitest';
import { seededIndex, shuffled } from '@/core/bots/random';
import { effectiveSuit, winner } from '@/games/do-teen-panch/rules';
import { decideSattiAtthi } from '@/games/satti-atthi/bot';
import {
  assertState,
  createSattiAtthi,
  type State,
  type Action,
} from '@/games/satti-atthi/definition';

const players = ['a', 'b'];
const game = createSattiAtthi((items) => [...items]);
const initial = () => game.initial({}, { players });
function move(s: State, action: Action, actor = s.active) {
  const next = game.apply(s, action, { actor, players });
  expect(next).not.toBeNull();
  return next!;
}
const dealt = () => move(initial(), { type: 'select_trump', suit: 'clubs' });
const other = (s: State) => players.find((p) => p !== s.active)!;
const seat = (s: State, id: string) => s.players.find((p) => p.id === id)!;
const position = (s: State, id: string, index: number) =>
  seat(s, id).slots.find((p) => p.id === index)!;
function place(s: State, id: string, index: number, card: string) {
  const source = s.players
    .flatMap((p) => p.slots)
    .find((p) => p.card === card)!;
  const dest = position(s, id, index);
  [source.card, dest.card] = [dest.card, source.card];
}
function play(s: State, index: number) {
  return move(s, { type: 'play_card', position: index });
}
const view = (s: State, id = s.active) => game.privateState(s, id);
const publicSlot = (s: State, id: string, at: number) =>
  game
    .publicState(s)
    .players.find((p) => p.id === id)!
    .table.find((p) => p.id === at)!;
const vote = (s: State) =>
  move(
    move(s, { type: 'continue_round' }, 'a'),
    { type: 'continue_round' },
    'b',
  );
function completeRound(s: State) {
  while (s.phase === 'play') s = play(s, view(s).legal[0]);
  return s;
}

describe('Satti Atthi', () => {
  test('assigns targets, deals five each and hides the remainder until target 8 selects trump', () => {
    const s = initial();
    expect(s.players.map((p) => p.target)).toEqual([7, 8]);
    const reverse = createSattiAtthi((items) => [...items].reverse()).initial(
      {},
      { players },
    );
    expect(reverse.players.map((p) => p.target)).toEqual([8, 7]);
    expect(() => game.initial({}, { players: ['a', 'a'] })).toThrow();
    expect(() => game.initial({}, { players: [...players, 'c'] })).toThrow();
    expect(s.stock).toHaveLength(20);
    expect(view(s, 'a').hand).toHaveLength(5);
    expect(view(s, 'b').hand).toHaveLength(5);
    expect(game.publicState(s).players.every((p) => !p.table.length)).toBe(
      true,
    );
    for (const card of s.stock)
      expect(
        JSON.stringify([game.publicState(s), view(s, 'a'), view(s, 'b')]),
      ).not.toContain(card);
    expect(
      game.apply(
        s,
        { type: 'select_trump', suit: 'hearts' },
        { actor: 'a', players },
      ),
    ).toBeNull();

    const next = dealt();
    expect(next.phase).toBe('play');
    expect(next.active).toBe('b');
    expect(next.stock).toHaveLength(0);
    for (const player of next.players) {
      expect(player.slots).toHaveLength(15);
      expect(player.slots.filter((x) => x.status === 'private')).toHaveLength(
        5,
      );
      expect(player.slots.filter((x) => x.status === 'covered')).toHaveLength(
        5,
      );
      expect(player.slots.filter((x) => x.status === 'visible')).toHaveLength(
        5,
      );
      for (const p of player.slots.filter((x) => x.status !== 'visible')) {
        expect(JSON.stringify(game.publicState(next))).not.toContain(p.card);
        expect(
          JSON.stringify(
            view(
              next,
              players.find((id) => id !== player.id),
            ),
          ),
        ).not.toContain(p.card);
      }
    }
    expect(
      game.apply(
        next,
        { type: 'select_trump', suit: 'hearts' },
        { actor: 'b', players },
      ),
    ).toBeNull();
    expect(
      game.apply(
        next,
        { type: 'play_card', position: 0 },
        { actor: 'a', players },
      ),
    ).toBeNull();
  });

  test('follows effective suit across positions and allows any playable card when void in the lead suit', () => {
    let s = dealt();
    place(s, 'b', 0, 'HEARTS_A');
    place(s, 'a', 5, 'HEARTS_8');
    s = play(s, 0);
    expect(view(s).legal).toContain(5);
    for (const id of view(s).legal)
      expect(effectiveSuit(position(s, 'a', id).card!, 'clubs')).toBe('hearts');
    expect(view(s).legal.some((id) => id < 5)).toBe(true);
    expect(
      game.apply(
        s,
        { type: 'play_card', position: 10 },
        { actor: 'a', players },
      ),
    ).toBeNull();

    s = dealt();
    place(s, 'b', 0, 'DIAMONDS_A');
    place(s, 'a', 0, 'SPADES_7');
    place(s, 'a', 5, 'HEARTS_7');
    place(s, 'a', 10, 'DIAMONDS_K');
    for (const [i, card] of [
      'HEARTS_8',
      'HEARTS_9',
      'HEARTS_10',
      'HEARTS_J',
      'HEARTS_Q',
      'HEARTS_K',
      'SPADES_A',
      'SPADES_K',
    ].entries())
      place(s, 'a', [1, 2, 3, 4, 6, 7, 8, 9][i], card);
    expect(
      seat(s, 'a')
        .slots.filter((p) => p.status !== 'covered')
        .every((p) => effectiveSuit(p.card!, 'clubs') !== 'diamonds'),
    ).toBe(true);
    s = play(s, 0);
    expect(view(s).legal).toEqual(expect.arrayContaining([0, 5]));
    expect(view(s).legal).toHaveLength(10);
    expect(view(s).legal).toContain(1);
    expect(view(s).legal).not.toContain(10);
    expect(play(s, 1).completed).toHaveLength(1);
    const played = play(s, 5);
    expect(played.active).toBe('a');
    expect(
      winner(
        [
          { player: 'a', card: 'SPADES_7' },
          { player: 'b', card: 'HEARTS_7' },
        ],
        'clubs',
      ),
    ).toBe('b');
  });

  test('keeps both uncovered cards hidden until trick resolution and restores positions from saved state', () => {
    let s = dealt();
    place(s, 'b', 5, 'HEARTS_A');
    place(s, 'a', 5, 'HEARTS_K');
    const a = position(s, 'a', 10).card;
    const b = position(s, 'b', 10).card;
    s = play(s, 5);
    s = game.state.parse(JSON.parse(JSON.stringify(s)));
    expect(publicSlot(s, 'b', 10)).toMatchObject({
      status: 'pending',
      card: null,
    });
    expect(JSON.stringify(view(s, 'b'))).not.toContain(b);
    expect(view(s).legal).toContain(5);
    s = play(s, 5);
    expect(publicSlot(s, 'a', 10)).toMatchObject({
      status: 'visible',
      card: a,
    });
    expect(publicSlot(s, 'b', 10)).toMatchObject({
      status: 'visible',
      card: b,
    });
    expect(s.active).toBe('b');
    expect(view(s).legal).toContain(10);
    s = play(s, 10);
    expect(publicSlot(s, 'b', 10)).toMatchObject({
      status: 'played',
      card: null,
    });
  });

  function exchangeFixture() {
    const first = completeRound(dealt());
    const second = vote(first);
    expect(second.players.map((p) => p.target)).toEqual([8, 7]);
    const exchange = move(second, { type: 'select_trump', suit: 'clubs' });
    expect(exchange.queue).toHaveLength(
      Math.max(...first.history[0].scores.map((p) => p.difference)),
    );
    expect(exchange.phase).toBe('fetch');
    return exchange;
  }

  test.each([
    [0, 0],
    [10, 0],
    [10, 5],
    [0, 5],
  ])(
    'atomically swaps exact positions %i and %i with destination visibility',
    (source, destination) => {
      let s = exchangeFixture();
      const fetcher = s.active;
      const owner = other(s);
      place(s, owner, source, 'DIAMONDS_A');
      place(s, fetcher, destination, 'DIAMONDS_K');
      expect(view(s).fetch).toHaveLength(10);
      expect(
        game.apply(
          s,
          { type: 'fetch_card', position: 5 },
          { actor: fetcher, players },
        ),
      ).toBeNull();
      const queue = s.queue.length;
      s = move(s, { type: 'fetch_card', position: source });
      s = game.state.parse(JSON.parse(JSON.stringify(s)));
      expect(s.queue).toHaveLength(queue);
      expect(view(s).fetched).toBe('DIAMONDS_A');
      expect(view(s, owner).fetched).toBeNull();
      expect(JSON.stringify(game.publicState(s))).not.toContain('DIAMONDS_A');
      expect(view(s).returns).toContain(null);
      const returned = move(s, { type: 'return_card', position: null });
      expect(position(returned, owner, source).card).toBe('DIAMONDS_A');
      expect(position(returned, fetcher, destination).card).toBe('DIAMONDS_K');
      expect(returned.queue).toHaveLength(queue - 1);
      for (const invalid of [10])
        expect(
          game.apply(
            s,
            { type: 'return_card', position: invalid },
            { actor: fetcher, players },
          ),
        ).toBeNull();
      expect(
        game.apply(
          s,
          { type: 'fetch_card', position: source },
          { actor: fetcher, players },
        ),
      ).toBeNull();
      s = move(s, { type: 'return_card', position: destination });
      expect(s.queue).toHaveLength(queue - 1);
      expect(position(s, fetcher, destination).card).toBe('DIAMONDS_A');
      expect(position(s, owner, source).card).toBe('DIAMONDS_K');
      expect(JSON.stringify(game.publicState(s)).includes('DIAMONDS_A')).toBe(
        destination === 5,
      );
      expect(JSON.stringify(view(s, owner)).includes('DIAMONDS_K')).toBe(
        source === 0,
      );
      expect(
        game.apply(
          s,
          { type: 'return_card', position: destination },
          { actor: fetcher, players },
        ),
      ).toBeNull();
      expect(assertState(s)).toBe(s);
      if (s.phase === 'fetch') {
        s = move(s, { type: 'fetch_card', position: source });
        expect(view(s).fetched).toBe('DIAMONDS_K');
      }
    },
  );

  test('returns the same covered special 7 when no other trump is playable', () => {
    let s = exchangeFixture();
    const owner = other(s);
    const fetcher = s.active;
    place(s, owner, 10, 'HEARTS_7');
    const permitted = [
      'HEARTS_8',
      'HEARTS_9',
      'HEARTS_10',
      'HEARTS_J',
      'HEARTS_Q',
      'HEARTS_K',
      'HEARTS_A',
      'DIAMONDS_8',
      'DIAMONDS_9',
      'DIAMONDS_10',
    ];
    for (const [i, card] of permitted.entries()) place(s, fetcher, i, card);
    s = move(s, { type: 'fetch_card', position: 10 });
    expect(view(s).fetched).toBe('HEARTS_7');
    expect(view(s).returns).toEqual([null]);
    s = move(s, { type: 'return_card', position: null });
    expect(publicSlot(s, owner, 10)).toMatchObject({
      card: null,
      status: 'covered',
    });
    expect(position(s, owner, 10).card).toBe('HEARTS_7');
    expect(JSON.stringify(view(s, owner))).not.toContain('HEARTS_7');
  });

  test('scores a round exactly once, respects both votes and reports the final winner or tie', () => {
    const s = completeRound(dealt());
    expect(s.phase).toBe('vote');
    expect(s.completed).toHaveLength(15);
    expect(s.completed.flatMap((t) => t.plays)).toHaveLength(30);
    expect(s.players.every((p) => p.slots.every((x) => x.card === null))).toBe(
      true,
    );
    expect(
      s.history[0].scores.every(
        (p) => p.difference === p.won - p.target && p.total === p.difference,
      ),
    ).toBe(true);
    const waiting = move(s, { type: 'continue_round' }, 'a');
    expect(waiting.round).toBe(1);
    expect(
      game.apply(waiting, { type: 'continue_round' }, { actor: 'a', players }),
    ).toBeNull();
    const ended = move(waiting, { type: 'end_game' }, 'b');
    expect(game.result(ended)?.winners).toEqual(
      ended.players.filter((p) => p.total >= 0).map((p) => p.id),
    );
    expect(
      game.apply(ended, { type: 'end_game' }, { actor: 'b', players }),
    ).toBeNull();
    const tie = {
      ...waiting,
      players: waiting.players.map((p) => ({ ...p, total: 0 })),
    };
    expect(game.result(move(tie, { type: 'end_game' }))?.winners).toEqual(
      players,
    );
  });

  test.each(['easy', 'medium', 'hard'] as const)(
    '%s bots complete deterministic multi-round games using seat projections',
    (difficulty) => {
      for (let seed = 1; seed <= 12; seed++) {
        const index = seededIndex(seed);
        const engine = createSattiAtthi((items) => shuffled(items, index));
        let state = engine.initial({}, { players });
        for (let step = 0; step < 160 && state.phase !== 'complete'; step++) {
          const actor =
            state.phase === 'vote'
              ? players.find((id) => !state.votes.includes(id))!
              : state.active;
          const action =
            state.phase === 'vote' && state.round === 3
              ? { type: 'end_game' as const }
              : decideSattiAtthi(
                  engine.publicState(state),
                  engine.privateState(state, actor),
                  difficulty,
                  index,
                );
          expect(action).not.toBeNull();
          const next = engine.apply(state, action!, { actor, players });
          expect(next).not.toBeNull();
          state = assertState(next!);
        }
        expect(state.phase).toBe('complete');
        expect(state.history).toHaveLength(3);
        for (const score of state.history[2].scores) {
          expect(score.total).toBe(
            state.history.reduce(
              (sum, r) =>
                sum + r.scores.find((p) => p.id === score.id)!.difference,
              0,
            ),
          );
        }
      }
    },
  );
});
