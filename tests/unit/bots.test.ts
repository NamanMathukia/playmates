import { describe, expect, it } from 'vitest';
import { botSettings } from '@/core/bots/config';
import { seededIndex } from '@/core/bots/random';
import { doTeenPanch } from '@/games/do-teen-panch/definition';
import {
  decide,
  observe,
  sampleHands,
  shortages,
} from '@/games/do-teen-panch/bot';
import { botTurn } from '@/games/do-teen-panch/bot-turn';
import { simulate } from '@/games/do-teen-panch/simulation';

const players = ['a', 'b', 'c'];
describe('Do Teen Panch bots', () => {
  it.each(['easy', 'medium', 'hard'] as const)(
    'restricts %s to the same observation when hidden cards change',
    (difficulty) => {
      const state = doTeenPanch.initial({}, { players });
      const actor = state.active;
      const [first, second] = state.players.filter((p) => p.id !== actor);
      const hypothetical = structuredClone(state);
      hypothetical.players.find((p) => p.id === first.id)!.hand = [
        ...second.hand,
      ];
      hypothetical.players.find((p) => p.id === second.id)!.hand = [
        ...first.hand,
      ];
      const a = observe(state, actor),
        b = observe(hypothetical, actor);
      expect(a).toEqual(b);
      expect(a.players.every((p) => !('hand' in p))).toBe(true);
      expect(
        decide(a, difficulty, { index: seededIndex(7), now: () => 0 }),
      ).toEqual(decide(b, difficulty, { index: seededIndex(7), now: () => 0 }));
    },
  );
  it('samples cards consistent with the observer and recorded shortages', () => {
    const initial = doTeenPanch.initial({}, { players });
    const o = observe(initial, initial.active);
    const hands = sampleHands(o, 'spades', seededIndex(5))!;
    expect(hands[o.mine.id]).toEqual(o.mine.hand);
    expect(new Set(Object.values(hands).flat()).size).toBe(30);
    const voids = shortages(
      [
        [
          { player: 'a', card: 'DIAMONDS_A' },
          { player: 'b', card: 'HEARTS_7' },
          { player: 'c', card: 'DIAMONDS_8' },
        ],
      ],
      'clubs',
    );
    expect([...voids.get('b')!]).toEqual(['diamonds']);
    expect(voids.has('c')).toBe(false);
  });
  it('falls back to a legal heuristic action at the time budget', () => {
    const state = doTeenPanch.initial({}, { players });
    const o = observe(state, state.active);
    let clock = 0,
      fallback = false;
    const action = decide(o, 'hard', {
      timeMs: 1,
      now: () => clock++,
      report: (value) => {
        fallback = value;
      },
    });
    expect(fallback).toBe(true);
    expect(action).toEqual(decide(o, 'medium'));
    expect(
      doTeenPanch.apply(state, action!, { actor: state.active, players }),
    ).not.toBeNull();
  });
  it('never gives a takeover a vote and restores the human decision as soon as they are seen', () => {
    const state = doTeenPanch.initial({}, { players });
    const now = 50000;
    const seats = players.map((id) => ({
      id,
      lastSeen: new Date(now).toISOString(),
      botDifficulty: id === state.active ? null : ('medium' as const),
    }));
    const active = seats.find((s) => s.id === state.active)!;
    expect(botTurn(doTeenPanch.publicState(state), seats, now)).toBeUndefined();
    active.lastSeen = new Date(now - botSettings.takeoverMs).toISOString();
    expect(botTurn(doTeenPanch.publicState(state), seats, now)?.id).toBe(
      active.id,
    );
    state.phase = 'vote';
    state.votes = seats.filter((s) => s.botDifficulty).map((s) => s.id);
    expect(botTurn(doTeenPanch.publicState(state), seats, now)).toBeUndefined();
    state.phase = 'trump';
    active.lastSeen = new Date(now).toISOString();
    expect(botTurn(doTeenPanch.publicState(state), seats, now)).toBeUndefined();
  });
  it('plays and scores multiple complete rounds using the real engine', () => {
    const result = simulate({
      games: 6,
      rounds: 3,
      seed: 42,
      difficulties: ['hard', 'medium', 'easy'],
      samples: 4,
    });
    expect(result).toMatchObject({
      games: 6,
      rounds: 18,
      tricks: 180,
      invalid: 0,
      deadlocks: 0,
      invariantFailures: 0,
    });
    expect(
      Object.values(result.byDifficulty).reduce((n, x) => n + x.surplus, 0),
    ).toBe(0);
  });
});
