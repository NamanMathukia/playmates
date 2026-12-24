import { describe, expect, it } from 'vitest';
import {
  createGame,
  assertState,
  type Action,
  type State,
} from '@/games/do-teen-panch/definition';
import {
  deck,
  suits,
  effectiveSuit,
  winner,
  legalCards,
  returnCards,
  rotate,
  exchangeQueue,
} from '@/games/do-teen-panch/rules';
const players = ['a', 'b', 'c'];
function fixture(seed: number) {
  let serial = 0;
  const engine = createGame({
    shuffle(items) {
      const result = [...items];
      for (let i = result.length - 1; i > 0; i--) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const j = seed % (i + 1);
        [result[i], result[j]] = [result[j], result[i]];
      }
      return result;
    },
    token: () =>
      '00000000-0000-4000-8000-' + String(++serial).padStart(12, '0'),
  });
  let s = engine.initial({}, { players });
  const apply = (action: Action, actor = s.active) => {
    const result = engine.apply(s, action, { actor, players });
    if (!result) throw Error('Simulation action rejected: ' + action.type);
    s = assertState(result);
  };
  function completeRound(trump: (typeof suits)[number]) {
    apply({ type: 'select_trump', suit: trump });
    while (s.phase === 'fetch' || s.phase === 'return') {
      if (s.phase === 'fetch')
        apply({
          type: 'fetch_card',
          token: engine.privateState(s, s.active).tokens[0],
        });
      else
        apply({
          type: 'return_card',
          card: engine.privateState(s, s.active).returns[0],
        });
    }
    for (let i = 0; i < 30; i++)
      apply({
        type: 'play_card',
        card: engine.privateState(s, s.active).legal[0],
      });
  }
  return { engine, apply, completeRound, get: () => s };
}
describe('Do Teen Panch', () => {
  it('deals 30 distinct cards with the exact suit composition', () => {
    expect(new Set(deck.map((c) => c.id)).size).toBe(30);
    expect(suits.map((s) => deck.filter((c) => c.suit === s).length)).toEqual([
      8, 8, 7, 7,
    ]);
    expect(deck.filter((c) => c.rank === '7').map((c) => c.id)).toEqual([
      'HEARTS_7',
      'SPADES_7',
    ]);
    expect(
      fixture(1)
        .get()
        .players.map((p) => p.hand.length),
    ).toEqual([10, 10, 10]);
  });
  it.each(suits)(
    'uses effective suit and permanent seven rankings with %s trump',
    (trump) => {
      expect(effectiveSuit('HEARTS_7', trump)).toBe(trump);
      expect(effectiveSuit('SPADES_7', trump)).toBe(trump);
      expect(
        winner(
          [
            { player: 'a', card: 'SPADES_7' },
            { player: 'b', card: trump.toUpperCase() + '_A' },
            { player: 'c', card: 'HEARTS_7' },
          ],
          trump,
        ),
      ).toBe('c');
      expect(
        winner(
          [
            { player: 'a', card: 'SPADES_7' },
            { player: 'b', card: trump.toUpperCase() + '_A' },
          ],
          trump,
        ),
      ).toBe('a');
    },
  );
  it('requires the led suit and allows any discard when void', () => {
    expect(
      legalCards(['CLUBS_8', 'HEARTS_7', 'DIAMONDS_A'], 'CLUBS_A', 'diamonds'),
    ).toEqual(['CLUBS_8']);
    expect(
      legalCards(['HEARTS_7', 'DIAMONDS_8', 'SPADES_A'], 'HEARTS_A', 'diamonds'),
    ).toEqual(['HEARTS_7', 'DIAMONDS_8', 'SPADES_A']);
    expect(
      legalCards(['CLUBS_Q', 'HEARTS_7', 'SPADES_7'], 'SPADES_9', 'spades'),
    ).toEqual(['HEARTS_7', 'SPADES_7']);
    expect(legalCards(['CLUBS_Q', 'HEARTS_A'], 'SPADES_9', 'spades')).toEqual([
      'CLUBS_Q',
      'HEARTS_A',
    ]);
    expect(legalCards(['SPADES_A'], 'CLUBS_A', 'diamonds')).toEqual([
      'SPADES_A',
    ]);
    expect(
      winner(
        [
          { player: 'a', card: 'CLUBS_8' },
          { player: 'b', card: 'SPADES_A' },
          { player: 'c', card: 'CLUBS_K' },
        ],
        'diamonds',
      ),
    ).toBe('c');
  });
  it('orders exchange obligations and validates category instead of rank', () => {
    expect(exchangeQueue(players, { a: 2, b: -1, c: -1 })).toEqual([
      { from: 'b', to: 'a' },
      { from: 'c', to: 'a' },
    ]);
    expect(
      returnCards(
        ['CLUBS_A', 'DIAMONDS_8', 'SPADES_7'],
        'HEARTS_7',
        'diamonds',
      ),
    ).toEqual(['DIAMONDS_8', 'SPADES_7', 'HEARTS_7']);
    expect(returnCards(['CLUBS_A'], 'HEARTS_7', 'diamonds')).toEqual([
      'HEARTS_7',
    ]);
    expect(returnCards(['DIAMONDS_A'], 'CLUBS_8', 'diamonds')).toEqual([
      'DIAMONDS_A',
      'CLUBS_8',
    ]);
  });
  it('keeps scores private until appropriate and rejects unauthorized or duplicate actions', () => {
    const f = fixture(45);
    const s = f.get(),
      other = players.find((p) => p !== s.active)!;
    expect(
      f.engine.apply(
        s,
        { type: 'select_trump', suit: 'clubs' },
        { players, actor: other },
      ),
    ).toBeNull();
    expect(f.engine.publicState(s).players.every((p) => !('hand' in p))).toBe(
      true,
    );
    f.completeRound('clubs');
    f.apply({ type: 'continue_round' }, 'a');
    expect(
      f.engine.apply(
        f.get(),
        { type: 'continue_round' },
        { players, actor: 'a' },
      ),
    ).toBeNull();
    f.apply({ type: 'continue_round' }, 'b');
    expect(f.get().round).toBe(1);
    f.apply({ type: 'end_game' }, 'c');
    expect(f.engine.result(f.get())?.status).toBe('complete');
  });
  it('preserves an opaque pending exchange through JSON restoration and consumes fallback once', () => {
    const f = fixture(13);
    f.completeRound('clubs');
    for (const id of players) f.apply({ type: 'continue_round' }, id);
    f.apply({ type: 'select_trump', suit: 'diamonds' });
    const s: State = f.get();
    expect(s.phase).toBe('fetch');
    const actor = s.active;
    const entry = s.queue[0];
    const visible = f.engine.privateState(s, actor).tokens;
    expect(visible.length).toBe(10);
    expect(f.engine.privateState(s, entry.from).tokens).toEqual([]);
    expect(visible.some((token) => deck.some((c) => c.id === token))).toBe(
      false,
    );
    f.apply({ type: 'fetch_card', token: visible[0] });
    const restored = f.engine.state.parse(JSON.parse(JSON.stringify(f.get())));
    const fetched = f.engine.privateState(restored, actor).fetched!;
    expect(f.engine.privateState(restored, entry.from).fetched).toBeNull();
    expect(
      f.engine.apply(
        restored,
        { type: 'fetch_card', token: visible[1] },
        { players, actor },
      ),
    ).toBeNull();
    f.apply({ type: 'return_card', card: fetched });
    expect(f.get().queue.length).toBe(s.queue.length - 1);
    expect(f.get().players.map((p) => [...p.hand].sort())).toEqual(
      s.players.map((p) => [...p.hand].sort()),
    );
    expect(
      f.engine.apply(
        f.get(),
        { type: 'return_card', card: fetched },
        { players, actor },
      ),
    ).toBeNull();
  });
  it('keeps joint winners and three-way ties', () => {
    const f = fixture(1);
    f.completeRound('hearts');
    f.apply({ type: 'end_game' }, 'a');
    const s = f.get();
    s.players.forEach((p) => {
      p.total = p.id === 'c' ? -2 : 1;
    });
    expect(f.engine.result(s)?.winners).toEqual(['a', 'b']);
    s.players.forEach((p) => {
      p.total = 0;
    });
    expect(f.engine.result(s)?.winners).toEqual(players);
  });
  it('simulates 240 scored rounds with every trump and initial target permutation', () => {
    const permutations = new Set<string>();
    for (let seed = 1; seed <= 80; seed++) {
      const f = fixture(seed);
      const initial = f.get().players.map((p) => p.target);
      permutations.add(initial.join());
      for (let n = 0; n < 3; n++) {
        expect(f.get().players.map((p) => p.target)).toEqual(
          initial.map((t) =>
            n === 0 ? t : n === 1 ? rotate(t) : rotate(rotate(t)),
          ),
        );
        f.completeRound(suits[(seed + n) % 4]);
        expect(f.get().history.length).toBe(n + 1);
        expect(f.get().completed.length).toBe(10);
        if (n < 2)
          for (const id of players) f.apply({ type: 'continue_round' }, id);
      }
    }
    expect(permutations.size).toBe(6);
  });
});
