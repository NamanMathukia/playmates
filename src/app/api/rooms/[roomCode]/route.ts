import { parseRoomCode, roomInput } from '@/core/multiplayer/contracts';
import { getRoom, roomCommand } from '@/server/rooms';
import { body, endpoint, respond } from '@/server/http';
type Context = { params: Promise<{ roomCode: string }> };
export function GET(request: Request, { params }: Context) {
  return endpoint(request, async (actor) => {
    const code = parseRoomCode((await params).roomCode);
    return respond(
      code ? await getRoom(actor, code) : { code: 'INVALID_INVITE' },
    );
  });
}
export function POST(request: Request, { params }: Context) {
  return endpoint(request, async (actor) => {
    const code = parseRoomCode((await params).roomCode);
    return respond(
      code
        ? await roomCommand(
            actor,
            code,
            roomInput.parse(await body(request, 12 * 1024)),
          )
        : { code: 'INVALID_INVITE' },
    );
  });
}
