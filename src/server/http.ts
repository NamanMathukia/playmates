import 'server-only';
import { appOrigin } from '@/lib/supabase/server';
import { identity, renewSession } from './auth';
import { z } from 'zod';
const status: Record<string, number> = {
  CREATED: 201,
  OK: 200,
  JOINED: 200,
  ALREADY_MEMBER: 200,
  SEAT_AVAILABLE: 200,
  WAITING_FOR_ROUND: 200,
  ROOM_FULL: 409,
  NOT_READY: 409,
  CONFLICT: 409,
  MANGOOSE_EXPIRED: 409,
  SESSION_CHANGED: 409,
  GAME_COMPLETE: 409,
  ROOM_LIMIT: 409,
  ROOM_NOT_FOUND: 404,
  GAME_UNAVAILABLE: 404,
  ROOM_EXPIRED: 410,
  ROOM_CLOSED: 410,
  GAME_STARTED: 409,
  ACCESS_DENIED: 403,
  PLAYER_REMOVED: 403,
  RATE_LIMITED: 429,
  INVALID_INPUT: 400,
  INVALID_ACTION: 400,
  INVALID_INVITE: 400,
  AUTH_REQUIRED: 401,
  UNAVAILABLE: 503,
  USERNAME_TAKEN: 409,
  PLAYER_ACTIVE: 409,
  RECOVERY_INVALID: 401,
  BOTS_SETUP_REQUIRED: 503,
};
export function respond<T extends { code: string }>(data: T) {
  return Response.json(data, {
    status: status[data.code] ?? 500,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
export async function endpoint(
  request: Request,
  fn: (actor: string) => Promise<Response>,
) {
  try {
    if (
      request.method !== 'GET' &&
      request.headers.get('origin') !== appOrigin()
    )
      return respond({ code: 'ACCESS_DENIED' });
    const user = await identity();
    if (!user) return respond({ code: 'AUTH_REQUIRED' });
    const response = await fn(user.id);
    if (response.ok) {
      try {
        await renewSession(user);
      } catch {
        console.error('Player session renewal unavailable');
      }
    }
    return response;
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof z.ZodError)
      return respond({ code: 'INVALID_INPUT' });
    console.error(
      error instanceof Error
        ? error.message
        : 'Unexpected PlayMates service error',
    );
    return respond({ code: 'UNAVAILABLE' });
  }
}
export async function body(request: Request, maxBytes = 8192) {
  if (
    !request.headers.get('content-type')?.startsWith('application/json') ||
    !request.body
  )
    throw new SyntaxError();
  const reader = request.body.getReader(),
    decoder = new TextDecoder();
  let length = 0,
    text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw new SyntaxError();
    }
    text += decoder.decode(value, { stream: true });
  }
  return JSON.parse(text + decoder.decode()) as unknown;
}
