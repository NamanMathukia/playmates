import Link from 'next/link';
export const metadata = { title: 'Privacy policy' };
export default function Privacy() {
  return (
    <article className="wrap section article-page">
      <h1>Privacy policy</h1>
      <h2>Your account</h2>
      <p>
        Google verifies your identity when you sign in. PlayMates uses Supabase
        Auth to manage your session and stores your display name, profile
        picture, and account creation date. Your account page shows your Google
        email.
      </p>
      <h2>Your rooms</h2>
      <p>
        Other members of your rooms can see your display name, avatar, and lobby
        status. PlayMates stores room memberships and game activity to
        synchronize play and restore sessions.
      </p>
      <h2>Session cookies and feedback</h2>
      <p>
        PlayMates uses cookies to keep you signed in. Feedback you submit is
        stored with your account so the site operator can review it. Avoid
        including personal information in feedback.
      </p>
      <Link href="/feedback" className="text-link">
        Contact PlayMates
      </Link>
    </article>
  );
}
