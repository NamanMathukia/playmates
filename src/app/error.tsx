'use client';
import Link from 'next/link';
export default function ErrorPage({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <main id="main" className="center-stage wrap">
      <div className="state-mark">✦</div>
      <h1>Game night hit a snag.</h1>
      <p>Try loading this page again.</p>
      <div className="actions">
        <button className="button primary" onClick={reset}>
          Try Again
        </button>
        <Link href="/" className="button outline">
          Go Home
        </Link>
      </div>
    </main>
  );
}
