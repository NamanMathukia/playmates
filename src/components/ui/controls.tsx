'use client';
import { useFormStatus } from 'react-dom';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { ChevronDown, UserRound } from 'lucide-react';
import Link from 'next/link';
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
export function Avatar({
  name,
  style,
}: {
  name: string;
  style?: string | null;
}) {
  return (
    <span className="avatar" data-color={style ?? 'violet'}>
      {Array.from(name)[0]?.toUpperCase() ?? 'P'}
    </span>
  );
}
export function Account({
  name,
  style,
}: {
  name: string;
  style?: string | null;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger className="account" aria-label="Account menu">
        <Avatar name={name} style={style} />
        <ChevronDown size={15} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={8} className="account-menu">
          <Menu.Item asChild>
            <Link href="/profile">
              <UserRound size={16} /> Profile
            </Link>
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
