import { createInput } from '@/core/multiplayer/contracts';
import { activeRoom, createRoom } from '@/server/rooms';
import { body, endpoint, respond } from '@/server/http';
export function POST(request: Request) {
  return endpoint(request, async (actor) =>
    respond(await createRoom(actor, createInput.parse(await body(request)))),
  );
}
export function GET(request: Request) {
  return endpoint(request, async (actor) =>
    respond({ code: 'OK', room: (await activeRoom(actor)) ?? null }),
  );
}
