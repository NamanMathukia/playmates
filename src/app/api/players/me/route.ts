import { z } from 'zod';
import { hashPassword, verifyPassword } from '@/server/passwords';
import { identityRate } from '@/server/player-identity';
import { avatars, passwordSchema } from '@/core/player/identity';
import { database } from '@/lib/supabase/server';
import { identity, profile, renewSession } from '@/server/auth';
import { body, endpoint, respond } from '@/server/http';

export function GET(request: Request) {
  return endpoint(request, async (id) =>
    respond({ code: 'OK', player: await profile(id) }),
  );
}
const input = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('avatar'), avatar: z.enum(avatars) }),
  z.strictObject({
    operation: z.literal('password'),
    current: z.string().max(128),
    password: passwordSchema,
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
    if (command.operation === 'password') {
      if (!(await identityRate(request, 'change-password', 8, 900, user.id)))
        return respond({ code: 'RATE_LIMITED' });
      const player = await profile(user.id);
      const { data: credential, error: lookupError } = await database().rpc(
        'player_recovery_lookup',
        { p_name: player.username },
      );
      if (lookupError || !credential || credential.id !== user.id)
        return respond({ code: 'UNAVAILABLE' });
      const stored = credential.hash as string | null;
      if (stored && !(await verifyPassword(command.current, stored)))
        return respond({ code: 'RECOVERY_INVALID' });
      const { data, error } = await database().rpc('player_change_password', {
        p_token: user.tokenHash,
        p_expected: stored,
        p_password: await hashPassword(command.password),
      });
      if (error) throw new Error('Password change failed');
      return respond({ code: data ? 'OK' : 'CONFLICT' });
    }
    const { data, error } = await database().rpc('player_identity_manage', {
      p_token: user.tokenHash,
      p_op: command.operation,
      p_value: command.operation === 'avatar' ? command.avatar : null,
    });
    if (error) throw new Error('Player settings update failed');
    if (!data) return respond({ code: 'AUTH_REQUIRED' });
    return respond({ code: 'OK' });
  });
}
