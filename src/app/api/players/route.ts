import { NextRequest } from 'next/server';
import { z } from 'zod';
import { appOrigin } from '@/lib/supabase/server';
import {
  createPlayerInput,
  recoverPlayerInput,
  usernameSchema,
} from '@/core/player/identity';
import {
  availability,
  createPlayer,
  identityRate,
  recoverPlayer,
} from '@/server/player-identity';
import { identity } from '@/server/auth';
import { body, respond } from '@/server/http';

function failure(error: unknown) {
  if (error instanceof z.ZodError || error instanceof SyntaxError)
    return respond({ code: 'INVALID_INPUT' });
  console.error('Player identity request failed');
  return respond({ code: 'UNAVAILABLE' });
}
export async function GET(request: NextRequest) {
  try {
    const name = usernameSchema.parse(
      request.nextUrl.searchParams.get('username'),
    );
    if (!(await identityRate(request, 'availability', 90, 60)))
      return respond({ code: 'RATE_LIMITED' });
    return respond({ code: 'OK', ...(await availability(name)) });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== appOrigin())
      return respond({ code: 'ACCESS_DENIED' });
    if (await identity()) return respond({ code: 'PLAYER_ACTIVE' });
    const value = z
      .strictObject({
        operation: z.enum(['create', 'recover']),
        input: z.unknown(),
      })
      .parse(await body(request));
    if (value.operation === 'create') {
      if (!(await identityRate(request, 'register', 8, 3600)))
        return respond({ code: 'RATE_LIMITED' });
      return respond(await createPlayer(createPlayerInput.parse(value.input)));
    }
    if (!(await identityRate(request, 'recover', 18, 900)))
      return respond({ code: 'RATE_LIMITED' });
    const input = recoverPlayerInput.safeParse(value.input);
    if (!input.success) return respond({ code: 'RECOVERY_INVALID' });
    if (
      !(await identityRate(
        request,
        'recover-account',
        12,
        900,
        input.data.username.toLowerCase(),
      ))
    )
      return respond({ code: 'RATE_LIMITED' });
    return respond(await recoverPlayer(input.data));
  } catch (error) {
    return failure(error);
  }
}
