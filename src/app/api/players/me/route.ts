import { z } from 'zod';
import { avatars } from '@/core/player/identity';
import { database } from '@/lib/supabase/server';
import {
  identity,
  newRecoveryKey,
  hashSecret,
  profile,
  renewSession,
} from '@/server/auth';
import { body, endpoint, respond } from '@/server/http';

export function GET(request: Request) {
  return endpoint(request, async (id) =>
    respond({ code: 'OK', player: await profile(id) }),
  );
}
const input = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('avatar'), avatar: z.enum(avatars) }),
  z.strictObject({
    operation: z.literal('regenerate'),
    confirmed: z.literal(true),
  }),
  z.strictObject({ operation: z.literal('revoke_others') }),
  z.strictObject({ operation: z.literal('renew') }),
]);
export function POST(request: Request) {
  return endpoint(request, async () => {
    const command = input.parse(await body(request));
    const user = await identity();
    if (!user) return respond({ code: 'AUTH_REQUIRED' });
    if (command.operation === 'renew') {
      await renewSession(user);
      return respond({ code: 'OK' });
    }
    const recoveryKey =
      command.operation === 'regenerate' ? newRecoveryKey() : undefined;
    const { data, error } = await database().rpc('player_identity_manage', {
      p_token: user.tokenHash,
      p_op: command.operation,
      p_value: recoveryKey
        ? hashSecret(recoveryKey)
        : command.operation === 'avatar'
          ? command.avatar
          : null,
    });
    if (error) throw new Error('Player settings update failed');
    if (!data) return respond({ code: 'AUTH_REQUIRED' });
    return respond({ code: 'OK', ...(recoveryKey ? { recoveryKey } : {}) });
  });
}
