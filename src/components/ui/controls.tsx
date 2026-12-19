'use client';
import { useFormStatus } from 'react-dom';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { ChevronDown, LogOut, UserRound } from 'lucide-react';
import Link from 'next/link';
import { signOut } from '@/server/auth-actions';
export function Submit({
  children,
  pending,
  className = 'button primary',
}: {
  children: React.ReactNode;
  pending: string;
  className?: string;
}) {
  const status = useFormStatus();
  return (
    <button className={className} disabled={status.pending} type="submit">
      {status.pending ? pending : children}
    </button>
  );
}
export function Avatar({ name, url }: { name: string; url?: string | null }) {
  // The database admits only Google-hosted avatar URLs, so there is no user-controlled image proxy.
  return (
    <span className="avatar">
      {url && /^https:\/\/lh\d+\.googleusercontent\.com\//.test(url) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          width={42}
          height={42}
          referrerPolicy="no-referrer"
        />
      ) : (
        (Array.from(name)[0]?.toUpperCase() ?? 'P')
      )}
    </span>
  );
}
export function Account({ name, url }: { name: string; url?: string | null }) {
  return (
    <Menu.Root>
      <Menu.Trigger className="account" aria-label="Account menu">
        <Avatar name={name} url={url} />
        <ChevronDown size={15} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={8} className="account-menu">
          <Menu.Item asChild>
            <Link href="/profile">
              <UserRound size={16} /> Profile
            </Link>
          </Menu.Item>
          <form action={signOut}>
            <Menu.Item asChild>
              <button type="submit">
                <LogOut size={16} /> Sign out
              </button>
            </Menu.Item>
          </form>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
