import { describe, expect, it } from 'vitest';
import {
  canStart,
  newerSnapshot,
  parseRoomCode,
  roomInput,
  safeDestination,
  type Snapshot,
} from '@/core/multiplayer/contracts';
import { generateRoomCode } from '@/server/codes';
import { catalogue, categories } from '@/games/catalogue';
import { counter, counterAction } from '@/games/multiplayer-test';
const snapshot: Snapshot = {
  code: 'OK',
  id: 'room',
  roomCode: '7K3X9ABC',
  name: 'Test room',
  gameSlug: 'multiplayer-test',
  status: 'lobby',
  hostId: 'host',
  capacity: 2,
  minimum: 2,
  revision: 4,
  me: 'host',
  expiresAt: '',
  configuration: {},
  session: null,
  players: [
    {
      id: 'host',
      name: 'Host',
      seat: 1,
      ready: true,
      avatar: null,
      lastSeen: '',
    },
    {
      id: 'guest',
      name: 'Guest',
      seat: 2,
      ready: true,
      avatar: null,
      lastSeen: '',
    },
  ],
};
describe('multiplayer contracts', () => {
  it('normalizes codes and trusted invitation URLs', () => {
    expect(parseRoomCode(' 7k3x9abc ')).toBe('7K3X9ABC');
    expect(
      parseRoomCode('https://play.test/room/7k3x9abc', 'https://play.test'),
    ).toBe('7K3X9ABC');
    expect(
      parseRoomCode(
        'https://elsewhere.test/room/7k3x9abc',
        'https://play.test',
      ),
    ).toBeNull();
    expect(parseRoomCode('7K3X9ABI')).toBeNull();
    for (let i = 0; i < 64; i++)
      expect(parseRoomCode(generateRoomCode())).not.toBeNull();
  });
  it('only preserves supported authentication destinations', () => {
    expect(safeDestination('/room/7k3x9abc')).toBe('/room/7K3X9ABC');
    for (const path of [
      '//other.test',
      '/\\other.test',
      '/%2fother.test',
      '/room/7K3X9ABC?next=https://other.test',
      'javascript:alert(1)',
    ])
      expect(safeDestination(path)).toBe('/games');
  });
  it('checks host identity, player count and readiness', () => {
    expect(canStart(snapshot)).toBe(true);
    expect(canStart({ ...snapshot, me: 'guest' })).toBe(false);
    expect(
      canStart({ ...snapshot, players: snapshot.players.slice(0, 1) }),
    ).toBe(false);
    expect(
      canStart({
        ...snapshot,
        players: snapshot.players.map((player) => ({
          ...player,
          ready: false,
        })),
      }),
    ).toBe(false);
  });
  it('rejects older revisions and mismatched rooms', () => {
    expect(newerSnapshot(snapshot, { ...snapshot, revision: 3 })).toBe(false);
    expect(newerSnapshot(snapshot, { ...snapshot, id: 'other' })).toBe(false);
    expect(newerSnapshot(snapshot, { ...snapshot, revision: 5 })).toBe(true);
  });
  it('validates catalogue slugs, categories and capacity ranges', () => {
    expect(new Set(catalogue.map((game) => game.slug)).size).toBe(
      catalogue.length,
    );
    expect(
      catalogue
        .filter((game) => game.availability === 'development')
        .map((game) => game.slug),
    ).toEqual(['multiplayer-test']);
    for (const game of catalogue) {
      expect(game.max).toBeGreaterThanOrEqual(game.min);
      expect(categories.map(([id]) => id)).toContain(game.category);
      if (game.slug === 'bluff') {
        expect([game.min, game.max, game.availability]).toEqual([
          2,
          12,
          'available',
        ]);
      } else if (game.slug === 'poker') {
        expect([game.min, game.max, game.availability]).toEqual([
          2,
          10,
          'available',
        ]);
      } else if (game.slug === 'teen-patti') {
        expect([game.min, game.max, game.availability]).toEqual([
          3,
          10,
          'available',
        ]);
      } else if (game.slug === 'rummy') {
        expect([game.min, game.max, game.availability]).toEqual([
          2,
          6,
          'available',
        ]);
      } else if (game.slug === 'mangoose') {
        expect([game.min, game.max, game.availability]).toEqual([
          2,
          4,
          'available',
        ]);
      } else if (game.category === 'cards') {
        const seats =
          game.slug === 'mendikot'
            ? 4
            : game.slug === 'satti-atthi'
              ? 2
              : game.slug === 'do-teen-panch'
                ? 3
                : null;
        expect(game.availability).toBe(seats ? 'available' : 'coming-soon');
        if (seats) expect([game.min, game.max]).toEqual([seats, seats]);
      }
    }
  });
  it('validates actions and projects a private contribution separately', () => {
    expect(roomInput.safeParse({ op: 'remove', target: 'bad' }).success).toBe(
      false,
    );
    expect(
      counterAction.safeParse({ type: 'increment', amount: 50 }).success,
    ).toBe(false);
    const state = counter.apply(
      counter.initial({ target: 5 }),
      { type: 'increment' },
      { actor: 'guest' },
    );
    expect(counter.publicState(state)).toEqual({
      count: 1,
      target: 5,
      complete: false,
    });
    expect(counter.privateState(state, 'guest')).toEqual({ contribution: 1 });
    expect(counter.privateState(state, 'host')).toEqual({ contribution: 0 });
    expect(counter.result(state)).toBeNull();
  });
});
