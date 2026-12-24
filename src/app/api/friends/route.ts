import { z } from 'zod';
import { parseRoomCode } from '@/core/multiplayer/contracts';
import { database } from '@/lib/supabase/server';
import { devEnabled } from '@/server/games';
import { body, endpoint, respond } from '@/server/http';

const command = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('request'),
    username: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_]{3,20}$/),
  }),
  z.strictObject({
    op: z.enum(['accept', 'remove', 'join_invite', 'dismiss_invite']),
    target: z.uuid(),
  }),
  z.strictObject({
    op: z.literal('invite'),
    target: z.uuid(),
    roomCode: z.string().refine((code) => parseRoomCode(code) === code),
  }),
]);

export function GET(request: Request) {
  return endpoint(request, async (actor) => {
    const { data, error } = await database().rpc('friend_snapshot', {
      p_actor: actor,
    });
    return respond(error ? { code: 'UNAVAILABLE' } : data);
  });
}

export function POST(request: Request) {
  return endpoint(request, async (actor) => {
    const input = command.parse(await body(request));
    const { data, error } = await database().rpc('friend_command', {
      p_actor: actor,
      p_op: input.op,
      p_target: 'target' in input ? input.target : null,
      p_username: 'username' in input ? input.username : null,
      p_room: 'roomCode' in input ? input.roomCode : null,
      p_dev: devEnabled(),
    });
    return respond(error ? { code: 'UNAVAILABLE' } : data);
  });
}
