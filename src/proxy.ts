import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { url, publishable, cookieOptions } from '@/lib/supabase/settings';
export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/') {
    const code = request.nextUrl.searchParams.get('code');
    if (!code) return NextResponse.next();

    // Supabase may fall back to the Site URL. The callback still verifies PKCE.
    const callback = request.nextUrl.clone();
    callback.pathname = '/auth/callback';
    callback.search = '';
    callback.searchParams.set('code', code);
    const response = NextResponse.redirect(callback, 303);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
  let response = NextResponse.next({ request });
  if (!url || !publishable) return response;
  const supabase = createServerClient(url, publishable, {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const { name, value } of values) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of values)
          response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers ?? {}))
          response.headers.set(name, value);
      },
    },
  });
  await supabase.auth.getClaims();
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
export const config = {
  matcher: [
    '/',
    '/login',
    '/feedback',
    '/games/:path*',
    '/join',
    '/profile',
    '/room/:path*',
    '/api/rooms/:path*',
    '/api/profile',
  ],
};
