import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseUrl = z.url({ protocol: /^https?$/ });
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
