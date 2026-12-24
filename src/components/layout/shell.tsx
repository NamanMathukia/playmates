import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight, Menu } from 'lucide-react';
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="PlayMates home">
      <Image src="/branding/mark.svg" width={34} height={34} alt="" priority />
      <span>
        Play<span>Mates</span>
      </span>
    </Link>
  );
}
export function Header({
  account,
  friends,
}: {
  account?: React.ReactNode;
  friends?: React.ReactNode;
}) {
  return (
    <header className="site-header">
      <div className="wrap nav">
        <Brand />
        <nav className="desktop-nav" aria-label="Main navigation">
          <Link href="/">Home</Link>
          <Link href="/games">Explore Games</Link>
          <Link href="/#how">How It Works</Link>
        </nav>
        <div className="nav-actions">
          {friends}
          {account ?? (
            <Link className="button outline compact" href="/login">
              Choose a username
            </Link>
          )}
          <details className="mobile-nav">
            <summary className="icon-button" aria-label="Open menu">
              <Menu size={21} />
            </summary>
            <nav aria-label="Mobile navigation">
              <Link href="/">Home</Link>
              <Link href="/games">Explore Games</Link>
              <Link href="/#how">How It Works</Link>
              <Link href="/join">Join a Room</Link>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
export function Footer() {
  return (
    <footer>
      <div className="wrap footer">
        <div>
          <Brand />
          <p>Better Together.</p>
        </div>
        <nav aria-label="Footer navigation">
          <Link href="/games">Explore Games</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/feedback">
            Feedback <ArrowUpRight size={14} />
          </Link>
        </nav>
        <small>© {new Date().getFullYear()} PlayMates</small>
      </div>
    </footer>
  );
}
