'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { appOrigin, sessionClient } from '@/lib/supabase/server';
import {
  configured,
  cookieOptions,
  oauthDestinationCookie,
} from '@/lib/supabase/settings';
import { safeDestination } from '@/core/multiplayer/contracts';
export async function google(form: FormData) {
  const next = safeDestination(form.get('next'));
  if (!configured)
    redirect('/login?error=setup&next=' + encodeURIComponent(next));
  const client = await sessionClient();
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: appOrigin() + '/auth/callback',
    },
  });
  if (error || !data.url)
    redirect('/login?error=auth&next=' + encodeURIComponent(next));
  (await cookies()).set(oauthDestinationCookie, next, {
    ...cookieOptions,
    httpOnly: true,
    maxAge: 600,
  });
  redirect(data.url);
}
export async function signOut() {
  if (configured) {
    const { error } = await (
      await sessionClient()
    ).auth.signOut({ scope: 'local' });
    if (error) redirect('/profile?error=signout');
  }
  redirect('/');
}
