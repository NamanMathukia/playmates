import Link from 'next/link';
export const metadata = { title: 'Terms of service' };
export default function Terms() {
  return (
    <article className="wrap section article-page">
      <h1>Terms of service</h1>
      <h2>Playing together</h2>
      <p>
        PlayMates is for free social play. Treat other players respectfully and
        share private invitations only with the people you want to join.
      </p>
      <h2>Early features</h2>
      <p>
        Games marked coming soon are catalogue previews. The Multiplayer Test
        Room is for testing room and session behavior. Rooms expire and their
        links may stop working.
      </p>
      <Link href="/feedback" className="text-link">
        Send feedback
      </Link>
    </article>
  );
}
