import { NextRequest, NextResponse } from 'next/server';
import { appOrigin, sessionClient } from '@/lib/supabase/server';
import { configured } from '@/lib/supabase/settings';
import { safeDestination } from '@/core/multiplayer/contracts';
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeDestination(params.get('next'));
  const code = params.get('code');
  if (code && configured) {
    const client = await sessionClient();
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(appOrigin() + next, 303);
  }
  return NextResponse.redirect(
    appOrigin() + '/login?error=auth&next=' + encodeURIComponent(next),
    303,
  );
}
