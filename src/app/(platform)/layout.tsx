import { Footer, Header } from '@/components/layout/shell';
import { Account } from '@/components/ui/controls';
import { identity, profile } from '@/server/auth';
export default async function Platform({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await identity();
  const account = user ? await profile(user.id) : null;
  return (
    <>
      <Header
        account={
          account && (
            <Account name={account.display_name} url={account.avatar_url} />
          )
        }
      />
      <main id="main" className="platform">
        {children}
      </main>
      <Footer />
    </>
  );
}
