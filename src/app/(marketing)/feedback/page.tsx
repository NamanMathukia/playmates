import Link from 'next/link';
import { identity } from '@/server/auth';
import { FeedbackForm } from '@/components/feedback/form';
export const metadata = { title: 'Feedback' };
export default async function Feedback() {
  return (
    <section className="wrap section narrow">
      <h1>Feedback</h1>
      <p className="lede">Tell us what would make game night better.</p>
      {(await identity()) ? (
        <FeedbackForm />
      ) : (
        <Link className="button primary mt-5" href="/login?next=/feedback">
          Choose a Username to Send Feedback
        </Link>
      )}
    </section>
  );
}
