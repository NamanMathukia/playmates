import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { url, publishable, cookieOptions } from './settings';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseUrl = z.url({ protocol: /^https?$/ });
export async function sessionClient() {
  const jar = await cookies();
  return createServerClient(
    supabaseUrl.parse(url),
    z.string().min(1).parse(publishable),
    {
      cookieOptions,
      cookies: {
        getAll: () => jar.getAll(),
        setAll(values) {
          try {
            for (const { name, value, options } of values)
              jar.set(name, value, options);
          } catch {
            /* Server Components are read-only. Proxy refreshes their cookies. */
          }
        },
      },
    },
  );
}
export function database() {
  return createClient(
    supabaseUrl.parse(url),
    z.string().min(1).parse(serviceKey),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}
export function appOrigin() {
  const parsed = new URL(
    process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
  );
  if (
    parsed.protocol !== 'https:' &&
    !(
      parsed.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(parsed.hostname)
    )
  ) {
    throw new Error(
      'NEXT_PUBLIC_APP_URL must use HTTPS outside local development',
    );
  }
  return parsed.origin;
}
