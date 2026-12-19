import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  sessionCookie,
  sessionTokenSchema,
  sessionDays,
} from '@/core/player/identity';
import { appOrigin, database } from '@/lib/supabase/server';

export const hashSecret = (value: string) =>
  createHash('sha256').update(value).digest('hex');
export const newSessionToken = () => randomBytes(32).toString('base64url');
export const newRecoveryKey = () =>
  'pm_' + randomBytes(24).toString('base64url');
function cookieOptions() {
  return {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === 'production' || appOrigin().startsWith('https:'),
    sameSite: 'lax' as const,
    path: '/',
  };
}
export async function writeSession(
  token: string,
  expiry = new Date(Date.now() + sessionDays * 86400000),
) {
  (await cookies()).set(sessionCookie, token, {
    ...cookieOptions(),
    expires: expiry,
  });
}
export async function clearSession() {
  (await cookies()).set(sessionCookie, '', { ...cookieOptions(), maxAge: 0 });
}
export const identity = cache(async () => {
  const token = sessionTokenSchema.safeParse(
    (await cookies()).get(sessionCookie)?.value,
  );
  if (!token.success) return null;
  const tokenHash = hashSecret(token.data);
  const { data, error } = await database()
    .from('player_sessions')
    .select('player_id,expires_at,renewed_at')
    .eq('token_hash', tokenHash)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error('Player session lookup failed');
  return data
    ? {
        id: data.player_id as string,
        tokenHash,
        renewedAt: data.renewed_at as string,
      }
    : null;
});
export async function renewSession(
  user: NonNullable<Awaited<ReturnType<typeof identity>>>,
) {
  if (Date.now() - Date.parse(user.renewedAt) < 86400000) return;
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return;
  const { data, error } = await database().rpc('player_session_renew', {
    p_token: user.tokenHash,
  });
  if (error) throw new Error('Player session renewal failed');
  if (data) await writeSession(token, new Date(data));
}
export async function requireUser(next?: string) {
  const user = await identity();
  if (!user)
    redirect(next ? '/login?next=' + encodeURIComponent(next) : '/login');
  return user;
}
export const profile = cache(async (id: string) => {
  const { data, error } = await database()
    .from('profiles')
    .select('username,display_name,avatar_style,created_at,last_active_at')
    .eq('id', id)
    .single();
  if (error) throw new Error('Profile unavailable');
  return data;
});
