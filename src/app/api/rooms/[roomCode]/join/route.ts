import { parseRoomCode } from '@/core/multiplayer/contracts';
import { enterRoom } from '@/server/rooms';
import { endpoint, respond } from '@/server/http';
export function POST(
  request: Request,
  { params }: { params: Promise<{ roomCode: string }> },
) {
  return endpoint(request, async (actor) => {
    const code = parseRoomCode((await params).roomCode);
    return respond(
      code
        ? await enterRoom(
            actor,
            code,
            true,
            new URL(request.url).searchParams.get('watch') === '1',
          )
        : { code: 'INVALID_INVITE' },
    );
  });
}
