'use server';
import { redirect } from 'next/navigation';
import { clearSession, identity } from './auth';
import { database } from '@/lib/supabase/server';

export async function signOut() {
  const user = await identity();
  if (user) {
    const { error } = await database()
      .from('player_sessions')
      .delete()
      .eq('token_hash', user.tokenHash);
    if (error) redirect('/profile?error=signout');
  }
  await clearSession();
  redirect('/login');
}
