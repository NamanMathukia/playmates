import { z } from 'zod';
import { parseRoomCode } from '@/core/multiplayer/contracts';
import { database } from '@/lib/supabase/server';
import { body, endpoint, respond } from '@/server/http';

type Context = { params: Promise<{ roomCode: string }> };

function chat(request: Request, context: Context, sending: boolean) {
  return endpoint(request, async (actor) => {
    const code = parseRoomCode((await context.params).roomCode);
    if (!code) return respond({ code: 'INVALID_INVITE' });
    const message = sending
      ? z
          .strictObject({ message: z.string().trim().min(1).max(240) })
          .parse(await body(request, 2048)).message
      : null;
    const { data, error } = await database().rpc('room_chat', {
      p_actor: actor,
      p_code: code,
      p_message: message,
    });
    return respond(error ? { code: 'UNAVAILABLE' } : data);
  });
}
export const GET = (request: Request, context: Context) =>
  chat(request, context, false);
export const POST = (request: Request, context: Context) =>
  chat(request, context, true);
