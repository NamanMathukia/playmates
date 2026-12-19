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
export function Header({ account }: { account?: React.ReactNode }) {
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
          {account ?? (
            <Link className="button outline compact" href="/login">
              <GoogleIcon /> Sign in with Google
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
export function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#4285f4"
        d="M45 24c0-1.5-.1-2.9-.4-4.3H24v8h11.8a10.1 10.1 0 0 1-4.4 6.6v5.5h7.1C42.6 36 45 30.5 45 24Z"
      />
      <path
        fill="#34a853"
        d="M24 45c5.9 0 10.8-1.9 14.5-5.2l-7.1-5.5c-1.9 1.3-4.4 2-7.4 2-5.7 0-10.5-3.8-12.2-8.9H4.4v5.7A22 22 0 0 0 24 45Z"
      />
      <path
        fill="#fbbc05"
        d="M11.8 27.4a13 13 0 0 1 0-8.8v-5.7H4.4a22 22 0 0 0 0 20.2l7.4-5.7Z"
      />
      <path
        fill="#ea4335"
        d="M24 11.7c3.2 0 6 1.1 8.3 3.3l6.2-6.1A20.8 20.8 0 0 0 24 3 22 22 0 0 0 4.4 12.9l7.4 5.7c1.7-5.1 6.5-6.9 12.2-6.9Z"
      />
    </svg>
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
