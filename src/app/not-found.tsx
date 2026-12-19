import Link from 'next/link';
import { Header } from '@/components/layout/shell';
export default function Missing() {
  return (
    <>
      <Header />
      <main id="main" className="center-stage wrap">
        <div className="state-mark">✧</div>
        <h1>Lost a piece?</h1>
        <p>We couldn’t find that page.</p>
        <Link className="button primary" href="/">
          Back to Home
        </Link>
      </main>
    </>
  );
}
