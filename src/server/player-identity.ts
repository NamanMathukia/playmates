import 'server-only';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { database } from '@/lib/supabase/server';
import {
  usernameSuggestions,
  type createPlayerInput,
  type recoverPlayerInput,
} from '@/core/player/identity';
import {
  hashSecret,
  newRecoveryKey,
  newSessionToken,
  writeSession,
} from './auth';
import type { z } from 'zod';

export async function identityRate(
  request: Request,
  kind: string,
  limit: number,
  seconds: number,
  account?: string,
) {
  // Vercel's platform header is authoritative there. Other deployments share a safe fallback bucket.
  const address =
    process.env.VERCEL === '1'
      ? request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
        'unknown'
      : 'local';
  const bucket = kind + ':' + hashSecret(account ?? address);
  const { data, error } = await database().rpc('player_identity_rate', {
    p_bucket: bucket,
    p_limit: limit,
    p_seconds: seconds,
  });
  if (error) throw new Error('Identity rate limit unavailable');
  return data === true;
}
export async function availability(name: string) {
  const suggestions = usernameSuggestions(name, randomInt(1000, 9997));
  const { data, error } = await database().rpc('player_username_availability', {
    p_names: [name, ...suggestions],
  });
  if (error) throw new Error('Username availability unavailable');
  const occupied = new Set(data as string[]);
  return {
    available: !occupied.has(name.toLowerCase()),
    suggestions: suggestions.filter(
      (value) => !occupied.has(value.toLowerCase()),
    ),
  };
}
export async function createPlayer(input: z.infer<typeof createPlayerInput>) {
  const recoveryKey = newRecoveryKey(),
    token = newSessionToken();
  const { data, error } = await database().rpc('player_identity_create', {
    p_name: input.username,
    p_avatar: input.avatar,
    p_recovery: hashSecret(recoveryKey),
    p_token: hashSecret(token),
  });
  if (error) throw new Error('Player creation failed');
  if (!data) return { code: 'USERNAME_TAKEN' };
  await writeSession(token);
  return { code: 'CREATED', recoveryKey };
}
export async function recoverPlayer(input: z.infer<typeof recoverPlayerInput>) {
  const { data, error } = await database().rpc('player_recovery_lookup', {
    p_name: input.username,
  });
  if (error) throw new Error('Player recovery unavailable');
  const player = data as { id: string; hash: string | null } | null;
  const candidate = hashSecret(input.recoveryKey);
  const expected = player?.hash ?? '0'.repeat(64);
  const matches = timingSafeEqual(
    Buffer.from(expected, 'hex'),
    Buffer.from(candidate, 'hex'),
  );
  if (!matches || !player?.hash) return { code: 'RECOVERY_INVALID' };
  const token = newSessionToken();
  const { data: ok, error: failed } = await database().rpc(
    'player_identity_recover',
    {
      p_player: player.id,
      p_recovery: candidate,
      p_token: hashSecret(token),
      p_revoke: input.revokeOthers,
    },
  );
  if (failed) throw new Error('Player recovery failed');
  if (!ok) return { code: 'RECOVERY_INVALID' };
  await writeSession(token);
  return { code: 'OK' };
}
