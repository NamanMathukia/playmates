import { parseRoomCode } from '@/core/multiplayer/contracts';
import { database } from '@/lib/supabase/server';
import { endpoint, respond } from '@/server/http';
import { getRoom, isSnapshot } from '@/server/rooms';

export function GET(
  request: Request,
  { params }: { params: Promise<{ roomCode: string }> },
) {
  return endpoint(request, async (actor) => {
    const code = parseRoomCode((await params).roomCode);
    if (!code) return respond({ code: 'INVALID_INVITE' });
    const room = await getRoom(actor, code);
    if (!isSnapshot(room) || room.gameSlug !== 'poker')
      return respond({ code: 'ACCESS_DENIED' });
    const cursor = new URL(request.url).searchParams.get('before');
    const before = cursor === null ? null : Number(cursor);
    if (
      before !== null &&
      (!Number.isSafeInteger(before) || before < 1 || before > 2147483647)
    )
      return respond({ code: 'INVALID_INPUT' });
    const { data, error } = await database().rpc('poker_room_history', {
      p_actor: actor,
      p_code: code,
      p_before: before,
    });
    if (error) return respond({ code: 'UNAVAILABLE' });
    return respond({ code: 'OK', hands: data });
  });
}
