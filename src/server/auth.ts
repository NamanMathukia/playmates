import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { configured } from '@/lib/supabase/settings';
import { database, sessionClient } from '@/lib/supabase/server';
export const identity = cache(async () => {
  if (!configured) return null;
  const client = await sessionClient();
  const { data, error } = await client.auth.getClaims();
  return !error && data?.claims.sub
    ? { id: data.claims.sub, email: data.claims.email }
    : null;
});
export async function requireUser(next?: string) {
  const user = await identity();
  if (!user)
    redirect(next ? '/login?next=' + encodeURIComponent(next) : '/login');
  return user;
}
export async function profile(id: string) {
  const { data, error } = await database()
    .from('profiles')
    .select('display_name,avatar_url,created_at')
    .eq('id', id)
    .single();
  if (error) throw new Error('Profile unavailable');
  return data;
}
