import { describe, expect, it } from 'vitest';
import { testClients, testDatabase, testUser } from '../helpers/supabase';
import { generateRoomCode } from '@/server/codes';

describe.skipIf(!testDatabase)(
  'room transactions against local Supabase',
  () => {
    it('resolves final-seat contention, restores members, and commits projections atomically', async () => {
      const clients = testClients(),
        users: Awaited<ReturnType<typeof testUser>>[] = [];
      const roomCode = generateRoomCode();
      const rpc = async (fn: string, args: Record<string, unknown>) => {
        const { data, error } = await clients.admin.rpc(fn, args);
        if (error) throw new Error(error.message);
        return data;
      };
      try {
        for (const name of ['Host', 'Guest A', 'Guest B'])
          users.push(await testUser(clients, name));
        const [host, a, b] = users;
        const create = {
          p_actor: host.id,
          p_game: 'multiplayer-test',
          p_code: roomCode,
          p_name: 'Integration test',
          p_max: 2,
          p_config: { target: 5 },
          p_request: crypto.randomUUID(),
          p_dev: true,
        };
        expect(await rpc('room_create', create)).toEqual({
          code: 'CREATED',
          roomCode,
        });
        expect(
          await rpc('room_create', { ...create, p_code: generateRoomCode() }),
        ).toEqual({ code: 'CREATED', roomCode });
        const args = (p_actor: string) => ({
          p_actor,
          p_code: roomCode,
          p_dev: true,
        });
        const snapshot = (actor: string) => rpc('room_snapshot', args(actor));
        const admit = (actor: string) =>
          rpc('room_admit', { ...args(actor), p_admit: true });
        const change = (actor: string, p_op: string, extra = {}) =>
          rpc('room_change', { ...args(actor), p_op, ...extra });
        expect((await snapshot(host.id)).players).toMatchObject([
          { id: host.id, seat: 1, ready: true },
        ]);
        const results = await Promise.all([admit(a.id), admit(b.id)]);
        expect(results.map((result) => result.code).sort()).toEqual([
          'JOINED',
          'ROOM_FULL',
        ]);
        const guest = results[0].code === 'JOINED' ? a : b,
          outsider = guest === a ? b : a;
        expect((await admit(guest.id)).code).toBe('ALREADY_MEMBER');
        expect((await snapshot(outsider.id)).code).toBe('ACCESS_DENIED');
        expect(
          (await change(guest.id, 'remove', { p_target: host.id })).code,
        ).toBe('ACCESS_DENIED');
        const commit = (actor: string, operation: string, options = {}) =>
          rpc('game_commit', {
            ...args(actor),
            p_op: operation,
            p_revision: 1,
            p_session: null,
            p_version: 0,
            p_action_id: null,
            p_action_type: null,
            p_action: null,
            p_state: { count: 0 },
            p_public: { count: 0 },
            p_private: {
              [host.id]: { contribution: 0 },
              [guest.id]: { contribution: 0 },
            },
            p_result: null,
            ...options,
          });
        expect((await commit(guest.id, 'start')).code).toBe('ACCESS_DENIED');
        expect((await commit(host.id, 'start')).code).toBe('NOT_READY');
        await change(guest.id, 'ready', { p_ready: true });
        expect((await commit(host.id, 'start', { p_revision: 2 })).code).toBe(
          'OK',
        );
        const ready = await snapshot(host.id);
        const action = {
          p_revision: ready.revision,
          p_session: ready.session.id,
          p_action_id: crypto.randomUUID(),
          p_action_type: 'increment',
          p_action: { type: 'increment' },
          p_state: { count: 1, internal: true },
          p_public: { count: 1 },
          p_private: {
            [host.id]: { contribution: 0 },
            [guest.id]: { contribution: 1 },
          },
        };
        expect((await commit(guest.id, 'action', action)).code).toBe('OK');
        expect((await commit(guest.id, 'action', action)).code).toBe('OK');
        expect((await snapshot(host.id)).session).toMatchObject({
          version: 1,
          publicState: { count: 1 },
          privateState: { contribution: 0 },
        });
        expect((await snapshot(guest.id)).session.privateState).toEqual({
          contribution: 1,
        });
        const privateQuery = await guest.client
          .from('game_private_states')
          .select('user_id')
          .eq('session_id', ready.session.id);
        expect(privateQuery.error).toBeNull();
        expect(privateQuery.data).toEqual([{ user_id: guest.id }]);
        const publicQuery = await outsider.client
          .from('game_public_states')
          .select('*')
          .eq('session_id', ready.session.id);
        expect(publicQuery.data).toEqual([]);
        expect(
          (await guest.client.from('game_server_states').select('*')).error,
        ).not.toBeNull();
        expect(
          (await guest.client.rpc('room_snapshot', args(host.id))).error,
        ).not.toBeNull();
        await change(host.id, 'leave');
        expect((await snapshot(guest.id)).hostId).toBe(guest.id);
        await clients.admin
          .from('rooms')
          .update({ expires_at: '2001-01-01T00:00:00Z' })
          .eq('room_code', roomCode)
          .throwOnError();
        expect((await admit(guest.id)).code).toBe('ROOM_EXPIRED');
      } finally {
        await clients.admin
          .from('rooms')
          .delete()
          .eq('room_code', roomCode)
          .throwOnError();
        await Promise.all(users.map((user) => user.delete()));
      }
    });
  },
);
