import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/layout/shell';
import { TableArt } from '@/components/branding/table-art';
import { Onboarding } from '@/components/identity/onboarding';
import { safeDestination } from '@/core/multiplayer/contracts';
import { identity } from '@/server/auth';

export const metadata = { title: 'Choose your username' };
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const destination = safeDestination((await searchParams).next);
  if (await identity()) redirect(destination);
  return (
    <main id="main" className="login-layout">
      <div className="login-content">
        <Brand />
        <div>
          <Onboarding next={destination} />
        </div>
        <div className="fineprint">
          <Link href="/terms">Terms</Link> ·{' '}
          <Link href="/privacy">Privacy</Link>
        </div>
      </div>
      <div className="login-art">
        <TableArt />
      </div>
    </main>
  );
}
