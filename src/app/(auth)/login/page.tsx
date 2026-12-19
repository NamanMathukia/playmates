import Link from 'next/link';
import { Brand, GoogleIcon } from '@/components/layout/shell';
import { TableArt } from '@/components/branding/table-art';
import { Submit } from '@/components/ui/controls';
import { safeDestination } from '@/core/multiplayer/contracts';
import { google } from '@/server/auth-actions';
import { identity } from '@/server/auth';
import { redirect } from 'next/navigation';
export const metadata = { title: 'Sign in' };
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const query = await searchParams;
  const destination = safeDestination(query.next);
  if (!query.error && (await identity())) redirect(destination);
  return (
    <main id="main" className="login-layout">
      <div className="login-content">
        <Brand />
        <div>
          <div className="eyebrow accent">BETTER TOGETHER.</div>
          <h1>
            Welcome to
            <br />
            PlayMates.
          </h1>
          <p>Sign in to grab a seat at the table.</p>
          {query.error && (
            <p role="alert" className="notice">
              {query.error === 'setup'
                ? 'Google sign-in needs to be configured for this deployment.'
                : 'Google sign-in couldn’t finish. Please try again.'}
            </p>
          )}
          <form action={google}>
            <input type="hidden" name="next" value={destination} />
            <Submit pending="Connecting to Google…" className="button google">
              <GoogleIcon /> Continue with Google
            </Submit>
          </form>
          <p className="fineprint">
            By continuing, you agree to the <Link href="/terms">Terms</Link> and{' '}
            <Link href="/privacy">Privacy Policy</Link>.
          </p>
        </div>
        <Link href="/" className="text-link">
          Back to home
        </Link>
      </div>
      <div className="login-art">
        <TableArt />
      </div>
    </main>
  );
}
