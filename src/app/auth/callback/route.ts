import { NextRequest, NextResponse } from 'next/server';
import { appOrigin, sessionClient } from '@/lib/supabase/server';
import {
  configured,
  oauthDestinationCookie,
  cookieOptions,
} from '@/lib/supabase/settings';
import { safeDestination } from '@/core/multiplayer/contracts';
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeDestination(
    request.cookies.get(oauthDestinationCookie)?.value ?? params.get('next'),
  );
  function finish(path: string) {
    const response = NextResponse.redirect(appOrigin() + path, 303);
    response.cookies.set(oauthDestinationCookie, '', {
      ...cookieOptions,
      httpOnly: true,
      maxAge: 0,
    });
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
  const code = params.get('code');
  if (code && configured) {
    const client = await sessionClient();
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) return finish(next);
  }
  return finish('/login?error=auth&next=' + encodeURIComponent(next));
}
