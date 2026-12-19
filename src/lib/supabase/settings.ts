export const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && publishable);
export const cookieOptions = {
  secure: process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://') ?? false,
  sameSite: 'lax' as const,
  path: '/',
};

export const oauthDestinationCookie = 'playmates-oauth-next';
